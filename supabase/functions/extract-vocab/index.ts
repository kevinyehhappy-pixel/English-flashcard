import { createClient } from "npm:@supabase/supabase-js@2";
import { GoogleGenAI } from "npm:@google/genai@^3.5.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "未登入或缺少驗證權杖，請重新登入後再試。" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse({ error: "Edge Function 環境缺少 SUPABASE_URL 或 SUPABASE_ANON_KEY。" }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonResponse({ error: "登入驗證已失效，請重新登入後再試。" }, 401);
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      return jsonResponse(
        { error: "後端尚未設定 GEMINI_API_KEY Secret，請到 Supabase Edge Functions Secrets 設定。" },
        500
      );
    }

    const body = await req.json();
    const imageBase64 = typeof body?.imageBase64 === "string" ? body.imageBase64.trim() : "";
    const mimeType = typeof body?.mimeType === "string" && body.mimeType.startsWith("image/")
      ? body.mimeType
      : "image/jpeg";
    const autoTranslate = body?.autoTranslate !== false;

    if (!imageBase64) {
      return jsonResponse({ error: "缺少圖片資料（imageBase64）。" }, 400);
    }
    if (imageBase64.length > 6 * 1024 * 1024) {
      return jsonResponse({ error: "圖片過大，請先壓縮或換一張較小的圖片。" }, 400);
    }

    const prompt = autoTranslate
      ? [
          "You are an expert English-to-Traditional-Chinese vocabulary extractor for English textbooks and vocabulary books.",
          "Inspect the image carefully (including multi-column or tabular vocabulary lists) in natural reading order.",
          "1. Extract every English vocabulary word or short phrase intended for study.",
          "2. Pair each word with its concise Traditional Chinese meaning (preserve compact part-of-speech labels like n., v., adj., adv. when visible; convert any Simplified Chinese characters on the page to standard Traditional Chinese).",
          "3. If an English vocabulary word or highlighted study word has NO Chinese meaning printed beside it, provide an accurate, concise Traditional Chinese translation automatically.",
          "4. Strictly IGNORE phonetic symbols (KK/IPA like [ˈefəmərəl]), page numbers, headers/footers, publisher marks, and full example sentences.",
          "5. Return only clean vocabulary items in JSON matching the schema."
        ].join("\n")
      : [
          "You are a strict English-to-Traditional-Chinese vocabulary extractor for English textbooks and vocabulary books.",
          "Inspect the image carefully (including multi-column or tabular vocabulary lists) in natural reading order.",
          "1. Strictly extract ONLY vocabulary pairs where BOTH the English word/phrase AND its Chinese translation are visibly printed in the image.",
          "2. Do NOT invent or translate standalone English words, paragraphs, or sentences that have no Chinese meaning printed beside them.",
          "3. Preserve compact part-of-speech labels (like n., v., adj., adv.) when visible, and convert any Simplified Chinese characters to standard Traditional Chinese.",
          "4. Strictly IGNORE phonetic symbols (KK/IPA), page numbers, headers/footers, and full example sentences.",
          "5. Return only clean vocabulary items in JSON matching the schema."
        ].join("\n");

    const vocabSchema = {
      type: "object",
      properties: {
        items: {
          type: "array",
          description: "Extracted English vocabulary words and their Traditional Chinese translations.",
          items: {
            type: "object",
            properties: {
              english: {
                type: "string",
                description: "English word or phrase, trimmed, without phonetic symbols or numbering."
              },
              chinese: {
                type: "string",
                description: "Concise Traditional Chinese meaning (optionally prefixed with part of speech like n./v./adj.)."
              }
            },
            required: ["english", "chinese"]
          }
        }
      },
      required: ["items"]
    };

    const ai = new GoogleGenAI({ apiKey: geminiApiKey });
    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      store: false,
      input: [
        { type: "text", text: prompt },
        { type: "image", data: imageBase64, mime_type: mimeType }
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: vocabSchema
      }
    });

    const rawText = interaction.output_text || "{}";
    const parsed = JSON.parse(rawText);
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];

    const dedup = new Map<string, { english: string; chinese: string }>();
    for (const item of rawItems) {
      const eng = typeof item?.english === "string" ? item.english.trim() : "";
      const chn = typeof item?.chinese === "string" ? item.chinese.trim() : "";
      if (eng && chn) {
        const key = eng.toLowerCase();
        if (!dedup.has(key)) {
          dedup.set(key, { english: eng, chinese: chn });
        }
      }
    }

    return jsonResponse({ items: Array.from(dedup.values()) }, 200);
  } catch (err) {
    console.error("extract-vocab error:", err);
    const message = err instanceof Error ? err.message : "影像辨識過程發生錯誤";
    return jsonResponse({ error: message }, 500);
  }
});
