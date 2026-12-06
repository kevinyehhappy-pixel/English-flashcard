// AnkiVocab Cloud-Synced Client Application (GitHub Pages + Supabase)
document.addEventListener("DOMContentLoaded", () => {
  // --- Configuration & Supabase Init ---
  const cfg = window.ANKI_CONFIG || {};
  const isConfigured =
    Boolean(cfg.SUPABASE_URL) &&
    Boolean(cfg.SUPABASE_ANON_KEY) &&
    !cfg.SUPABASE_URL.includes("YOUR_PROJECT_ID") &&
    !cfg.SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY");

  const supabaseClient =
    isConfigured && window.supabase
      ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
      : null;

  // --- Application State ---
  const state = {
    user: null,
    authMode: "signin", // "signin" | "signup"
    allCards: [],
    cards: [],
    currentIndex: 0,
    currentFilter: "all",
    isFlipped: false,
    stats: { total: 0, level1: 0, level2: 0, level3: 0, mastered_percentage: 0 },
    selectedFile: null,
    realtimeChannel: null,
    syncTimer: null
  };

  // --- Auth DOM Elements ---
  const authSection = document.getElementById("authSection");
  const mainApp = document.getElementById("mainApp");
  const configWarning = document.getElementById("configWarning");
  const tabSignIn = document.getElementById("tabSignIn");
  const tabSignUp = document.getElementById("tabSignUp");
  const authForm = document.getElementById("authForm");
  const authEmail = document.getElementById("authEmail");
  const authPassword = document.getElementById("authPassword");
  const authFeedback = document.getElementById("authFeedback");
  const btnAuthSubmit = document.getElementById("btnAuthSubmit");
  const btnSignOut = document.getElementById("btnSignOut");
  const userEmailDisplay = document.getElementById("userEmailDisplay");
  const syncStatusBadge = document.getElementById("syncStatusBadge");

  // --- Main App DOM Elements ---
  const flipContainer = document.getElementById("flipContainer");
  const cardStage = document.getElementById("cardStage");
  const emptyState = document.getElementById("emptyState");

  const frontEnglish = document.getElementById("frontEnglish");
  const backEnglish = document.getElementById("backEnglish");
  const backChinese = document.getElementById("backChinese");
  const cardLevelPillFront = document.getElementById("cardLevelPillFront");
  const cardLevelPillBack = document.getElementById("cardLevelPillBack");
  const reviewCountBadge = document.getElementById("reviewCountBadge");
  const cardCounter = document.getElementById("cardCounter");

  const dockBeforeFlip = document.getElementById("dockBeforeFlip");
  const dockAfterFlip = document.getElementById("dockAfterFlip");

  const btnShowAnswer = document.getElementById("btnShowAnswer");
  const btnPrevCard = document.getElementById("btnPrevCard");
  const btnNextCard = document.getElementById("btnNextCard");
  const btnShuffle = document.getElementById("btnShuffle");

  const btnRate1 = document.getElementById("btnRate1");
  const btnRate2 = document.getElementById("btnRate2");
  const btnRate3 = document.getElementById("btnRate3");

  const btnAudioFront = document.getElementById("btnAudioFront");
  const btnAudioBack = document.getElementById("btnAudioBack");

  const statTotal = document.getElementById("statTotal");
  const statL1 = document.getElementById("statL1");
  const statL2 = document.getElementById("statL2");
  const statL3 = document.getElementById("statL3");
  const statPct = document.getElementById("statPct");
  const masteryProgressBar = document.getElementById("masteryProgressBar");

  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabCountAll = document.getElementById("tabCountAll");
  const tabCount1 = document.getElementById("tabCount1");
  const tabCount2 = document.getElementById("tabCount2");
  const tabCount3 = document.getElementById("tabCount3");

  const uploadModal = document.getElementById("uploadModal");
  const btnOpenUpload = document.getElementById("btnOpenUpload");
  const btnCloseUpload = document.getElementById("btnCloseUpload");
  const btnCancelUpload = document.getElementById("btnCancelUpload");
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const btnSubmitUpload = document.getElementById("btnSubmitUpload");
  const uploadFeedback = document.getElementById("uploadFeedback");
  const btnLoadSample = document.getElementById("btnLoadSample");

  const wordListModal = document.getElementById("wordListModal");
  const btnToggleList = document.getElementById("btnToggleList");
  const btnCloseList = document.getElementById("btnCloseList");
  const vocabTableBody = document.getElementById("vocabTableBody");
  const searchInput = document.getElementById("searchInput");
  const tableTotalCount = document.getElementById("tableTotalCount");

  // --- Sync Status Helper ---
  function setSyncStatus(status, label) {
    syncStatusBadge.className = "sync-badge";
    if (status === "syncing") {
      syncStatusBadge.classList.add("syncing");
      syncStatusBadge.textContent = label || "● Syncing...";
    } else if (status === "error") {
      syncStatusBadge.classList.add("error");
      syncStatusBadge.textContent = label || "● Sync Error";
    } else {
      syncStatusBadge.textContent = label || "● Synced";
    }
  }

  // --- Auth UI Helpers ---
  function setAuthMode(mode) {
    state.authMode = mode;
    tabSignIn.classList.toggle("active", mode === "signin");
    tabSignUp.classList.toggle("active", mode === "signup");
    btnAuthSubmit.textContent = mode === "signin" ? "登入並同步字庫" : "建立帳號並開始使用";
    authPassword.autocomplete = mode === "signin" ? "current-password" : "new-password";
    authFeedback.classList.add("hidden");
  }

  function showAuthFeedback(msg, isSuccess = false) {
    authFeedback.textContent = msg;
    authFeedback.className = `auth-feedback ${isSuccess ? "success" : "error"}`;
    authFeedback.classList.remove("hidden");
  }

  function showAuthScreen() {
    authSection.classList.remove("hidden");
    mainApp.classList.add("hidden");
    unsubscribeRealtime();
  }

  function showMainApp(user) {
    state.user = user;
    userEmailDisplay.textContent = user.email || "Cloud Sync";
    authSection.classList.add("hidden");
    mainApp.classList.remove("hidden");
    fetchAllCards();
    subscribeRealtime();
  }

  // --- Supabase Realtime Subscription ---
  function unsubscribeRealtime() {
    if (state.realtimeChannel && supabaseClient) {
      supabaseClient.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
  }

  function subscribeRealtime() {
    if (!supabaseClient || !state.user) return;
    unsubscribeRealtime();

    state.realtimeChannel = supabaseClient
      .channel(`cards-sync-${state.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cards",
          filter: `user_id=eq.${state.user.id}`
        },
        () => {
          clearTimeout(state.syncTimer);
          state.syncTimer = setTimeout(() => {
            fetchAllCards({ preservePosition: true });
          }, 300);
        }
      )
      .subscribe();
  }

  // --- Data & Stats Logic ---
  function computeStats(cards) {
    const total = cards.length;
    let level1 = 0;
    let level2 = 0;
    let level3 = 0;

    for (const c of cards) {
      const lvl = Number(c.level);
      if (lvl === 2) level2++;
      else if (lvl === 3) level3++;
      else level1++;
    }

    const mastered_percentage = total > 0 ? Math.round((level3 / total) * 1000) / 10 : 0;
    return { total, level1, level2, level3, mastered_percentage };
  }

  function applyFilter(preservePosition = false) {
    const prevCardId =
      preservePosition && state.cards[state.currentIndex]
        ? state.cards[state.currentIndex].id
        : null;

    if (state.currentFilter === "all") {
      state.cards = [...state.allCards];
    } else {
      const targetLevel = Number(state.currentFilter);
      state.cards = state.allCards.filter((c) => Number(c.level) === targetLevel);
    }

    if (preservePosition && prevCardId !== null) {
      const foundIdx = state.cards.findIndex((c) => c.id === prevCardId);
      if (foundIdx !== -1) {
        state.currentIndex = foundIdx;
      } else {
        state.currentIndex = Math.min(state.currentIndex, Math.max(0, state.cards.length - 1));
      }
    } else {
      state.currentIndex = 0;
      state.isFlipped = false;
    }

    state.stats = computeStats(state.allCards);
    renderStats();
    renderCurrentCard();

    if (!wordListModal.classList.contains("hidden")) {
      renderWordList(searchInput.value);
    }
  }

  async function fetchAllCards({ preservePosition = false } = {}) {
    if (!supabaseClient || !state.user) return;
    setSyncStatus("syncing");

    try {
      const { data, error } = await supabaseClient
        .from("cards")
        .select("*")
        .order("id", { ascending: true });

      if (error) throw error;

      state.allCards = data || [];
      applyFilter(preservePosition);
      setSyncStatus("synced");
    } catch (err) {
      console.error("Failed to fetch cards:", err);
      setSyncStatus("error");
    }
  }

  async function rateCard(level) {
    if (!supabaseClient || !state.user || state.cards.length === 0) return;
    const currentCard = state.cards[state.currentIndex];
    if (!currentCard) return;

    const newReviewCount = (currentCard.review_count || 0) + 1;
    const nowIso = new Date().toISOString();

    setSyncStatus("syncing", "● Saving...");
    try {
      const { error } = await supabaseClient
        .from("cards")
        .update({
          level,
          review_count: newReviewCount,
          last_reviewed_at: nowIso
        })
        .eq("id", currentCard.id);

      if (error) throw error;

      // Update local cache immediately
      currentCard.level = level;
      currentCard.review_count = newReviewCount;
      currentCard.last_reviewed_at = nowIso;

      const masterCard = state.allCards.find((c) => c.id === currentCard.id);
      if (masterCard) {
        masterCard.level = level;
        masterCard.review_count = newReviewCount;
        masterCard.last_reviewed_at = nowIso;
      }

      state.stats = computeStats(state.allCards);
      renderStats();
      setSyncStatus("synced");

      // Advance to next card
      nextCard();
    } catch (err) {
      console.error("Error rating card:", err);
      setSyncStatus("error");
    }
  }

  async function deleteCard(cardId) {
    if (!supabaseClient || !state.user) return;
    if (!confirm("Are you sure you want to delete this word?")) return;

    setSyncStatus("syncing", "● Deleting...");
    try {
      const { error } = await supabaseClient
        .from("cards")
        .delete()
        .eq("id", Number(cardId));

      if (error) throw error;

      state.allCards = state.allCards.filter((c) => Number(c.id) !== Number(cardId));
      applyFilter(true);
      setSyncStatus("synced");
    } catch (err) {
      console.error("Error deleting card:", err);
      setSyncStatus("error");
    }
  }

  // --- CSV Parsing & Upsert (Client-Side) ---
  function decodeCsvBuffer(arrayBuffer) {
    const encodings = ["utf-8", "gbk", "windows-1252"];
    for (const enc of encodings) {
      try {
        const decoder = new TextDecoder(enc, { fatal: enc === "utf-8" });
        let text = decoder.decode(arrayBuffer);
        // Strip UTF-8 BOM if present
        if (text.charCodeAt(0) === 0xfeff) {
          text = text.slice(1);
        }
        return text;
      } catch (_) {
        continue;
      }
    }
    return null;
  }

  function parseCsvRows(text) {
    const rows = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentField += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          currentRow.push(currentField);
          currentField = "";
        } else if (ch === "\r" && next === "\n") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
          i++;
        } else if (ch === "\n" || ch === "\r") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
        } else {
          currentField += ch;
        }
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    return rows.filter((r) => r.some((field) => field.trim() !== ""));
  }

  function extractVocabPairs(csvText) {
    const rows = parseCsvRows(csvText);
    if (rows.length === 0) {
      throw new Error("CSV file is empty.");
    }

    const header = rows[0].map((h) => h.trim().toLowerCase());
    let engIdx = -1;
    let chnIdx = -1;

    header.forEach((col, i) => {
      if ((col.includes("english") || col.includes("vocab") || col.includes("word")) && engIdx === -1) {
        engIdx = i;
      }
      if (
        (col.includes("chinese") || col.includes("translation") || col.includes("trans") || col.includes("meaning")) &&
        chnIdx === -1
      ) {
        chnIdx = i;
      }
    });

    let startRow = 1;
    if (engIdx === -1 || chnIdx === -1) {
      if (rows[0].length >= 2) {
        engIdx = 0;
        chnIdx = 1;
        const firstCell = rows[0][0].trim().toLowerCase();
        if (firstCell.startsWith("english") || firstCell.includes("vocab")) {
          startRow = 1;
        } else {
          startRow = 0;
        }
      } else {
        throw new Error("CSV must have at least 2 columns: english_vocabs, chinese_translation");
      }
    }

    // Deduplicate case-insensitively (last row wins)
    const dedupMap = new Map();
    for (let i = startRow; i < rows.length; i++) {
      const row = rows[i];
      if (row.length > Math.max(engIdx, chnIdx)) {
        const eng = row[engIdx].trim();
        const chn = row[chnIdx].trim();
        if (eng && chn) {
          dedupMap.set(eng.toLowerCase(), { english: eng, chinese: chn });
        }
      }
    }

    const pairs = Array.from(dedupMap.values());
    if (pairs.length === 0) {
      throw new Error("No valid vocabulary rows found in CSV.");
    }
    return pairs;
  }

  async function upsertVocabPairs(pairs) {
    if (!supabaseClient || !state.user) {
      throw new Error("Not signed in.");
    }

    // Map existing words (case-insensitive) to preserve original casing and track insert vs update
    const existingMap = new Map();
    for (const c of state.allCards) {
      existingMap.set(c.english.toLowerCase(), c.english);
    }

    let inserted = 0;
    let updated = 0;
    const payload = pairs.map(({ english, chinese }) => {
      const key = english.toLowerCase();
      if (existingMap.has(key)) {
        updated++;
        return {
          user_id: state.user.id,
          english: existingMap.get(key),
          chinese
        };
      } else {
        inserted++;
        return {
          user_id: state.user.id,
          english,
          chinese
        };
      }
    });

    // Upsert in batches of 500
    const batchSize = 500;
    setSyncStatus("syncing", "● Uploading...");
    for (let i = 0; i < payload.length; i += batchSize) {
      const batch = payload.slice(i, i + batchSize);
      const { error } = await supabaseClient
        .from("cards")
        .upsert(batch, { onConflict: "user_id,english" });

      if (error) {
        setSyncStatus("error");
        throw error;
      }
    }

    await fetchAllCards();
    return { inserted, updated };
  }

  // --- Rendering UI ---
  function renderStats() {
    const s = state.stats;
    statTotal.textContent = s.total;
    statL1.textContent = s.level1;
    statL2.textContent = s.level2;
    statL3.textContent = s.level3;
    statPct.textContent = `${s.mastered_percentage}%`;
    masteryProgressBar.style.width = `${s.mastered_percentage}%`;

    tabCountAll.textContent = s.total;
    tabCount1.textContent = s.level1;
    tabCount2.textContent = s.level2;
    tabCount3.textContent = s.level3;
  }

  function getLevelMeta(level) {
    switch (Number(level)) {
      case 2:
        return { text: "Level 2: Familiar", className: "level-2" };
      case 3:
        return { text: "Level 3: Mastered", className: "level-3" };
      case 1:
      default:
        return { text: "Level 1: Unfamiliar", className: "level-1" };
    }
  }

  function renderCurrentCard() {
    if (state.cards.length === 0) {
      emptyState.classList.remove("hidden");
      cardStage.classList.add("hidden");
      cardCounter.textContent = "Card 0 / 0";
      return;
    }

    emptyState.classList.add("hidden");
    cardStage.classList.remove("hidden");

    const card = state.cards[state.currentIndex];
    const meta = getLevelMeta(card.level);

    frontEnglish.textContent = card.english;
    cardLevelPillFront.textContent = meta.text;
    cardLevelPillFront.className = `level-pill ${meta.className}`;

    backEnglish.textContent = card.english;
    backChinese.textContent = card.chinese;
    cardLevelPillBack.textContent = meta.text;
    cardLevelPillBack.className = `level-pill ${meta.className}`;
    reviewCountBadge.textContent = `Reviewed ${card.review_count || 0} times`;

    cardCounter.textContent = `Card ${state.currentIndex + 1} / ${state.cards.length}`;
    setFlipped(false);
  }

  function setFlipped(flipped) {
    state.isFlipped = flipped;
    if (flipped) {
      flipContainer.classList.add("flipped");
      dockBeforeFlip.classList.add("hidden");
      dockAfterFlip.classList.remove("hidden");
    } else {
      flipContainer.classList.remove("flipped");
      dockBeforeFlip.classList.remove("hidden");
      dockAfterFlip.classList.add("hidden");
    }
  }

  function toggleFlip() {
    setFlipped(!state.isFlipped);
  }

  function nextCard() {
    if (state.cards.length === 0) return;
    state.currentIndex = (state.currentIndex + 1) % state.cards.length;
    renderCurrentCard();
  }

  function prevCard() {
    if (state.cards.length === 0) return;
    state.currentIndex = (state.currentIndex - 1 + state.cards.length) % state.cards.length;
    renderCurrentCard();
  }

  function shuffleCards() {
    for (let i = state.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.cards[i], state.cards[j]] = [state.cards[j], state.cards[i]];
    }
    state.currentIndex = 0;
    renderCurrentCard();
  }

  function speakWord(word) {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = "en-US";
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  }

  // --- Word List Table ---
  function renderWordList(searchQuery = "") {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? state.allCards.filter(
          (c) => c.english.toLowerCase().includes(q) || c.chinese.toLowerCase().includes(q)
        )
      : state.allCards;

    tableTotalCount.textContent = `${list.length} cards`;
    vocabTableBody.innerHTML = "";

    if (list.length === 0) {
      vocabTableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding:30px;">No matching vocabulary found.</td></tr>`;
      return;
    }

    list.forEach((c, idx) => {
      const meta = getLevelMeta(c.level);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(c.english)}</strong></td>
        <td>${escapeHtml(c.chinese)}</td>
        <td><span class="level-pill ${meta.className}">${meta.text}</span></td>
        <td>${c.review_count || 0}</td>
        <td>
          <button class="btn-del" title="Delete word" data-id="${c.id}">🗑️</button>
        </td>
      `;
      vocabTableBody.appendChild(tr);
    });

    vocabTableBody.querySelectorAll(".btn-del").forEach((btn) => {
      btn.addEventListener("click", () => deleteCard(btn.dataset.id));
    });
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  // --- Auth Event Listeners ---
  tabSignIn.addEventListener("click", () => setAuthMode("signin"));
  tabSignUp.addEventListener("click", () => setAuthMode("signup"));

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!supabaseClient) return;

    const email = authEmail.value.trim();
    const password = authPassword.value;
    btnAuthSubmit.disabled = true;
    authFeedback.classList.add("hidden");

    try {
      if (state.authMode === "signin") {
        const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabaseClient.auth.signUp({ email, password });
        if (error) throw error;
        if (data.user && !data.session) {
          showAuthFeedback("註冊成功！請前往你的信箱點擊驗證連結後再登入。", true);
          setAuthMode("signin");
        }
      }
    } catch (err) {
      showAuthFeedback(err.message || "登入/註冊失敗，請檢查帳號密碼。");
    } finally {
      btnAuthSubmit.disabled = false;
    }
  });

  btnSignOut.addEventListener("click", async () => {
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
    state.user = null;
    state.allCards = [];
    state.cards = [];
    showAuthScreen();
  });

  // --- Main App Event Listeners ---
  flipContainer.addEventListener("click", () => toggleFlip());
  btnShowAnswer.addEventListener("click", () => setFlipped(true));
  btnNextCard.addEventListener("click", () => nextCard());
  btnPrevCard.addEventListener("click", () => prevCard());
  btnShuffle.addEventListener("click", () => shuffleCards());

  btnRate1.addEventListener("click", () => rateCard(1));
  btnRate2.addEventListener("click", () => rateCard(2));
  btnRate3.addEventListener("click", () => rateCard(3));

  btnAudioFront.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.cards[state.currentIndex]) {
      speakWord(state.cards[state.currentIndex].english);
    }
  });

  btnAudioBack.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.cards[state.currentIndex]) {
      speakWord(state.cards[state.currentIndex].english);
    }
  });

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.currentFilter = btn.dataset.level;
      applyFilter(false);
    });
  });

  // Keyboard Shortcuts
  window.addEventListener("keydown", (e) => {
    if (
      mainApp.classList.contains("hidden") ||
      document.activeElement.tagName === "INPUT" ||
      !uploadModal.classList.contains("hidden") ||
      !wordListModal.classList.contains("hidden")
    ) {
      return;
    }

    if (e.code === "Space") {
      e.preventDefault();
      toggleFlip();
    } else if (e.key === "1") {
      rateCard(1);
    } else if (e.key === "2") {
      rateCard(2);
    } else if (e.key === "3") {
      rateCard(3);
    } else if (e.key === "ArrowRight") {
      nextCard();
    } else if (e.key === "ArrowLeft") {
      prevCard();
    }
  });

  // Upload Modal Controls
  btnOpenUpload.addEventListener("click", () => {
    uploadFeedback.classList.add("hidden");
    uploadFeedback.textContent = "";
    btnSubmitUpload.disabled = true;
    btnSubmitUpload.textContent = "Start Import";
    fileInput.value = "";
    state.selectedFile = null;
    dropzone.querySelector(".drop-text").innerHTML =
      "<strong>Click to browse</strong> or drag and drop your .csv file here";
    uploadModal.classList.remove("hidden");
  });

  btnCloseUpload.addEventListener("click", () => uploadModal.classList.add("hidden"));
  btnCancelUpload.addEventListener("click", () => uploadModal.classList.add("hidden"));

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer.files.length > 0) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      handleFileSelected(e.target.files[0]);
    }
  });

  function handleFileSelected(file) {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      showUploadFeedback("Please select a valid .csv file.", false);
      return;
    }
    state.selectedFile = file;
    dropzone.querySelector(".drop-text").innerHTML = `Selected: <strong>${escapeHtml(file.name)}</strong> (${(
      file.size / 1024
    ).toFixed(1)} KB)`;
    btnSubmitUpload.disabled = false;
  }

  function showUploadFeedback(msg, isSuccess) {
    uploadFeedback.textContent = msg;
    uploadFeedback.className = `upload-feedback ${isSuccess ? "success" : "error"}`;
    uploadFeedback.classList.remove("hidden");
  }

  btnSubmitUpload.addEventListener("click", async () => {
    if (!state.selectedFile) return;

    btnSubmitUpload.disabled = true;
    btnSubmitUpload.textContent = "Importing...";

    try {
      const buffer = await state.selectedFile.arrayBuffer();
      const text = decodeCsvBuffer(buffer);
      if (!text) {
        throw new Error("Could not decode CSV file. Please use UTF-8 or GBK encoding.");
      }

      const pairs = extractVocabPairs(text);
      const { inserted, updated } = await upsertVocabPairs(pairs);

      showUploadFeedback(`Successfully synced! Inserted: ${inserted}, Updated: ${updated}`, true);
      setTimeout(() => {
        uploadModal.classList.add("hidden");
        btnSubmitUpload.textContent = "Start Import";
      }, 1200);
    } catch (err) {
      showUploadFeedback(err.message || "Failed to import CSV file.", false);
      btnSubmitUpload.disabled = false;
      btnSubmitUpload.textContent = "Start Import";
    }
  });

  // Load Sample Deck Button
  btnLoadSample.addEventListener("click", async () => {
    btnLoadSample.disabled = true;
    btnLoadSample.textContent = "Loading...";
    try {
      const res = await fetch("./sample.csv");
      if (!res.ok) throw new Error("Could not load sample.csv");
      const text = await res.text();
      const pairs = extractVocabPairs(text);
      await upsertVocabPairs(pairs);
    } catch (err) {
      console.error("Error loading sample:", err);
      alert("載入範例字庫失敗：" + (err.message || "未知錯誤"));
    } finally {
      btnLoadSample.disabled = false;
      btnLoadSample.innerHTML = "<span>✨</span> Load Sample";
    }
  });

  // Word List Modal Controls
  btnToggleList.addEventListener("click", () => {
    wordListModal.classList.remove("hidden");
    searchInput.value = "";
    renderWordList();
  });
  btnCloseList.addEventListener("click", () => wordListModal.classList.add("hidden"));

  searchInput.addEventListener("input", (e) => {
    renderWordList(e.target.value);
  });

  // Auto-sync when returning to tab on phone or PC
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.user) {
      fetchAllCards({ preservePosition: true });
    }
  });

  // --- Bootstrap ---
  async function init() {
    if (!supabaseClient) {
      configWarning.classList.remove("hidden");
      btnAuthSubmit.disabled = true;
      showAuthScreen();
      return;
    }

    const { data, error } = await supabaseClient.auth.getSession();
    if (!error && data.session && data.session.user) {
      showMainApp(data.session.user);
    } else {
      showAuthScreen();
    }

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (session && session.user) {
        if (!state.user || state.user.id !== session.user.id) {
          showMainApp(session.user);
        }
      } else {
        state.user = null;
        showAuthScreen();
      }
    });
  }

  init();
});
