// AnkiVocab Cloud-Synced & Offline-First Client Application (GitHub Pages + Supabase + PWA)
document.addEventListener("DOMContentLoaded", () => {
  // --- Register Service Worker (PWA Offline Shell) ---
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch((err) => {
        console.warn("Service Worker registration failed:", err);
      });
  }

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

  // --- Storage Keys & Auth Domain ---
  const USERNAME_DOMAIN = "ankivocab.app";
  const LAST_USER_KEY = "ankivocab_last_user";
  const cardsCacheKey = (uid) => `ankivocab_cards_${uid}`;
  const queueKey = (uid) => `ankivocab_queue_${uid}`;

  // --- Application State ---
  const state = {
    user: null,
    authMode: "signin", // "signin" | "signup"
    allCards: [],
    cards: [],
    currentIndex: 0,
    currentFilter: "all",
    sortMode: "smart", // "smart" | "shuffle"
    isFlipped: false,
    stats: { total: 0, level1: 0, level2: 0, level3: 0, mastered_percentage: 0 },
    selectedFile: null,
    realtimeChannel: null,
    syncTimer: null,
    syncState: "synced", // "synced" | "syncing" | "error"
    isFlushingQueue: false
  };

  // --- Auth DOM Elements ---
  const authSection = document.getElementById("authSection");
  const mainApp = document.getElementById("mainApp");
  const configWarning = document.getElementById("configWarning");
  const tabSignIn = document.getElementById("tabSignIn");
  const tabSignUp = document.getElementById("tabSignUp");
  const authForm = document.getElementById("authForm");
  const authUsername = document.getElementById("authUsername");
  const authPassword = document.getElementById("authPassword");
  const authFeedback = document.getElementById("authFeedback");
  const btnAuthSubmit = document.getElementById("btnAuthSubmit");
  const btnSignOut = document.getElementById("btnSignOut");
  const userNameDisplay = document.getElementById("userNameDisplay");
  const syncStatusBadge = document.getElementById("syncStatusBadge");

  // --- Main App DOM Elements ---
  const cardSwipeWrap = document.getElementById("cardSwipeWrap");
  const swipeOverlay = document.getElementById("swipeOverlay");
  const swipeStamp = document.getElementById("swipeStamp");
  const flipContainer = document.getElementById("flipContainer");
  const flipper = document.getElementById("flipper");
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
  const btnSmartSort = document.getElementById("btnSmartSort");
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

  // Upload CSV Modal
  const uploadModal = document.getElementById("uploadModal");
  const btnOpenUpload = document.getElementById("btnOpenUpload");
  const btnCloseUpload = document.getElementById("btnCloseUpload");
  const btnCancelUpload = document.getElementById("btnCancelUpload");
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const btnSubmitUpload = document.getElementById("btnSubmitUpload");
  const uploadFeedback = document.getElementById("uploadFeedback");
  const btnLoadSample = document.getElementById("btnLoadSample");

  // Word List Modal
  const wordListModal = document.getElementById("wordListModal");
  const btnToggleList = document.getElementById("btnToggleList");
  const btnCloseList = document.getElementById("btnCloseList");
  const vocabTableBody = document.getElementById("vocabTableBody");
  const searchInput = document.getElementById("searchInput");
  const tableTotalCount = document.getElementById("tableTotalCount");
  const btnAddFromList = document.getElementById("btnAddFromList");

  // Add / Edit Word Modal
  const wordFormModal = document.getElementById("wordFormModal");
  const wordFormTitle = document.getElementById("wordFormTitle");
  const wordForm = document.getElementById("wordForm");
  const editCardId = document.getElementById("editCardId");
  const inputWordEnglish = document.getElementById("inputWordEnglish");
  const inputWordChinese = document.getElementById("inputWordChinese");
  const inputWordLevel = document.getElementById("inputWordLevel");
  const wordFormFeedback = document.getElementById("wordFormFeedback");
  const btnOpenAddWord = document.getElementById("btnOpenAddWord");
  const btnCloseWordForm = document.getElementById("btnCloseWordForm");
  const btnCancelWordForm = document.getElementById("btnCancelWordForm");
  const btnSubmitWordForm = document.getElementById("btnSubmitWordForm");

  // --- Local Cache & Offline Queue Helpers ---
  function safeJsonParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function loadLastUser() {
    return safeJsonParse(localStorage.getItem(LAST_USER_KEY), null);
  }

  function saveLastUser(user) {
    if (!user) return;
    localStorage.setItem(
      LAST_USER_KEY,
      JSON.stringify({
        id: user.id,
        email: user.email || "",
        username: getDisplayUsername(user)
      })
    );
  }

  function clearLastUser() {
    localStorage.removeItem(LAST_USER_KEY);
  }

  function loadCachedCards(uid) {
    return safeJsonParse(localStorage.getItem(cardsCacheKey(uid)), []);
  }

  function saveCachedCards(uid, cards) {
    if (!uid) return;
    try {
      localStorage.setItem(cardsCacheKey(uid), JSON.stringify(cards));
    } catch (err) {
      console.warn("Could not save cards cache:", err);
    }
  }

  function loadQueue(uid) {
    if (!uid) return [];
    return safeJsonParse(localStorage.getItem(queueKey(uid)), []);
  }

  function saveQueue(uid, queue) {
    if (!uid) return;
    try {
      localStorage.setItem(queueKey(uid), JSON.stringify(queue));
    } catch (err) {
      console.warn("Could not save offline queue:", err);
    }
  }

  function getPendingCount() {
    return state.user ? loadQueue(state.user.id).length : 0;
  }

  function isNetworkError(err) {
    if (!navigator.onLine) return true;
    const msg = String(err && (err.message || err.details || err)).toLowerCase();
    return (
      msg.includes("failed to fetch") ||
      msg.includes("networkerror") ||
      msg.includes("network request failed") ||
      msg.includes("load failed") ||
      msg.includes("fetch")
    );
  }

  function updateSyncBadge(overrideState) {
    if (overrideState) {
      state.syncState = overrideState;
    }
    const pending = getPendingCount();
    syncStatusBadge.className = "sync-badge";

    if (!navigator.onLine) {
      syncStatusBadge.classList.add("offline");
      syncStatusBadge.textContent = pending > 0 ? `● Offline (${pending} pending)` : "● Offline";
      return;
    }

    if (state.syncState === "syncing" || state.isFlushingQueue) {
      syncStatusBadge.classList.add("syncing");
      syncStatusBadge.textContent = pending > 0 ? `● Syncing (${pending})...` : "● Syncing...";
    } else if (state.syncState === "error") {
      syncStatusBadge.classList.add("error");
      syncStatusBadge.textContent = pending > 0 ? `● Retry (${pending})` : "● Sync Error";
    } else if (pending > 0) {
      syncStatusBadge.classList.add("syncing");
      syncStatusBadge.textContent = `● Pending (${pending})`;
    } else {
      syncStatusBadge.textContent = "● Synced";
    }
  }

  function enqueueOp(op) {
    if (!state.user) return;
    const queue = loadQueue(state.user.id);
    queue.push(op);
    saveQueue(state.user.id, queue);
    updateSyncBadge();
  }

  async function flushOfflineQueue() {
    if (!navigator.onLine || !supabaseClient || !state.user || state.isFlushingQueue) {
      updateSyncBadge();
      return;
    }

    const uid = state.user.id;
    let queue = loadQueue(uid);
    if (queue.length === 0) {
      updateSyncBadge("synced");
      return;
    }

    state.isFlushingQueue = true;
    updateSyncBadge("syncing");

    let processed = 0;
    try {
      for (let i = 0; i < queue.length; i++) {
        const op = queue[i];
        let error = null;

        if (op.type === "upsert") {
          const record = {
            user_id: uid,
            english: op.english,
            chinese: op.chinese
          };
          if (!op.preserveProgress) {
            record.level = op.level ?? 1;
            record.review_count = op.review_count ?? 0;
            record.last_reviewed_at = op.last_reviewed_at ?? null;
          }
          const res = await supabaseClient
            .from("cards")
            .upsert(record, { onConflict: "user_id,english" });
          error = res.error;
        } else if (op.type === "rate") {
          const payload = {
            level: op.level,
            review_count: op.review_count,
            last_reviewed_at: op.last_reviewed_at
          };
          if (op.cardId > 0) {
            const res = await supabaseClient.from("cards").update(payload).eq("id", op.cardId);
            error = res.error;
          } else {
            const res = await supabaseClient
              .from("cards")
              .update(payload)
              .eq("user_id", uid)
              .eq("english", op.english);
            error = res.error;
          }
        } else if (op.type === "edit") {
          const payload = {
            english: op.english,
            chinese: op.chinese,
            level: op.level
          };
          if (op.cardId > 0) {
            const res = await supabaseClient.from("cards").update(payload).eq("id", op.cardId);
            error = res.error;
          } else {
            const res = await supabaseClient
              .from("cards")
              .update(payload)
              .eq("user_id", uid)
              .eq("english", op.oldEnglish);
            error = res.error;
          }
        } else if (op.type === "delete") {
          if (op.cardId > 0) {
            const res = await supabaseClient.from("cards").delete().eq("id", op.cardId);
            error = res.error;
          } else {
            const res = await supabaseClient
              .from("cards")
              .delete()
              .eq("user_id", uid)
              .eq("english", op.english);
            error = res.error;
          }
        }

        if (error) {
          if (isNetworkError(error)) {
            throw error;
          }
          // Non-network conflict/missing row error: skip so queue doesn't jam permanently
          console.warn("Skipped failed queued op:", op, error);
        }
        processed++;
      }

      saveQueue(uid, []);
      state.isFlushingQueue = false;
      updateSyncBadge("synced");
      await fetchAllCards({ preservePosition: true, skipFlush: true });
    } catch (err) {
      if (processed > 0) {
        saveQueue(uid, queue.slice(processed));
      }
      state.isFlushingQueue = false;
      updateSyncBadge(isNetworkError(err) ? "synced" : "error");
    }
  }

  // --- Auth UI Helpers ---
  function usernameToInternalEmail(rawInput) {
    const trimmed = String(rawInput || "").trim();
    if (trimmed.includes("@")) {
      return trimmed.toLowerCase();
    }
    if (!/^[a-zA-Z0-9._-]{2,30}$/.test(trimmed)) {
      throw new Error("使用者名稱請輸入 2–30 個英文字母、數字、點(.)、底線(_)或連字號(-)。");
    }
    return `${trimmed.toLowerCase()}@${USERNAME_DOMAIN}`;
  }

  function getDisplayUsername(user) {
    if (!user) return "Cloud Sync";
    if (user.user_metadata && user.user_metadata.username) {
      return user.user_metadata.username;
    }
    if (user.username) {
      return user.username;
    }
    if (user.email) {
      const suffix = `@${USERNAME_DOMAIN}`;
      return user.email.endsWith(suffix) ? user.email.slice(0, -suffix.length) : user.email;
    }
    return "Cloud Sync";
  }

  function formatAuthError(err) {
    const msg = String(err && err.message ? err.message : "");
    const lower = msg.toLowerCase();
    if (lower.includes("invalid login credentials")) {
      return "使用者名稱或密碼錯誤。";
    }
    if (lower.includes("user already registered")) {
      return "此使用者名稱已被註冊，請改用登入或換一個名稱。";
    }
    if (lower.includes("email not confirmed")) {
      return "此帳號尚未完成驗證。使用「使用者名稱登入」時，請先到 Supabase 後台 Authentication → Providers → Email 關閉「Confirm email」。";
    }
    if (
      lower.includes("email logins are disabled") ||
      lower.includes("email signups are disabled") ||
      lower.includes("provider is not enabled")
    ) {
      return "Supabase 的「Email」提供者被關閉了！請到 Supabase 後台 Authentication → Providers → Email 將「Enable Email provider」保持開啟（ON），只關閉「Confirm email」（OFF）即可。";
    }
    if (lower.includes("rate limit")) {
      return "請求過於頻繁，請稍候再試，並確認 Supabase 後台已關閉「Confirm email」。";
    }
    return msg || "登入/註冊失敗，請檢查使用者名稱與密碼。";
  }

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
    saveLastUser(user);
    userNameDisplay.textContent = getDisplayUsername(user);
    authSection.classList.add("hidden");
    mainApp.classList.remove("hidden");

    // Load cached cards immediately for instant startup
    const cached = loadCachedCards(user.id);
    if (cached.length > 0) {
      state.allCards = cached;
      applyFilter(false);
    }

    updateSyncBadge();
    if (navigator.onLine) {
      flushOfflineQueue().then(() => {
        fetchAllCards({ preservePosition: cached.length > 0, skipFlush: true });
      });
    }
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
          if (getPendingCount() > 0 || state.isFlushingQueue) return;
          clearTimeout(state.syncTimer);
          state.syncTimer = setTimeout(() => {
            fetchAllCards({ preservePosition: true, skipFlush: true });
          }, 300);
        }
      )
      .subscribe();
  }

  // --- Data, Smart Priority Sorting & Stats Logic ---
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

  function smartSortCards(cards) {
    return [...cards].sort((a, b) => {
      const lvlDiff = Number(a.level || 1) - Number(b.level || 1);
      if (lvlDiff !== 0) return lvlDiff;

      const timeA = a.last_reviewed_at ? Date.parse(a.last_reviewed_at) || 0 : 0;
      const timeB = b.last_reviewed_at ? Date.parse(b.last_reviewed_at) || 0 : 0;
      if (timeA !== timeB) return timeA - timeB;

      const revDiff = (a.review_count || 0) - (b.review_count || 0);
      if (revDiff !== 0) return revDiff;

      return Number(a.id) - Number(b.id);
    });
  }

  function updateSortButtons() {
    btnSmartSort.classList.toggle("active", state.sortMode === "smart");
    btnShuffle.classList.toggle("active", state.sortMode === "shuffle");
  }

  function applyFilter(preservePosition = false) {
    const prevCardId =
      preservePosition && state.cards[state.currentIndex]
        ? state.cards[state.currentIndex].id
        : null;

    let filtered =
      state.currentFilter === "all"
        ? [...state.allCards]
        : state.allCards.filter((c) => Number(c.level) === Number(state.currentFilter));

    if (state.sortMode === "smart") {
      filtered = smartSortCards(filtered);
    } else if (preservePosition && state.cards.length > 0) {
      // Preserve shuffled order for existing cards, append new ones
      const orderMap = new Map(state.cards.map((c, idx) => [c.id, idx]));
      filtered.sort((a, b) => {
        const ia = orderMap.has(a.id) ? orderMap.get(a.id) : Number.MAX_SAFE_INTEGER;
        const ib = orderMap.has(b.id) ? orderMap.get(b.id) : Number.MAX_SAFE_INTEGER;
        return ia - ib;
      });
    } else if (state.sortMode === "shuffle") {
      for (let i = filtered.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [filtered[i], filtered[j]] = [filtered[j], filtered[i]];
      }
    }

    state.cards = filtered;

    if (preservePosition && prevCardId !== null) {
      const foundIdx = state.cards.findIndex((c) => c.id === prevCardId);
      if (foundIdx !== -1) {
        state.currentIndex = foundIdx;
      } else {
        state.currentIndex =
          state.cards.length > 0
            ? Math.min(state.currentIndex, state.cards.length - 1)
            : 0;
      }
    } else {
      state.currentIndex = 0;
      state.isFlipped = false;
    }

    updateSortButtons();
    state.stats = computeStats(state.allCards);
    renderStats();
    renderCurrentCard({ instantReset: preservePosition });

    if (!wordListModal.classList.contains("hidden")) {
      renderWordList(searchInput.value);
    }
  }

  async function fetchAllCards({ preservePosition = false, skipFlush = false } = {}) {
    if (!supabaseClient || !state.user) return;
    if (!navigator.onLine) {
      updateSyncBadge();
      return;
    }

    if (!skipFlush && getPendingCount() > 0) {
      await flushOfflineQueue();
      return;
    }

    updateSyncBadge("syncing");
    try {
      const { data, error } = await supabaseClient
        .from("cards")
        .select("*")
        .order("id", { ascending: true });

      if (error) throw error;

      state.allCards = data || [];
      saveCachedCards(state.user.id, state.allCards);
      applyFilter(preservePosition);
      updateSyncBadge("synced");
    } catch (err) {
      console.error("Failed to fetch cards:", err);
      updateSyncBadge(isNetworkError(err) ? "synced" : "error");
    }
  }

  // --- Optimistic Instant Rating ---
  async function rateCard(level) {
    if (!state.user || state.cards.length === 0) return;
    const currentCard = state.cards[state.currentIndex];
    if (!currentCard) return;

    const newReviewCount = (currentCard.review_count || 0) + 1;
    const nowIso = new Date().toISOString();

    // 1. Optimistic local update immediately (zero lag)
    currentCard.level = level;
    currentCard.review_count = newReviewCount;
    currentCard.last_reviewed_at = nowIso;

    const masterCard = state.allCards.find((c) => c.id === currentCard.id);
    if (masterCard) {
      masterCard.level = level;
      masterCard.review_count = newReviewCount;
      masterCard.last_reviewed_at = nowIso;
    }

    saveCachedCards(state.user.id, state.allCards);
    state.stats = computeStats(state.allCards);
    renderStats();

    // 2. Advance card immediately; remove from current filtered deck if level no longer matches
    if (state.currentFilter !== "all" && Number(state.currentFilter) !== level) {
      state.cards.splice(state.currentIndex, 1);
      if (state.currentIndex >= state.cards.length) {
        state.currentIndex = 0;
      }
    } else if (state.cards.length > 0) {
      state.currentIndex = (state.currentIndex + 1) % state.cards.length;
    }
    renderCurrentCard({ instantReset: true });

    // 3. Background cloud sync or offline queue
    const op = {
      type: "rate",
      cardId: Number(currentCard.id),
      english: currentCard.english,
      level,
      review_count: newReviewCount,
      last_reviewed_at: nowIso
    };

    if (!navigator.onLine || !supabaseClient || op.cardId < 0 || getPendingCount() > 0) {
      enqueueOp(op);
      if (navigator.onLine && getPendingCount() > 0) {
        flushOfflineQueue();
      }
      return;
    }

    updateSyncBadge("syncing");
    try {
      const { error } = await supabaseClient
        .from("cards")
        .update({
          level,
          review_count: newReviewCount,
          last_reviewed_at: nowIso
        })
        .eq("id", op.cardId);

      if (error) throw error;
      updateSyncBadge("synced");
    } catch (err) {
      console.error("Error rating card, queued offline:", err);
      enqueueOp(op);
      if (!isNetworkError(err)) {
        updateSyncBadge("error");
      }
    }
  }

  async function deleteCard(cardId) {
    if (!state.user) return;
    const numericId = Number(cardId);
    const targetCard = state.allCards.find((c) => Number(c.id) === numericId);
    if (!targetCard) return;
    if (!confirm(`Are you sure you want to delete "${targetCard.english}"?`)) return;

    // Optimistic local delete
    state.allCards = state.allCards.filter((c) => Number(c.id) !== numericId);
    saveCachedCards(state.user.id, state.allCards);
    applyFilter(true);

    const op = {
      type: "delete",
      cardId: numericId,
      english: targetCard.english
    };

    if (!navigator.onLine || !supabaseClient || numericId < 0 || getPendingCount() > 0) {
      enqueueOp(op);
      if (navigator.onLine && getPendingCount() > 0) {
        flushOfflineQueue();
      }
      return;
    }

    updateSyncBadge("syncing");
    try {
      const { error } = await supabaseClient.from("cards").delete().eq("id", numericId);
      if (error) throw error;
      updateSyncBadge("synced");
    } catch (err) {
      console.error("Error deleting card, queued offline:", err);
      enqueueOp(op);
      if (!isNetworkError(err)) {
        updateSyncBadge("error");
      }
    }
  }

  // --- Add / Edit Word Modal ---
  function openAddWordModal() {
    wordFormTitle.textContent = "Add New Word";
    editCardId.value = "";
    inputWordEnglish.value = "";
    inputWordChinese.value = "";
    inputWordLevel.value = "1";
    btnSubmitWordForm.textContent = "Save Word";
    wordFormFeedback.classList.add("hidden");
    wordFormModal.classList.remove("hidden");
    setTimeout(() => inputWordEnglish.focus(), 30);
  }

  function openEditWordModal(card) {
    wordFormTitle.textContent = "Edit Word";
    editCardId.value = String(card.id);
    inputWordEnglish.value = card.english;
    inputWordChinese.value = card.chinese;
    inputWordLevel.value = String(card.level || 1);
    btnSubmitWordForm.textContent = "Update Word";
    wordFormFeedback.classList.add("hidden");
    wordFormModal.classList.remove("hidden");
    setTimeout(() => inputWordEnglish.focus(), 30);
  }

  function closeWordFormModal() {
    wordFormModal.classList.add("hidden");
  }

  function showWordFormFeedback(msg, isSuccess = false) {
    wordFormFeedback.textContent = msg;
    wordFormFeedback.className = `upload-feedback ${isSuccess ? "success" : "error"}`;
    wordFormFeedback.classList.remove("hidden");
  }

  async function handleSaveWordForm(e) {
    e.preventDefault();
    if (!state.user) return;

    const english = inputWordEnglish.value.trim();
    const chinese = inputWordChinese.value.trim();
    const level = Number(inputWordLevel.value) || 1;
    const editingIdRaw = editCardId.value.trim();

    if (!english || !chinese) {
      showWordFormFeedback("Please fill in both English word and Chinese translation.");
      return;
    }

    btnSubmitWordForm.disabled = true;
    wordFormFeedback.classList.add("hidden");

    try {
      if (editingIdRaw) {
        // Edit existing word
        const numericId = Number(editingIdRaw);
        const target = state.allCards.find((c) => Number(c.id) === numericId);
        if (!target) throw new Error("Card not found.");

        const duplicate = state.allCards.find(
          (c) => Number(c.id) !== numericId && c.english.toLowerCase() === english.toLowerCase()
        );
        if (duplicate) {
          throw new Error(`"${duplicate.english}" already exists in your deck.`);
        }

        const oldEnglish = target.english;
        target.english = english;
        target.chinese = chinese;
        target.level = level;
        saveCachedCards(state.user.id, state.allCards);
        applyFilter(true);

        const op = { type: "edit", cardId: numericId, oldEnglish, english, chinese, level };
        if (!navigator.onLine || !supabaseClient || numericId < 0 || getPendingCount() > 0) {
          enqueueOp(op);
          if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
        } else {
          updateSyncBadge("syncing");
          const { error } = await supabaseClient
            .from("cards")
            .update({ english, chinese, level })
            .eq("id", numericId);
          if (error) {
            if (isNetworkError(error)) {
              enqueueOp(op);
            } else {
              throw error;
            }
          } else {
            updateSyncBadge("synced");
          }
        }
      } else {
        // Add new word (or update if same English word already exists)
        const existing = state.allCards.find(
          (c) => c.english.toLowerCase() === english.toLowerCase()
        );
        const canonicalEnglish = existing ? existing.english : english;

        if (existing) {
          existing.chinese = chinese;
          existing.level = level;
        } else {
          state.allCards.push({
            id: -Date.now(),
            user_id: state.user.id,
            english: canonicalEnglish,
            chinese,
            level,
            review_count: 0,
            last_reviewed_at: null,
            created_at: new Date().toISOString()
          });
        }
        saveCachedCards(state.user.id, state.allCards);
        applyFilter(true);

        const op = {
          type: "upsert",
          english: canonicalEnglish,
          chinese,
          level,
          review_count: existing ? existing.review_count || 0 : 0,
          last_reviewed_at: existing ? existing.last_reviewed_at || null : null,
          preserveProgress: false
        };

        if (!navigator.onLine || !supabaseClient || getPendingCount() > 0) {
          enqueueOp(op);
          if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
        } else {
          updateSyncBadge("syncing");
          const { data, error } = await supabaseClient
            .from("cards")
            .upsert(
              {
                user_id: state.user.id,
                english: canonicalEnglish,
                chinese,
                level
              },
              { onConflict: "user_id,english" }
            )
            .select()
            .single();

          if (error) {
            if (isNetworkError(error)) {
              enqueueOp(op);
            } else {
              throw error;
            }
          } else if (data) {
            const idx = state.allCards.findIndex(
              (c) => c.english.toLowerCase() === canonicalEnglish.toLowerCase()
            );
            if (idx !== -1) {
              state.allCards[idx] = data;
              saveCachedCards(state.user.id, state.allCards);
              applyFilter(true);
            }
            updateSyncBadge("synced");
          }
        }
      }

      closeWordFormModal();
    } catch (err) {
      showWordFormFeedback(err.message || "Failed to save word.");
    } finally {
      btnSubmitWordForm.disabled = false;
    }
  }

  // --- CSV Parsing & Offline-Aware Upsert ---
  function decodeCsvBuffer(arrayBuffer) {
    const encodings = ["utf-8", "gbk", "windows-1252"];
    for (const enc of encodings) {
      try {
        const decoder = new TextDecoder(enc, { fatal: enc === "utf-8" });
        let text = decoder.decode(arrayBuffer);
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
        startRow = firstCell.startsWith("english") || firstCell.includes("vocab") ? 1 : 0;
      } else {
        throw new Error("CSV must have at least 2 columns: english_vocabs, chinese_translation");
      }
    }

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
    if (!state.user) {
      throw new Error("Not signed in.");
    }

    const existingMap = new Map();
    for (const c of state.allCards) {
      existingMap.set(c.english.toLowerCase(), c);
    }

    let inserted = 0;
    let updated = 0;
    let tempSeed = Date.now();

    const payload = pairs.map(({ english, chinese }) => {
      const key = english.toLowerCase();
      const existing = existingMap.get(key);
      if (existing) {
        updated++;
        existing.chinese = chinese;
        return {
          user_id: state.user.id,
          english: existing.english,
          chinese
        };
      } else {
        inserted++;
        const newCard = {
          id: -(tempSeed++),
          user_id: state.user.id,
          english,
          chinese,
          level: 1,
          review_count: 0,
          last_reviewed_at: null,
          created_at: new Date().toISOString()
        };
        state.allCards.push(newCard);
        existingMap.set(key, newCard);
        return {
          user_id: state.user.id,
          english,
          chinese
        };
      }
    });

    // Apply locally immediately
    saveCachedCards(state.user.id, state.allCards);
    applyFilter(false);

    if (!navigator.onLine || !supabaseClient || getPendingCount() > 0) {
      for (const item of payload) {
        enqueueOp({
          type: "upsert",
          english: item.english,
          chinese: item.chinese,
          preserveProgress: true
        });
      }
      if (navigator.onLine && getPendingCount() > 0) {
        flushOfflineQueue();
      }
      return { inserted, updated, offlineQueued: true };
    }

    const batchSize = 500;
    updateSyncBadge("syncing");
    try {
      for (let i = 0; i < payload.length; i += batchSize) {
        const batch = payload.slice(i, i + batchSize);
        const { error } = await supabaseClient
          .from("cards")
          .upsert(batch, { onConflict: "user_id,english" });
        if (error) throw error;
      }

      await fetchAllCards({ skipFlush: true });
      return { inserted, updated, offlineQueued: false };
    } catch (err) {
      if (isNetworkError(err)) {
        for (const item of payload) {
          enqueueOp({
            type: "upsert",
            english: item.english,
            chinese: item.chinese,
            preserveProgress: true
          });
        }
        return { inserted, updated, offlineQueued: true };
      }
      updateSyncBadge("error");
      throw err;
    }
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

  function renderCurrentCard({ instantReset = false } = {}) {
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

    if (instantReset) {
      flipper.classList.add("no-transition");
    }
    setFlipped(false);
    if (instantReset) {
      void flipper.offsetWidth;
      flipper.classList.remove("no-transition");
    }

    frontEnglish.textContent = card.english;
    cardLevelPillFront.textContent = meta.text;
    cardLevelPillFront.className = `level-pill ${meta.className}`;

    backEnglish.textContent = card.english;
    backChinese.textContent = card.chinese;
    cardLevelPillBack.textContent = meta.text;
    cardLevelPillBack.className = `level-pill ${meta.className}`;
    reviewCountBadge.textContent = `Reviewed ${card.review_count || 0} times`;

    cardCounter.textContent = `Card ${state.currentIndex + 1} / ${state.cards.length}`;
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
    renderCurrentCard({ instantReset: true });
  }

  function prevCard() {
    if (state.cards.length === 0) return;
    state.currentIndex = (state.currentIndex - 1 + state.cards.length) % state.cards.length;
    renderCurrentCard({ instantReset: true });
  }

  function shuffleCards() {
    state.sortMode = "shuffle";
    for (let i = state.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.cards[i], state.cards[j]] = [state.cards[j], state.cards[i]];
    }
    state.currentIndex = 0;
    updateSortButtons();
    renderCurrentCard({ instantReset: true });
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

    const cardMap = new Map(list.map((c) => [String(c.id), c]));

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
          <div class="table-actions">
            <button class="btn-edit" title="Edit word" data-id="${c.id}">✏️</button>
            <button class="btn-del" title="Delete word" data-id="${c.id}">🗑️</button>
          </div>
        </td>
      `;
      vocabTableBody.appendChild(tr);
    });

    vocabTableBody.querySelectorAll(".btn-edit").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = cardMap.get(String(btn.dataset.id));
        if (card) openEditWordModal(card);
      });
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

  // --- Tinder-Style Swipe Gesture Engine (Pointer Events) ---
  const swipe = {
    active: false,
    locked: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
    moved: false
  };

  function resetSwipeVisual(animate = false) {
    if (animate) {
      cardSwipeWrap.classList.add("animating");
    } else {
      cardSwipeWrap.classList.remove("animating");
    }
    cardSwipeWrap.style.transform = "";
    cardSwipeWrap.style.opacity = "";
    swipeOverlay.className = "swipe-overlay";
    swipeOverlay.style.opacity = "0";
    swipeStamp.textContent = "";
  }

  function getSwipeDecision(dx, dy) {
    const xThreshold = Math.min(95, window.innerWidth * 0.24);
    const yThreshold = 75;

    if (dy < -20 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      const ratio = Math.min(1, Math.abs(dy) / yThreshold);
      return {
        dir: "up",
        level: 2,
        cls: "swipe-up",
        label: "🟡 已熟悉 Familiar",
        ratio,
        triggered: Math.abs(dy) >= yThreshold
      };
    }

    if (dx < -18) {
      const ratio = Math.min(1, Math.abs(dx) / xThreshold);
      return {
        dir: "left",
        level: 1,
        cls: "swipe-left",
        label: "🔴 不熟悉 Unfamiliar",
        ratio,
        triggered: Math.abs(dx) >= xThreshold
      };
    }

    if (dx > 18) {
      const ratio = Math.min(1, dx / xThreshold);
      return {
        dir: "right",
        level: 3,
        cls: "swipe-right",
        label: "🟢 已掌握 Mastered",
        ratio,
        triggered: dx >= xThreshold
      };
    }

    return null;
  }

  cardSwipeWrap.addEventListener("pointerdown", (e) => {
    if (swipe.locked || state.cards.length === 0) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest("button, a, input, select, textarea")) return;

    swipe.active = true;
    swipe.pointerId = e.pointerId;
    swipe.startX = e.clientX;
    swipe.startY = e.clientY;
    swipe.dx = 0;
    swipe.dy = 0;
    swipe.moved = false;

    cardSwipeWrap.classList.remove("animating");
    try {
      cardSwipeWrap.setPointerCapture(e.pointerId);
    } catch (_) {
      // Ignore if capture is unsupported
    }
  });

  cardSwipeWrap.addEventListener("pointermove", (e) => {
    if (!swipe.active || e.pointerId !== swipe.pointerId) return;

    swipe.dx = e.clientX - swipe.startX;
    swipe.dy = e.clientY - swipe.startY;

    if (!swipe.moved && Math.hypot(swipe.dx, swipe.dy) > 8) {
      swipe.moved = true;
    }
    if (!swipe.moved) return;

    const rotation = swipe.dx * 0.05;
    cardSwipeWrap.style.transform = `translate3d(${swipe.dx}px, ${swipe.dy}px, 0) rotate(${rotation}deg)`;

    const decision = getSwipeDecision(swipe.dx, swipe.dy);
    if (decision) {
      swipeOverlay.className = `swipe-overlay ${decision.cls}`;
      swipeOverlay.style.opacity = String(Math.max(0.15, decision.ratio));
      swipeStamp.textContent = decision.label;
    } else {
      swipeOverlay.className = "swipe-overlay";
      swipeOverlay.style.opacity = "0";
      swipeStamp.textContent = "";
    }
  });

  function finishSwipe(e) {
    if (!swipe.active || e.pointerId !== swipe.pointerId) return;
    swipe.active = false;
    try {
      cardSwipeWrap.releasePointerCapture(e.pointerId);
    } catch (_) {
      // Ignore
    }

    if (!swipe.moved) {
      resetSwipeVisual(false);
      toggleFlip();
      return;
    }

    const decision = getSwipeDecision(swipe.dx, swipe.dy);
    if (decision && decision.triggered) {
      swipe.locked = true;
      cardSwipeWrap.classList.add("animating");

      let flyX = swipe.dx;
      let flyY = swipe.dy;
      let flyRot = swipe.dx * 0.08;
      if (decision.dir === "left") {
        flyX = -window.innerWidth * 0.85;
        flyRot = -18;
      } else if (decision.dir === "right") {
        flyX = window.innerWidth * 0.85;
        flyRot = 18;
      } else {
        flyY = -window.innerHeight * 0.65;
        flyRot = 0;
      }

      cardSwipeWrap.style.transform = `translate3d(${flyX}px, ${flyY}px, 0) rotate(${flyRot}deg)`;
      cardSwipeWrap.style.opacity = "0";

      setTimeout(() => {
        resetSwipeVisual(false);
        swipe.locked = false;
        rateCard(decision.level);
      }, 190);
    } else {
      resetSwipeVisual(true);
    }
  }

  cardSwipeWrap.addEventListener("pointerup", finishSwipe);
  cardSwipeWrap.addEventListener("pointercancel", () => {
    if (!swipe.active) return;
    swipe.active = false;
    resetSwipeVisual(true);
  });

  // --- Auth Event Listeners ---
  tabSignIn.addEventListener("click", () => setAuthMode("signin"));
  tabSignUp.addEventListener("click", () => setAuthMode("signup"));

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!supabaseClient) return;

    const rawUsername = authUsername.value.trim();
    const password = authPassword.value;
    btnAuthSubmit.disabled = true;
    authFeedback.classList.add("hidden");

    try {
      const internalEmail = usernameToInternalEmail(rawUsername);

      if (state.authMode === "signin") {
        const { error } = await supabaseClient.auth.signInWithPassword({
          email: internalEmail,
          password
        });
        if (error) throw error;
      } else {
        const { data, error } = await supabaseClient.auth.signUp({
          email: internalEmail,
          password,
          options: {
            data: { username: rawUsername }
          }
        });
        if (error) throw error;
        if (data.user && !data.session) {
          showAuthFeedback(
            "註冊成功但無法直接登入：請到 Supabase 後台 Authentication → Providers → Email 關閉「Confirm email」，並刪除未驗證帳號後再重新註冊。"
          );
          setAuthMode("signin");
        }
      }
    } catch (err) {
      showAuthFeedback(formatAuthError(err));
    } finally {
      btnAuthSubmit.disabled = false;
    }
  });

  btnSignOut.addEventListener("click", async () => {
    clearLastUser();
    if (supabaseClient) {
      try {
        await supabaseClient.auth.signOut();
      } catch (_) {
        // Allow sign-out locally even when offline
      }
    }
    state.user = null;
    state.allCards = [];
    state.cards = [];
    showAuthScreen();
  });

  // --- Main App Event Listeners ---
  btnShowAnswer.addEventListener("click", () => setFlipped(true));
  btnNextCard.addEventListener("click", () => nextCard());
  btnPrevCard.addEventListener("click", () => prevCard());

  btnSmartSort.addEventListener("click", () => {
    state.sortMode = "smart";
    applyFilter(false);
  });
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
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (
      mainApp.classList.contains("hidden") ||
      tag === "INPUT" ||
      tag === "SELECT" ||
      tag === "TEXTAREA" ||
      !uploadModal.classList.contains("hidden") ||
      !wordListModal.classList.contains("hidden") ||
      !wordFormModal.classList.contains("hidden")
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

  // Add / Edit Word Modal Listeners
  btnOpenAddWord.addEventListener("click", openAddWordModal);
  btnAddFromList.addEventListener("click", openAddWordModal);
  btnCloseWordForm.addEventListener("click", closeWordFormModal);
  btnCancelWordForm.addEventListener("click", closeWordFormModal);
  wordForm.addEventListener("submit", handleSaveWordForm);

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
      const { inserted, updated, offlineQueued } = await upsertVocabPairs(pairs);

      const msg = offlineQueued
        ? `Saved offline! Inserted: ${inserted}, Updated: ${updated}. Will sync automatically when back online.`
        : `Successfully synced! Inserted: ${inserted}, Updated: ${updated}`;
      showUploadFeedback(msg, true);
      setTimeout(() => {
        uploadModal.classList.add("hidden");
        btnSubmitUpload.textContent = "Start Import";
      }, 1400);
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

  // Online / Offline & Visibility Listeners
  window.addEventListener("online", () => {
    updateSyncBadge();
    if (state.user) {
      flushOfflineQueue().then(() => {
        fetchAllCards({ preservePosition: true, skipFlush: true });
      });
    }
  });

  window.addEventListener("offline", () => {
    updateSyncBadge();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.user && navigator.onLine) {
      flushOfflineQueue().then(() => {
        fetchAllCards({ preservePosition: true, skipFlush: true });
      });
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

    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (!error && data.session && data.session.user) {
        showMainApp(data.session.user);
      } else if (!navigator.onLine) {
        const lastUser = loadLastUser();
        if (lastUser && lastUser.id) {
          showMainApp(lastUser);
        } else {
          showAuthScreen();
        }
      } else {
        showAuthScreen();
      }
    } catch (_) {
      const lastUser = loadLastUser();
      if (!navigator.onLine && lastUser && lastUser.id) {
        showMainApp(lastUser);
      } else {
        showAuthScreen();
      }
    }

    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (session && session.user) {
        if (!state.user || state.user.id !== session.user.id) {
          showMainApp(session.user);
        }
      } else if (event === "SIGNED_OUT") {
        clearLastUser();
        state.user = null;
        showAuthScreen();
      }
    });
  }

  init();
});
