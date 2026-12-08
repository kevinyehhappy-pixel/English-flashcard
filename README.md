# AnkiVocab - 雲端同步英文單字複習卡片 PWA

託管於 **GitHub Pages**、搭配 **Supabase**（雲端 PostgreSQL + Realtime 同步 + Edge Function）與 **Gemini Vision AI** 影像辨識的跨裝置英文單字複習卡片應用。

---

## 🚀 部署與設定指南

### Step 1：設定 Supabase 資料庫與帳號驗證

1. 前往 [Supabase](https://supabase.com) 建立免費專案。
2. 開啟 **SQL Editor → New Query**：
   - **全新建立**：執行 [`supabase_setup.sql`](supabase_setup.sql)（建立 `cards`、`folders`、`card_folders`、RLS 權限與 Realtime）。
   - **已建立過 `cards` 表**：執行 [`supabase_folders_migration.sql`](supabase_folders_migration.sql) 補上資料夾功能。
3. 前往 **Project Settings → API** 複製 **Project URL** 與 **Publishable / anon public key**，填入 [`config.js`](config.js)。
4. **使用者名稱登入設定（必要）**：前往 **Authentication → Providers → Email**，確認 **Enable Email provider = ON**，並將 **Confirm email** 設為 **OFF**。

### Step 2：部署影像辨識 Edge Function（拍照匯入課本單字）

免裝 CLI，直接透過 Supabase 網頁後台 2 分鐘即可完成：

1. 到 [Google AI Studio](https://aistudio.google.com/apikey) 免費取得一組 **Gemini API Key**。
2. 進入 Supabase 專案左側 **Edge Functions** → **Secrets（或 Manage secrets）**：
   - 新增一筆 Secret：Name 填 **`GEMINI_API_KEY`**，Value 貼入你的 Gemini API Key 後儲存。
3. 點擊 **Edge Functions → Deploy a new function → Via Editor**：
   - Function name 必須填 **`extract-vocab`**。
   - 將本專案 [`supabase/functions/extract-vocab/index.ts`](supabase/functions/extract-vocab/index.ts) 的完整程式碼貼入編輯器。
   - 若編輯器右側有 **Verify JWT** 開關，請保持開啟或依預設（程式內已自行驗證使用者登入狀態），按下 **Deploy** 即可！

### Step 3：發布至 GitHub Pages

1. 推送程式碼到 GitHub（`main` 或 `master` 分支）：
   ```bash
   git add .
   git commit -m "Update dark theme and add Gemini Vision image import"
   git push
   ```
2. 在 GitHub Repository 的 **Settings → Pages** 選擇 **Deploy from a branch** → 你的分支 → `/ (root)` 儲存。
3. 在 Supabase **Authentication → URL Configuration** 將 GitHub Pages 網址加入 **Site URL** 與 **Redirect URLs**。

---

## 🌟 主要功能

- **拍照／圖片 AI 辨識匯入**：
  - 手機可直接拍照或一次多選最多 5 張課本／單字書照片；電腦支援拖曳與 `Ctrl+V` 貼上截圖。
  - 自動壓縮後透過 Supabase Edge Function 呼叫 Gemini Vision（`gemini-4-hydrogen`）提取英文單字與繁體中文釋義（自動過濾音標、頁碼、例句），可選擇無中文時自動補翻，並提供可編輯校對表與資料夾分類匯入。
- **Light / Dark 雙主題**：
  - 支援暖紙感 Light Mode 與莫蘭迪深靛藍 Dark Mode（跟隨系統或右上角一鍵切換）。
- **多層資料夾分類與自訂考試範圍**：
  - 單字可同時屬於多個資料夾且共用熟練度，支援三態勾選樹與批次整理。
- **Tinder 式手勢滑動評分 + 智慧優先排序 + PWA 離線複習**。
