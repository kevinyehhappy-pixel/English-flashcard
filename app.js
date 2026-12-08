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
  const THEME_KEY = "ankivocab_theme";
  const LAST_USER_KEY = "ankivocab_last_user";
  const cardsCacheKey = (uid) => `ankivocab_cards_${uid}`;
  const foldersCacheKey = (uid) => `ankivocab_folders_${uid}`;
  const cardFoldersCacheKey = (uid) => `ankivocab_card_folders_${uid}`;
  const examScopeKey = (uid) => `ankivocab_exam_scope_${uid}`;
  const queueKey = (uid) => `ankivocab_queue_${uid}`;

  // --- Application State ---
  const state = {
    user: null,
    authMode: "signin", // "signin" | "signup"
    allCards: [],
    folders: [],
    cardFolders: [],
    cards: [],
    currentIndex: 0,
    currentFilter: "all",
    sortMode: "smart", // "smart" | "shuffle"
    activeBrowseFolder: "all", // "all" | "uncategorized" | number
    collapsedFolders: new Set(),
    selectedWordIds: new Set(),
    examScope: { mode: "all", folderIds: [], includeUncategorized: true },
    isFlipped: false,
    stats: { total: 0, level1: 0, level2: 0, level3: 0, mastered_percentage: 0 },
    selectedFile: null,
    importTab: "image", // "image" | "csv"
    selectedImages: [],
    scanResults: [],
    isScanningImages: false,
    realtimeChannel: null,
    syncTimer: null,
    syncState: "synced", // "synced" | "syncing" | "error"
    isFlushingQueue: false,
    tempIdSeq: 1
  };

  function nextTempId() {
    return -(Date.now() * 1000 + (state.tempIdSeq++ % 1000));
  }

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
  const metaThemeColor = document.getElementById("metaThemeColor");
  const btnThemeToggleAuth = document.getElementById("btnThemeToggleAuth");
  const btnThemeToggle = document.getElementById("btnThemeToggle");
  const btnMoreMenu = document.getElementById("btnMoreMenu");
  const moreMenuDropdown = document.getElementById("moreMenuDropdown");

  // --- Exam Scope & Main App DOM Elements ---
  const examScopeBar = document.getElementById("examScopeBar");
  const examScopeLabel = document.getElementById("examScopeLabel");
  const btnResetExamScope = document.getElementById("btnResetExamScope");
  const btnOpenFolderPicker = document.getElementById("btnOpenFolderPicker");

  const cardSwipeWrap = document.getElementById("cardSwipeWrap");
  const swipeOverlay = document.getElementById("swipeOverlay");
  const swipeStamp = document.getElementById("swipeStamp");
  const flipContainer = document.getElementById("flipContainer");
  const flipper = document.getElementById("flipper");
  const cardStage = document.getElementById("cardStage");
  const emptyState = document.getElementById("emptyState");
  const emptyTitle = document.getElementById("emptyTitle");
  const emptyDesc = document.getElementById("emptyDesc");
  const btnEmptyResetScope = document.getElementById("btnEmptyResetScope");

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

  const masterySummaryText = document.getElementById("masterySummaryText");
  const statPct = document.getElementById("statPct");
  const masteryProgressBar = document.getElementById("masteryProgressBar");

  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabCountAll = document.getElementById("tabCountAll");
  const tabCount1 = document.getElementById("tabCount1");
  const tabCount2 = document.getElementById("tabCount2");
  const tabCount3 = document.getElementById("tabCount3");

  // Import Modal (Image AI Scan + CSV)
  const uploadModal = document.getElementById("uploadModal");
  const btnOpenUpload = document.getElementById("btnOpenUpload");
  const btnCloseUpload = document.getElementById("btnCloseUpload");
  const btnCancelUpload = document.getElementById("btnCancelUpload");
  const tabImportImage = document.getElementById("tabImportImage");
  const tabImportCsv = document.getElementById("tabImportCsv");
  const panelImportImage = document.getElementById("panelImportImage");
  const panelImportCsv = document.getElementById("panelImportCsv");
  const imageSelectStep = document.getElementById("imageSelectStep");
  const imageReviewStep = document.getElementById("imageReviewStep");
  const cameraInput = document.getElementById("cameraInput");
  const imageFileInput = document.getElementById("imageFileInput");
  const btnTakePhoto = document.getElementById("btnTakePhoto");
  const btnPickImages = document.getElementById("btnPickImages");
  const imageDropzone = document.getElementById("imageDropzone");
  const imagePreviewGrid = document.getElementById("imagePreviewGrid");
  const cbAutoTranslate = document.getElementById("cbAutoTranslate");
  const imageScanProgress = document.getElementById("imageScanProgress");
  const imageScanProgressText = document.getElementById("imageScanProgressText");
  const imageScanProgressBar = document.getElementById("imageScanProgressBar");
  const imageScanFeedback = document.getElementById("imageScanFeedback");
  const btnClearImages = document.getElementById("btnClearImages");
  const btnCancelImageSelect = document.getElementById("btnCancelImageSelect");
  const btnStartImageScan = document.getElementById("btnStartImageScan");
  const scanResultSummary = document.getElementById("scanResultSummary");
  const btnToggleSelectAllScan = document.getElementById("btnToggleSelectAllScan");
  const btnRescanImages = document.getElementById("btnRescanImages");
  const scanResultList = document.getElementById("scanResultList");
  const btnQuickNewFolderInScan = document.getElementById("btnQuickNewFolderInScan");
  const scanTargetFolders = document.getElementById("scanTargetFolders");
  const scanImportFeedback = document.getElementById("scanImportFeedback");
  const btnCancelScanImport = document.getElementById("btnCancelScanImport");
  const btnConfirmScanImport = document.getElementById("btnConfirmScanImport");
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const btnQuickNewFolderInUpload = document.getElementById("btnQuickNewFolderInUpload");
  const uploadTargetFolders = document.getElementById("uploadTargetFolders");
  const btnSubmitUpload = document.getElementById("btnSubmitUpload");
  const uploadFeedback = document.getElementById("uploadFeedback");
  const btnLoadSample = document.getElementById("btnLoadSample");

  // Word List & Folder Manager Modal
  const wordListModal = document.getElementById("wordListModal");
  const btnToggleList = document.getElementById("btnToggleList");
  const btnCloseList = document.getElementById("btnCloseList");
  const btnToggleFolderDrawer = document.getElementById("btnToggleFolderDrawer");
  const drawerToggleLabel = document.getElementById("drawerToggleLabel");
  const folderSidebar = document.getElementById("folderSidebar");
  const btnNewRootFolder = document.getElementById("btnNewRootFolder");
  const folderExamSummary = document.getElementById("folderExamSummary");
  const btnExamSelectAll = document.getElementById("btnExamSelectAll");
  const btnExamClearAll = document.getElementById("btnExamClearAll");
  const folderRowAll = document.getElementById("folderRowAll");
  const btnBrowseAll = document.getElementById("btnBrowseAll");
  const folderCountAll = document.getElementById("folderCountAll");
  const folderRowUncategorized = document.getElementById("folderRowUncategorized");
  const cbExamUncategorized = document.getElementById("cbExamUncategorized");
  const btnBrowseUncategorized = document.getElementById("btnBrowseUncategorized");
  const folderCountUncategorized = document.getElementById("folderCountUncategorized");
  const folderTreeList = document.getElementById("folderTreeList");
  const activeFolderTitle = document.getElementById("activeFolderTitle");

  const vocabTableBody = document.getElementById("vocabTableBody");
  const searchInput = document.getElementById("searchInput");
  const tableTotalCount = document.getElementById("tableTotalCount");
  const btnAddFromList = document.getElementById("btnAddFromList");
  const selectAllWordsCb = document.getElementById("selectAllWordsCb");
  const batchActionBar = document.getElementById("batchActionBar");
  const batchSelectedCount = document.getElementById("batchSelectedCount");
  const batchTargetFolder = document.getElementById("batchTargetFolder");
  const btnBatchAddFolder = document.getElementById("btnBatchAddFolder");
  const btnBatchRemoveFolder = document.getElementById("btnBatchRemoveFolder");
  const btnBatchClearSelect = document.getElementById("btnBatchClearSelect");

  // Add / Edit Word Modal
  const wordFormModal = document.getElementById("wordFormModal");
  const wordFormTitle = document.getElementById("wordFormTitle");
  const wordForm = document.getElementById("wordForm");
  const editCardId = document.getElementById("editCardId");
  const inputWordEnglish = document.getElementById("inputWordEnglish");
  const inputWordChinese = document.getElementById("inputWordChinese");
  const inputWordLevel = document.getElementById("inputWordLevel");
  const wordFormFolders = document.getElementById("wordFormFolders");
  const btnQuickNewFolderInForm = document.getElementById("btnQuickNewFolderInForm");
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

  function loadCachedFolders(uid) {
    return safeJsonParse(localStorage.getItem(foldersCacheKey(uid)), []);
  }

  function saveCachedFolders(uid, folders) {
    if (!uid) return;
    try {
      localStorage.setItem(foldersCacheKey(uid), JSON.stringify(folders));
    } catch (err) {
      console.warn("Could not save folders cache:", err);
    }
  }

  function loadCachedCardFolders(uid) {
    return safeJsonParse(localStorage.getItem(cardFoldersCacheKey(uid)), []);
  }

  function saveCachedCardFolders(uid, links) {
    if (!uid) return;
    try {
      localStorage.setItem(cardFoldersCacheKey(uid), JSON.stringify(links));
    } catch (err) {
      console.warn("Could not save card_folders cache:", err);
    }
  }

  function loadExamScope(uid) {
    const parsed = safeJsonParse(localStorage.getItem(examScopeKey(uid)), null);
    if (!parsed || typeof parsed !== "object") {
      return { mode: "all", folderIds: [], includeUncategorized: true };
    }
    return {
      mode: parsed.mode === "custom" ? "custom" : "all",
      folderIds: Array.isArray(parsed.folderIds) ? parsed.folderIds.map(Number) : [],
      includeUncategorized: parsed.includeUncategorized !== false
    };
  }

  function saveExamScope() {
    if (!state.user) return;
    try {
      localStorage.setItem(examScopeKey(state.user.id), JSON.stringify(state.examScope));
    } catch (err) {
      console.warn("Could not save exam scope:", err);
    }
  }

  function pruneExamScope() {
    const validIds = new Set(state.folders.map((f) => Number(f.id)));
    state.examScope.folderIds = state.examScope.folderIds.filter((id) => validIds.has(Number(id)));
    saveExamScope();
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
      syncStatusBadge.textContent = pending > 0 ? `● 離線中 (${pending} 筆待同步)` : "● 離線中";
      return;
    }

    if (state.syncState === "syncing" || state.isFlushingQueue) {
      syncStatusBadge.classList.add("syncing");
      syncStatusBadge.textContent = pending > 0 ? `● 同步中 (${pending})...` : "● 同步中...";
    } else if (state.syncState === "error") {
      syncStatusBadge.classList.add("error");
      syncStatusBadge.textContent = pending > 0 ? `● 重試 (${pending})` : "● 同步異常";
    } else if (pending > 0) {
      syncStatusBadge.classList.add("syncing");
      syncStatusBadge.textContent = `● 待同步 (${pending})`;
    } else {
      syncStatusBadge.textContent = "● 已同步";
    }
  }

  // --- Theme & Modal Helpers ---
  const SUN_SVG = `<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>`;
  const MOON_SVG = `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>`;
  const EDIT_SVG = `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`;
  const TRASH_SVG = `<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;

  function applyTheme(theme, persist = false) {
    const resolved = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = resolved;
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", resolved === "light" ? "#ffeee2" : "#22223b");
    }
    const nextTitle = resolved === "light" ? "切換為深色模式" : "切換為淺色模式";
    const iconHtml = resolved === "light" ? MOON_SVG : SUN_SVG;
    [btnThemeToggle, btnThemeToggleAuth].forEach((btn) => {
      if (!btn) return;
      btn.title = nextTitle;
      btn.setAttribute("aria-label", nextTitle);
      const svg = btn.querySelector("svg");
      if (svg) svg.innerHTML = iconHtml;
    });
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, resolved);
      } catch (_) {}
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (_) {}
    const prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved === "light" || saved === "dark" ? saved : prefersDark ? "dark" : "light");

    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", (e) => {
        let userSaved = null;
        try {
          userSaved = localStorage.getItem(THEME_KEY);
        } catch (_) {}
        if (!userSaved) {
          applyTheme(e.matches ? "dark" : "light");
        }
      });
    }
  }

  function syncModalBodyLock() {
    const anyOpen =
      !wordListModal.classList.contains("hidden") ||
      !uploadModal.classList.contains("hidden") ||
      !wordFormModal.classList.contains("hidden");
    document.body.classList.toggle("modal-open", anyOpen);
  }

  function closeMoreMenu() {
    moreMenuDropdown.classList.add("hidden");
    btnMoreMenu.setAttribute("aria-expanded", "false");
  }

  function setFolderDrawerOpen(isOpen) {
    folderSidebar.classList.toggle("open", isOpen);
    btnToggleFolderDrawer.setAttribute("aria-expanded", String(isOpen));
  }

  function enqueueOp(op) {
    if (!state.user) return;
    const queue = loadQueue(state.user.id);
    queue.push(op);
    saveQueue(state.user.id, queue);
    updateSyncBadge();
  }

  // --- Folder Tree & Lookup Helpers ---
  function getFolderById(folderId) {
    const id = Number(folderId);
    return state.folders.find((f) => Number(f.id) === id) || null;
  }

  function getFolderChildren(parentId) {
    const pid = parentId === null || parentId === undefined ? null : Number(parentId);
    return state.folders
      .filter((f) => (f.parent_id === null || f.parent_id === undefined ? null : Number(f.parent_id)) === pid)
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant-TW"));
  }

  function getDescendantFolderIds(folderId) {
    const result = [];
    const visited = new Set([Number(folderId)]);
    const stack = [Number(folderId)];

    while (stack.length > 0) {
      const current = stack.pop();
      const children = getFolderChildren(current);
      for (const child of children) {
        const cid = Number(child.id);
        if (!visited.has(cid)) {
          visited.add(cid);
          result.push(cid);
          stack.push(cid);
        }
      }
    }
    return result;
  }

  function getFolderPathSegments(folderId) {
    const segments = [];
    const visited = new Set();
    let curr = getFolderById(folderId);
    while (curr && !visited.has(Number(curr.id))) {
      visited.add(Number(curr.id));
      segments.unshift(curr.name);
      curr = curr.parent_id ? getFolderById(curr.parent_id) : null;
    }
    return segments;
  }

  function getFolderFullPath(folderId) {
    return getFolderPathSegments(folderId).join(" / ");
  }

  function findFolderByPathSegments(segments, folderList = state.folders) {
    let parentId = null;
    let found = null;
    for (const seg of segments) {
      const lower = seg.trim().toLowerCase();
      found = folderList.find((f) => {
        const fPid = f.parent_id === null || f.parent_id === undefined ? null : Number(f.parent_id);
        return fPid === parentId && f.name.trim().toLowerCase() === lower;
      });
      if (!found) return null;
      parentId = Number(found.id);
    }
    return found;
  }

  function getFlattenedFolderTree() {
    const out = [];
    const visited = new Set();

    function dfs(parentId, depth, prefixParts) {
      const children = getFolderChildren(parentId);
      for (const folder of children) {
        const fid = Number(folder.id);
        if (visited.has(fid)) continue;
        visited.add(fid);
        const parts = [...prefixParts, folder.name];
        out.push({ folder, depth, path: parts.join(" / ") });
        dfs(fid, depth + 1, parts);
      }
    }

    dfs(null, 0, []);
    return out;
  }

  function getCardFolderIdSet(cardId) {
    const cid = Number(cardId);
    const set = new Set();
    for (const link of state.cardFolders) {
      if (Number(link.card_id) === cid) {
        set.add(Number(link.folder_id));
      }
    }
    return set;
  }

  function getFolderCardCount(folderId) {
    const targetIds = new Set([Number(folderId), ...getDescendantFolderIds(folderId)]);
    const cardIds = new Set();
    for (const link of state.cardFolders) {
      if (targetIds.has(Number(link.folder_id))) {
        cardIds.add(Number(link.card_id));
      }
    }
    const validCardIds = new Set(state.allCards.map((c) => Number(c.id)));
    let count = 0;
    for (const id of cardIds) {
      if (validCardIds.has(id)) count++;
    }
    return count;
  }

  function getUncategorizedCardCount() {
    const categorizedCardIds = new Set(state.cardFolders.map((l) => Number(l.card_id)));
    let count = 0;
    for (const c of state.allCards) {
      if (!categorizedCardIds.has(Number(c.id))) count++;
    }
    return count;
  }

  // --- Exam Scope Calculation & Controls ---
  function getExamScopedCards() {
    if (state.examScope.mode === "all") {
      return state.allCards;
    }

    const selectedFolders = new Set(state.examScope.folderIds.map(Number));
    const includeUncat = Boolean(state.examScope.includeUncategorized);

    return state.allCards.filter((card) => {
      const fSet = getCardFolderIdSet(card.id);
      if (fSet.size === 0) {
        return includeUncat;
      }
      for (const fid of fSet) {
        if (selectedFolders.has(fid)) return true;
      }
      return false;
    });
  }

  function getFolderTriState(folderId) {
    if (state.examScope.mode === "all") {
      return { checked: true, indeterminate: false };
    }
    const selectedSet = new Set(state.examScope.folderIds.map(Number));
    const branchIds = [Number(folderId), ...getDescendantFolderIds(folderId)];
    let selectedCount = 0;
    for (const id of branchIds) {
      if (selectedSet.has(id)) selectedCount++;
    }
    if (selectedCount === 0) return { checked: false, indeterminate: false };
    if (selectedCount === branchIds.length) return { checked: true, indeterminate: false };
    return { checked: false, indeterminate: true };
  }

  function materializeCustomScopeFromAll() {
    if (state.examScope.mode === "all") {
      state.examScope = {
        mode: "custom",
        folderIds: state.folders.map((f) => Number(f.id)),
        includeUncategorized: true
      };
    }
  }

  function normalizeScopeToAllIfFull() {
    if (
      state.examScope.includeUncategorized &&
      state.folders.every((f) => state.examScope.folderIds.includes(Number(f.id)))
    ) {
      state.examScope = { mode: "all", folderIds: [], includeUncategorized: true };
    }
  }

  function toggleExamFolder(folderId) {
    materializeCustomScopeFromAll();
    const branchIds = [Number(folderId), ...getDescendantFolderIds(folderId)];
    const selectedSet = new Set(state.examScope.folderIds.map(Number));
    const allSelected = branchIds.every((id) => selectedSet.has(id));

    if (allSelected) {
      for (const id of branchIds) selectedSet.delete(id);
    } else {
      for (const id of branchIds) selectedSet.add(id);
    }

    state.examScope.folderIds = Array.from(selectedSet);
    normalizeScopeToAllIfFull();
    saveExamScope();
    renderFolderTree();
    applyFilter(false);
  }

  function toggleExamUncategorized() {
    materializeCustomScopeFromAll();
    state.examScope.includeUncategorized = !state.examScope.includeUncategorized;
    normalizeScopeToAllIfFull();
    saveExamScope();
    renderFolderTree();
    applyFilter(false);
  }

  function selectAllExamScope() {
    state.examScope = { mode: "all", folderIds: [], includeUncategorized: true };
    saveExamScope();
    renderFolderTree();
    applyFilter(false);
  }

  function clearAllExamScope() {
    state.examScope = { mode: "custom", folderIds: [], includeUncategorized: false };
    saveExamScope();
    renderFolderTree();
    applyFilter(false);
  }

  function renderExamScopeBar() {
    if (state.examScope.mode === "all") {
      examScopeLabel.textContent = "全部單字";
      btnResetExamScope.classList.add("hidden");
      btnEmptyResetScope.classList.add("hidden");
      folderExamSummary.textContent = "目前範圍：全部單字";
      return;
    }

    btnResetExamScope.classList.remove("hidden");
    const labels = [];
    const visited = new Set();

    function collectLabels(parentId) {
      const children = getFolderChildren(parentId);
      for (const folder of children) {
        const fid = Number(folder.id);
        if (visited.has(fid)) continue;
        visited.add(fid);
        const tri = getFolderTriState(fid);
        if (tri.checked) {
          labels.push(parentId === null ? folder.name : getFolderFullPath(fid));
        } else if (tri.indeterminate) {
          collectLabels(fid);
        }
      }
    }

    collectLabels(null);
    if (state.examScope.includeUncategorized) {
      labels.push("未分類");
    }

    if (labels.length === 0) {
      examScopeLabel.textContent = "尚未勾選任何資料夾";
      folderExamSummary.textContent = "已選 0 個範圍";
    } else if (labels.length <= 3) {
      examScopeLabel.textContent = labels.join("、");
      folderExamSummary.textContent = `已選 ${labels.length} 項`;
    } else {
      examScopeLabel.textContent = `${labels.slice(0, 3).join("、")} 等 ${labels.length} 項`;
      folderExamSummary.textContent = `已選 ${labels.length} 項`;
    }
  }

  // --- Offline Write Queue Flush ---
  async function resolveRemoteFolderId(op, uid) {
    if (op.folderId && Number(op.folderId) > 0) {
      const exists = state.folders.some((f) => Number(f.id) === Number(op.folderId));
      if (exists) return Number(op.folderId);
    }
    if (Array.isArray(op.folderPathSegments) && op.folderPathSegments.length > 0) {
      let localMatch = findFolderByPathSegments(op.folderPathSegments);
      if (localMatch && Number(localMatch.id) > 0) return Number(localMatch.id);

      const { data: remoteFolders, error } = await supabaseClient
        .from("folders")
        .select("*")
        .eq("user_id", uid);
      if (error) throw error;
      if (remoteFolders) {
        const remoteMatch = findFolderByPathSegments(op.folderPathSegments, remoteFolders);
        if (remoteMatch) return Number(remoteMatch.id);
      }
    }
    return null;
  }

  async function resolveRemoteCardId(op, uid) {
    if (op.cardId && Number(op.cardId) > 0) return Number(op.cardId);
    if (op.english) {
      const localMatch = state.allCards.find(
        (c) => Number(c.id) > 0 && c.english.toLowerCase() === op.english.toLowerCase()
      );
      if (localMatch) return Number(localMatch.id);

      const { data, error } = await supabaseClient
        .from("cards")
        .select("id")
        .eq("user_id", uid)
        .eq("english", op.english)
        .maybeSingle();
      if (error) throw error;
      if (data && data.id) return Number(data.id);
    }
    return null;
  }

  async function ensureRemoteFolderPath(segments, uid) {
    const { data: remoteFolders, error: fetchErr } = await supabaseClient
      .from("folders")
      .select("*")
      .eq("user_id", uid);
    if (fetchErr) throw fetchErr;

    const workingList = remoteFolders ? [...remoteFolders] : [];
    let parentId = null;
    let lastFolder = null;

    for (const seg of segments) {
      const trimmed = seg.trim();
      if (!trimmed) continue;
      const existing = workingList.find((f) => {
        const fPid = f.parent_id === null || f.parent_id === undefined ? null : Number(f.parent_id);
        return fPid === parentId && f.name.trim().toLowerCase() === trimmed.toLowerCase();
      });
      if (existing) {
        lastFolder = existing;
        parentId = Number(existing.id);
      } else {
        const { data: created, error: insErr } = await supabaseClient
          .from("folders")
          .insert({ user_id: uid, name: trimmed, parent_id: parentId })
          .select()
          .single();
        if (insErr) throw insErr;
        workingList.push(created);
        lastFolder = created;
        parentId = Number(created.id);
      }
    }
    return lastFolder;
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
        } else if (op.type === "create_folder") {
          if (Array.isArray(op.pathSegments) && op.pathSegments.length > 0) {
            await ensureRemoteFolderPath(op.pathSegments, uid);
          }
        } else if (op.type === "rename_folder") {
          const remoteFid = await resolveRemoteFolderId(
            { folderId: op.folderId, folderPathSegments: op.oldPathSegments },
            uid
          );
          if (remoteFid) {
            const res = await supabaseClient
              .from("folders")
              .update({ name: op.newName })
              .eq("id", remoteFid);
            error = res.error;
          }
        } else if (op.type === "delete_folder") {
          const remoteFid = await resolveRemoteFolderId(
            { folderId: op.folderId, folderPathSegments: op.pathSegments },
            uid
          );
          if (remoteFid) {
            const res = await supabaseClient.from("folders").delete().eq("id", remoteFid);
            error = res.error;
          }
        } else if (op.type === "add_card_folder") {
          const remoteCid = await resolveRemoteCardId(op, uid);
          const remoteFid = await resolveRemoteFolderId(op, uid);
          if (remoteCid && remoteFid) {
            const res = await supabaseClient
              .from("card_folders")
              .upsert(
                { user_id: uid, card_id: remoteCid, folder_id: remoteFid },
                { onConflict: "card_id,folder_id" }
              );
            error = res.error;
          }
        } else if (op.type === "remove_card_folder") {
          const remoteCid = await resolveRemoteCardId(op, uid);
          const remoteFid = await resolveRemoteFolderId(op, uid);
          if (remoteCid && remoteFid) {
            const res = await supabaseClient
              .from("card_folders")
              .delete()
              .eq("card_id", remoteCid)
              .eq("folder_id", remoteFid);
            error = res.error;
          }
        }

        if (error) {
          if (isNetworkError(error)) {
            throw error;
          }
          console.warn("Skipped failed queued op:", op, error);
        }
        processed++;
      }

      saveQueue(uid, []);
      state.isFlushingQueue = false;
      updateSyncBadge("synced");
      await fetchAllData({ preservePosition: true, skipFlush: true });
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

    state.allCards = loadCachedCards(user.id);
    state.folders = loadCachedFolders(user.id);
    state.cardFolders = loadCachedCardFolders(user.id);
    state.examScope = loadExamScope(user.id);
    pruneExamScope();

    if (state.allCards.length > 0 || state.folders.length > 0) {
      applyFilter(false);
    } else {
      renderExamScopeBar();
    }

    updateSyncBadge();
    if (navigator.onLine) {
      flushOfflineQueue().then(() => {
        fetchAllData({ preservePosition: state.allCards.length > 0, skipFlush: true });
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

    const uid = state.user.id;
    const onRemoteChange = () => {
      if (getPendingCount() > 0 || state.isFlushingQueue) return;
      clearTimeout(state.syncTimer);
      state.syncTimer = setTimeout(() => {
        fetchAllData({ preservePosition: true, skipFlush: true });
      }, 300);
    };

    state.realtimeChannel = supabaseClient
      .channel(`anki-sync-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "cards", filter: `user_id=eq.${uid}` }, onRemoteChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "folders", filter: `user_id=eq.${uid}` }, onRemoteChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "card_folders", filter: `user_id=eq.${uid}` }, onRemoteChange)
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

    const scopedCards = getExamScopedCards();

    let filtered =
      state.currentFilter === "all"
        ? [...scopedCards]
        : scopedCards.filter((c) => Number(c.level) === Number(state.currentFilter));

    if (state.sortMode === "smart") {
      filtered = smartSortCards(filtered);
    } else if (preservePosition && state.cards.length > 0) {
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
    renderExamScopeBar();
    state.stats = computeStats(scopedCards);
    renderStats();
    renderCurrentCard({ instantReset: preservePosition, scopedCount: scopedCards.length });

    if (!wordListModal.classList.contains("hidden")) {
      renderFolderTree();
      renderWordList(searchInput.value);
    }
  }

  async function fetchAllData({ preservePosition = false, skipFlush = false } = {}) {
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
      const [cardsRes, foldersRes, linksRes] = await Promise.all([
        supabaseClient.from("cards").select("*").order("id", { ascending: true }),
        supabaseClient.from("folders").select("*").order("id", { ascending: true }),
        supabaseClient.from("card_folders").select("card_id, folder_id")
      ]);

      if (cardsRes.error) throw cardsRes.error;

      state.allCards = cardsRes.data || [];
      saveCachedCards(state.user.id, state.allCards);

      if (!foldersRes.error) {
        state.folders = foldersRes.data || [];
        saveCachedFolders(state.user.id, state.folders);
      } else {
        console.warn("Folders table not ready or unavailable:", foldersRes.error.message);
      }

      if (!linksRes.error) {
        state.cardFolders = linksRes.data || [];
        saveCachedCardFolders(state.user.id, state.cardFolders);
      } else {
        console.warn("card_folders table not ready or unavailable:", linksRes.error.message);
      }

      pruneExamScope();
      applyFilter(preservePosition);
      updateSyncBadge("synced");
    } catch (err) {
      console.error("Failed to fetch data:", err);
      updateSyncBadge(isNetworkError(err) ? "synced" : "error");
    }
  }

  const fetchAllCards = fetchAllData;

  // --- Folder CRUD & Card-Folder Link Operations ---
  async function createFolder(name, parentId = null) {
    if (!state.user) return null;
    const trimmed = String(name || "").trim();
    if (!trimmed) return null;

    const pid = parentId === null || parentId === undefined ? null : Number(parentId);
    const siblings = getFolderChildren(pid);
    const existing = siblings.find((f) => f.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      return existing;
    }

    const parentSegments = pid !== null ? getFolderPathSegments(pid) : [];
    const pathSegments = [...parentSegments, trimmed];
    const tempId = nextTempId();
    const newFolder = {
      id: tempId,
      user_id: state.user.id,
      name: trimmed,
      parent_id: pid,
      created_at: new Date().toISOString()
    };

    state.folders.push(newFolder);
    saveCachedFolders(state.user.id, state.folders);

    // If user currently has custom exam scope and parent folder is checked, inherit checked state
    if (state.examScope.mode === "custom" && pid !== null && state.examScope.folderIds.includes(pid)) {
      state.examScope.folderIds.push(tempId);
      saveExamScope();
    }

    const op = { type: "create_folder", pathSegments };

    if (!navigator.onLine || !supabaseClient || (pid !== null && pid < 0) || getPendingCount() > 0) {
      enqueueOp(op);
      if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
      return newFolder;
    }

    updateSyncBadge("syncing");
    try {
      const { data, error } = await supabaseClient
        .from("folders")
        .insert({ user_id: state.user.id, name: trimmed, parent_id: pid })
        .select()
        .single();

      if (error) throw error;

      if (data) {
        const idx = state.folders.findIndex((f) => Number(f.id) === tempId);
        if (idx !== -1) state.folders[idx] = data;
        // Replace tempId in examScope if present
        const scopeIdx = state.examScope.folderIds.indexOf(tempId);
        if (scopeIdx !== -1) {
          state.examScope.folderIds[scopeIdx] = Number(data.id);
          saveExamScope();
        }
        saveCachedFolders(state.user.id, state.folders);
        updateSyncBadge("synced");
        return data;
      }
      updateSyncBadge("synced");
      return newFolder;
    } catch (err) {
      if (isNetworkError(err)) {
        enqueueOp(op);
        return newFolder;
      }
      // Rollback on DB error (e.g. missing folders table)
      state.folders = state.folders.filter((f) => Number(f.id) !== tempId);
      saveCachedFolders(state.user.id, state.folders);
      updateSyncBadge("error");
      throw err;
    }
  }

  async function renameFolder(folderId, newName) {
    if (!state.user) return;
    const fid = Number(folderId);
    const folder = getFolderById(fid);
    const trimmed = String(newName || "").trim();
    if (!folder || !trimmed || trimmed === folder.name) return;

    const pid = folder.parent_id === null || folder.parent_id === undefined ? null : Number(folder.parent_id);
    const dup = getFolderChildren(pid).find(
      (f) => Number(f.id) !== fid && f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      alert(`同層已有資料夾「${dup.name}」。`);
      return;
    }

    const oldPathSegments = getFolderPathSegments(fid);
    folder.name = trimmed;
    saveCachedFolders(state.user.id, state.folders);
    renderFolderTree();
    renderExamScopeBar();
    renderWordList(searchInput.value);

    const op = { type: "rename_folder", folderId: fid, oldPathSegments, newName: trimmed };

    if (!navigator.onLine || !supabaseClient || fid < 0 || getPendingCount() > 0) {
      enqueueOp(op);
      if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
      return;
    }

    updateSyncBadge("syncing");
    try {
      const { error } = await supabaseClient.from("folders").update({ name: trimmed }).eq("id", fid);
      if (error) throw error;
      updateSyncBadge("synced");
    } catch (err) {
      if (isNetworkError(err)) {
        enqueueOp(op);
      } else {
        updateSyncBadge("error");
        alert("重新命名失敗：" + err.message);
      }
    }
  }

  async function deleteFolder(folderId) {
    if (!state.user) return;
    const fid = Number(folderId);
    const folder = getFolderById(fid);
    if (!folder) return;

    const ok = confirm(
      `確定刪除資料夾「${folder.name}」及其所有子資料夾嗎？\n（單字本身不會被刪除，若不再屬於其他資料夾會回到「📂 未分類」）`
    );
    if (!ok) return;

    const pathSegments = getFolderPathSegments(fid);
    const removeIds = new Set([fid, ...getDescendantFolderIds(fid)]);

    state.folders = state.folders.filter((f) => !removeIds.has(Number(f.id)));
    state.cardFolders = state.cardFolders.filter((l) => !removeIds.has(Number(l.folder_id)));
    saveCachedFolders(state.user.id, state.folders);
    saveCachedCardFolders(state.user.id, state.cardFolders);

    if (typeof state.activeBrowseFolder === "number" && removeIds.has(state.activeBrowseFolder)) {
      state.activeBrowseFolder = "all";
    }
    pruneExamScope();
    applyFilter(true);

    const op = { type: "delete_folder", folderId: fid, pathSegments };
    if (!navigator.onLine || !supabaseClient || fid < 0 || getPendingCount() > 0) {
      enqueueOp(op);
      if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
      return;
    }

    updateSyncBadge("syncing");
    try {
      const { error } = await supabaseClient.from("folders").delete().eq("id", fid);
      if (error) throw error;
      updateSyncBadge("synced");
    } catch (err) {
      if (isNetworkError(err)) {
        enqueueOp(op);
      } else {
        updateSyncBadge("error");
      }
    }
  }

  async function setCardFolders(card, targetFolderIds) {
    if (!state.user || !card) return;
    const cid = Number(card.id);
    const desiredSet = new Set(targetFolderIds.map(Number));
    const currentSet = getCardFolderIdSet(cid);

    const toAdd = [];
    const toRemove = [];
    for (const fid of desiredSet) {
      if (!currentSet.has(fid)) toAdd.push(fid);
    }
    for (const fid of currentSet) {
      if (!desiredSet.has(fid)) toRemove.push(fid);
    }
    if (toAdd.length === 0 && toRemove.length === 0) return;

    // Optimistic update
    state.cardFolders = state.cardFolders.filter(
      (l) => !(Number(l.card_id) === cid && toRemove.includes(Number(l.folder_id)))
    );
    for (const fid of toAdd) {
      state.cardFolders.push({ card_id: cid, folder_id: fid });
    }
    saveCachedCardFolders(state.user.id, state.cardFolders);
    applyFilter(true);

    const opsToQueue = [];
    for (const fid of toAdd) {
      opsToQueue.push({
        type: "add_card_folder",
        cardId: cid,
        english: card.english,
        folderId: fid,
        folderPathSegments: getFolderPathSegments(fid)
      });
    }
    for (const fid of toRemove) {
      opsToQueue.push({
        type: "remove_card_folder",
        cardId: cid,
        english: card.english,
        folderId: fid,
        folderPathSegments: getFolderPathSegments(fid)
      });
    }

    const hasTempIds = cid < 0 || toAdd.some((id) => id < 0) || toRemove.some((id) => id < 0);
    if (!navigator.onLine || !supabaseClient || hasTempIds || getPendingCount() > 0) {
      opsToQueue.forEach(enqueueOp);
      if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
      return;
    }

    updateSyncBadge("syncing");
    try {
      if (toAdd.length > 0) {
        const rows = toAdd.map((fid) => ({
          user_id: state.user.id,
          card_id: cid,
          folder_id: fid
        }));
        const { error } = await supabaseClient
          .from("card_folders")
          .upsert(rows, { onConflict: "card_id,folder_id" });
        if (error) throw error;
      }
      if (toRemove.length > 0) {
        const { error } = await supabaseClient
          .from("card_folders")
          .delete()
          .eq("card_id", cid)
          .in("folder_id", toRemove);
        if (error) throw error;
      }
      updateSyncBadge("synced");
    } catch (err) {
      if (isNetworkError(err)) {
        opsToQueue.forEach(enqueueOp);
      } else {
        updateSyncBadge("error");
      }
    }
  }

  async function batchModifyCardFolders(cardIds, folderId, action) {
    if (!state.user || cardIds.length === 0) return;
    const fid = Number(folderId);
    const folder = getFolderById(fid);
    if (!folder) return;

    const folderPathSegments = getFolderPathSegments(fid);
    const cardMap = new Map(state.allCards.map((c) => [Number(c.id), c]));
    const targetIds = cardIds.map(Number).filter((id) => cardMap.has(id));
    if (targetIds.length === 0) return;

    const changedCards = [];
    if (action === "add") {
      for (const cid of targetIds) {
        const existingSet = getCardFolderIdSet(cid);
        if (!existingSet.has(fid)) {
          state.cardFolders.push({ card_id: cid, folder_id: fid });
          changedCards.push(cardMap.get(cid));
        }
      }
    } else {
      const targetSet = new Set(targetIds);
      for (const cid of targetIds) {
        if (getCardFolderIdSet(cid).has(fid)) {
          changedCards.push(cardMap.get(cid));
        }
      }
      state.cardFolders = state.cardFolders.filter(
        (l) => !(Number(l.folder_id) === fid && targetSet.has(Number(l.card_id)))
      );
    }

    if (changedCards.length === 0) return;

    saveCachedCardFolders(state.user.id, state.cardFolders);
    applyFilter(true);

    const opType = action === "add" ? "add_card_folder" : "remove_card_folder";
    const queueOps = changedCards.map((card) => ({
      type: opType,
      cardId: Number(card.id),
      english: card.english,
      folderId: fid,
      folderPathSegments
    }));

    const hasTempIds = fid < 0 || changedCards.some((c) => Number(c.id) < 0);
    if (!navigator.onLine || !supabaseClient || hasTempIds || getPendingCount() > 0) {
      queueOps.forEach(enqueueOp);
      if (navigator.onLine && getPendingCount() > 0) flushOfflineQueue();
      return;
    }

    updateSyncBadge("syncing");
    try {
      const cids = changedCards.map((c) => Number(c.id));
      if (action === "add") {
        const rows = cids.map((cid) => ({
          user_id: state.user.id,
          card_id: cid,
          folder_id: fid
        }));
        const { error } = await supabaseClient
          .from("card_folders")
          .upsert(rows, { onConflict: "card_id,folder_id" });
        if (error) throw error;
      } else {
        const { error } = await supabaseClient
          .from("card_folders")
          .delete()
          .eq("folder_id", fid)
          .in("card_id", cids);
        if (error) throw error;
      }
      updateSyncBadge("synced");
    } catch (err) {
      if (isNetworkError(err)) {
        queueOps.forEach(enqueueOp);
      } else {
        updateSyncBadge("error");
      }
    }
  }

  async function ensureFolderPath(segments) {
    let parentId = null;
    let lastFolder = null;
    for (const rawSeg of segments) {
      const seg = rawSeg.trim();
      if (!seg) continue;
      const existing = getFolderChildren(parentId).find(
        (f) => f.name.toLowerCase() === seg.toLowerCase()
      );
      if (existing) {
        lastFolder = existing;
        parentId = Number(existing.id);
      } else {
        lastFolder = await createFolder(seg, parentId);
        if (!lastFolder) break;
        parentId = Number(lastFolder.id);
      }
    }
    return lastFolder ? Number(lastFolder.id) : null;
  }

  // --- Optimistic Instant Rating ---
  async function rateCard(level) {
    if (!state.user || state.cards.length === 0) return;
    const currentCard = state.cards[state.currentIndex];
    if (!currentCard) return;

    const newReviewCount = (currentCard.review_count || 0) + 1;
    const nowIso = new Date().toISOString();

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
    const scopedCards = getExamScopedCards();
    state.stats = computeStats(scopedCards);
    renderStats();

    if (state.currentFilter !== "all" && Number(state.currentFilter) !== level) {
      state.cards.splice(state.currentIndex, 1);
      if (state.currentIndex >= state.cards.length) {
        state.currentIndex = 0;
      }
    } else if (state.cards.length > 0) {
      state.currentIndex = (state.currentIndex + 1) % state.cards.length;
    }
    renderCurrentCard({ instantReset: true, scopedCount: scopedCards.length });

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
    if (!confirm(`確定要刪除「${targetCard.english}」嗎？`)) return;

    state.allCards = state.allCards.filter((c) => Number(c.id) !== numericId);
    state.cardFolders = state.cardFolders.filter((l) => Number(l.card_id) !== numericId);
    state.selectedWordIds.delete(numericId);
    saveCachedCards(state.user.id, state.allCards);
    saveCachedCardFolders(state.user.id, state.cardFolders);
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

  // --- Checklist Renderer for Upload & Add/Edit Word Modals ---
  function renderFolderChecklist(container, selectedIdsSet) {
    const flat = getFlattenedFolderTree();
    container.innerHTML = "";

    if (flat.length === 0) {
      container.innerHTML = `<span class="folder-checklist-empty">尚未建立任何資料夾（請點上方「+ 新資料夾」建立）</span>`;
      return;
    }

    for (const { folder, depth } of flat) {
      const fid = Number(folder.id);
      const label = document.createElement("label");
      label.className = "folder-check-item";
      label.style.paddingLeft = `${depth * 16}px`;

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = String(fid);
      cb.checked = selectedIdsSet.has(fid);

      const textSpan = document.createElement("span");
      textSpan.textContent = folder.name;

      label.appendChild(cb);
      label.appendChild(textSpan);
      container.appendChild(label);
    }
  }

  function getCheckedFolderIds(container) {
    return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map((cb) =>
      Number(cb.value)
    );
  }

  // --- Add / Edit Word Modal ---
  function openAddWordModal() {
    wordFormTitle.textContent = "新增單字";
    editCardId.value = "";
    inputWordEnglish.value = "";
    inputWordChinese.value = "";
    inputWordLevel.value = "1";
    btnSubmitWordForm.textContent = "儲存單字";
    wordFormFeedback.classList.add("hidden");

    const preselected = new Set();
    if (typeof state.activeBrowseFolder === "number") {
      preselected.add(state.activeBrowseFolder);
    }
    renderFolderChecklist(wordFormFolders, preselected);

    wordFormModal.classList.remove("hidden");
    syncModalBodyLock();
    setTimeout(() => inputWordEnglish.focus(), 30);
  }

  function openEditWordModal(card) {
    wordFormTitle.textContent = "編輯單字";
    editCardId.value = String(card.id);
    inputWordEnglish.value = card.english;
    inputWordChinese.value = card.chinese;
    inputWordLevel.value = String(card.level || 1);
    btnSubmitWordForm.textContent = "更新單字";
    wordFormFeedback.classList.add("hidden");

    renderFolderChecklist(wordFormFolders, getCardFolderIdSet(card.id));

    wordFormModal.classList.remove("hidden");
    syncModalBodyLock();
    setTimeout(() => inputWordEnglish.focus(), 30);
  }

  function closeWordFormModal() {
    wordFormModal.classList.add("hidden");
    syncModalBodyLock();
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
    const selectedFolderIds = getCheckedFolderIds(wordFormFolders);

    if (!english || !chinese) {
      showWordFormFeedback("請同時填寫英文單字與中文釋義。");
      return;
    }

    btnSubmitWordForm.disabled = true;
    wordFormFeedback.classList.add("hidden");

    try {
      let savedCard = null;

      if (editingIdRaw) {
        const numericId = Number(editingIdRaw);
        const target = state.allCards.find((c) => Number(c.id) === numericId);
        if (!target) throw new Error("Card not found.");

        const duplicate = state.allCards.find(
          (c) => Number(c.id) !== numericId && c.english.toLowerCase() === english.toLowerCase()
        );
        if (duplicate) {
          throw new Error(`字庫中已存在「${duplicate.english}」。`);
        }

        const oldEnglish = target.english;
        target.english = english;
        target.chinese = chinese;
        target.level = level;
        savedCard = target;
        saveCachedCards(state.user.id, state.allCards);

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
        const existing = state.allCards.find(
          (c) => c.english.toLowerCase() === english.toLowerCase()
        );
        const canonicalEnglish = existing ? existing.english : english;

        if (existing) {
          existing.chinese = chinese;
          existing.level = level;
          savedCard = existing;
        } else {
          savedCard = {
            id: nextTempId(),
            user_id: state.user.id,
            english: canonicalEnglish,
            chinese,
            level,
            review_count: 0,
            last_reviewed_at: null,
            created_at: new Date().toISOString()
          };
          state.allCards.push(savedCard);
        }
        saveCachedCards(state.user.id, state.allCards);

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
              savedCard = data;
              saveCachedCards(state.user.id, state.allCards);
            }
            updateSyncBadge("synced");
          }
        }
      }

      if (savedCard) {
        await setCardFolders(savedCard, selectedFolderIds);
      } else {
        applyFilter(true);
      }

      closeWordFormModal();
    } catch (err) {
      showWordFormFeedback(err.message || "儲存單字失敗。");
    } finally {
      btnSubmitWordForm.disabled = false;
    }
  }

  // --- CSV Parsing & Offline-Aware Upsert (with optional folder column) ---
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

  function parseFolderPathsCell(cellValue) {
    if (!cellValue) return [];
    const groups = String(cellValue)
      .split(/[;|]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const paths = [];
    for (const g of groups) {
      const segments = g
        .split(/[\/\\]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length > 0) {
        paths.push(segments);
      }
    }
    return paths;
  }

  function extractVocabPairs(csvText) {
    const rows = parseCsvRows(csvText);
    if (rows.length === 0) {
      throw new Error("CSV file is empty.");
    }

    const header = rows[0].map((h) => h.trim().toLowerCase());
    let engIdx = -1;
    let chnIdx = -1;
    let folderIdx = -1;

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
      if (
        (col.includes("folder") ||
          col.includes("category") ||
          col.includes("deck") ||
          col.includes("tag") ||
          col.includes("分類") ||
          col.includes("資料夾")) &&
        folderIdx === -1
      ) {
        folderIdx = i;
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
          const folderPaths =
            folderIdx !== -1 && row.length > folderIdx ? parseFolderPathsCell(row[folderIdx]) : [];
          const key = eng.toLowerCase();
          const prev = dedupMap.get(key);
          if (prev) {
            prev.chinese = chn;
            prev.folderPaths.push(...folderPaths);
          } else {
            dedupMap.set(key, { english: eng, chinese: chn, folderPaths });
          }
        }
      }
    }

    const pairs = Array.from(dedupMap.values());
    if (pairs.length === 0) {
      throw new Error("No valid vocabulary rows found in CSV.");
    }
    return pairs;
  }

  async function upsertVocabPairs(pairs, modalTargetFolderIds = []) {
    if (!state.user) {
      throw new Error("Not signed in.");
    }

    // 1. Resolve all folder paths mentioned in CSV
    const pathToFolderId = new Map();
    for (const pair of pairs) {
      for (const segments of pair.folderPaths || []) {
        const pathKey = segments.map((s) => s.toLowerCase()).join("/");
        if (!pathToFolderId.has(pathKey)) {
          const fid = await ensureFolderPath(segments);
          if (fid !== null) pathToFolderId.set(pathKey, fid);
        }
      }
    }

    // 2. Build card upsert payload
    const existingMap = new Map();
    for (const c of state.allCards) {
      existingMap.set(c.english.toLowerCase(), c);
    }

    let inserted = 0;
    let updated = 0;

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
          id: nextTempId(),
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

    // 3. Collect desired card <-> folder links
    const desiredLinksByEnglish = new Map();
    for (const pair of pairs) {
      const cardObj = existingMap.get(pair.english.toLowerCase());
      if (!cardObj) continue;
      const fidSet = new Set(modalTargetFolderIds.map(Number));
      for (const segments of pair.folderPaths || []) {
        const pathKey = segments.map((s) => s.toLowerCase()).join("/");
        const fid = pathToFolderId.get(pathKey);
        if (fid !== undefined) fidSet.add(fid);
      }
      if (fidSet.size > 0) {
        desiredLinksByEnglish.set(cardObj.english.toLowerCase(), {
          card: cardObj,
          folderIds: Array.from(fidSet)
        });
      }
    }

    // Apply card_folders optimistically locally
    for (const { card, folderIds } of desiredLinksByEnglish.values()) {
      const cid = Number(card.id);
      const currentSet = getCardFolderIdSet(cid);
      for (const fid of folderIds) {
        if (!currentSet.has(fid)) {
          state.cardFolders.push({ card_id: cid, folder_id: fid });
        }
      }
    }

    saveCachedCards(state.user.id, state.allCards);
    saveCachedCardFolders(state.user.id, state.cardFolders);
    applyFilter(false);

    const queueCardAndFolderOps = () => {
      for (const item of payload) {
        enqueueOp({
          type: "upsert",
          english: item.english,
          chinese: item.chinese,
          preserveProgress: true
        });
      }
      for (const { card, folderIds } of desiredLinksByEnglish.values()) {
        for (const fid of folderIds) {
          enqueueOp({
            type: "add_card_folder",
            cardId: Number(card.id),
            english: card.english,
            folderId: fid,
            folderPathSegments: getFolderPathSegments(fid)
          });
        }
      }
    };

    if (!navigator.onLine || !supabaseClient || getPendingCount() > 0) {
      queueCardAndFolderOps();
      if (navigator.onLine && getPendingCount() > 0) {
        flushOfflineQueue();
      }
      return { inserted, updated, offlineQueued: true };
    }

    const batchSize = 500;
    updateSyncBadge("syncing");
    try {
      const returnedCards = [];
      for (let i = 0; i < payload.length; i += batchSize) {
        const batch = payload.slice(i, i + batchSize);
        const { data, error } = await supabaseClient
          .from("cards")
          .upsert(batch, { onConflict: "user_id,english" })
          .select("id, english");
        if (error) throw error;
        if (data) returnedCards.push(...data);
      }

      if (desiredLinksByEnglish.size > 0) {
        const remoteIdByEnglish = new Map(
          returnedCards.map((r) => [r.english.toLowerCase(), Number(r.id)])
        );
        const linkRows = [];
        for (const [engKey, { card, folderIds }] of desiredLinksByEnglish.entries()) {
          const cid = remoteIdByEnglish.get(engKey) || Number(card.id);
          if (cid <= 0) continue;
          for (const fid of folderIds) {
            if (fid > 0) {
              linkRows.push({
                user_id: state.user.id,
                card_id: cid,
                folder_id: fid
              });
            } else {
              enqueueOp({
                type: "add_card_folder",
                cardId: cid,
                english: card.english,
                folderId: fid,
                folderPathSegments: getFolderPathSegments(fid)
              });
            }
          }
        }
        for (let i = 0; i < linkRows.length; i += batchSize) {
          const batch = linkRows.slice(i, i + batchSize);
          const { error: linkErr } = await supabaseClient
            .from("card_folders")
            .upsert(batch, { onConflict: "card_id,folder_id" });
          if (linkErr) throw linkErr;
        }
      }

      await fetchAllData({ skipFlush: true });
      return { inserted, updated, offlineQueued: false };
    } catch (err) {
      if (isNetworkError(err)) {
        queueCardAndFolderOps();
        return { inserted, updated, offlineQueued: true };
      }
      updateSyncBadge("error");
      throw err;
    }
  }

  // --- Rendering UI ---
  function renderStats() {
    const s = state.stats;
    masterySummaryText.textContent = `已掌握 ${s.level3} / ${s.total}`;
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
        return { text: "已熟悉", className: "level-2" };
      case 3:
        return { text: "已掌握", className: "level-3" };
      case 1:
      default:
        return { text: "不熟悉", className: "level-1" };
    }
  }

  function renderCurrentCard({ instantReset = false, scopedCount = null } = {}) {
    if (state.cards.length === 0) {
      emptyState.classList.remove("hidden");
      cardStage.classList.add("hidden");
      cardCounter.textContent = "第 0 / 0 張";

      const isCustomEmpty =
        state.examScope.mode === "custom" &&
        state.allCards.length > 0 &&
        (scopedCount === 0 || getExamScopedCards().length === 0);

      if (isCustomEmpty) {
        emptyTitle.textContent = "目前考試範圍內沒有單字";
        emptyDesc.textContent = "請點上方「選擇資料夾」勾選有單字的資料夾，或重設為全部單字。";
        btnEmptyResetScope.classList.remove("hidden");
      } else {
        emptyTitle.textContent = "這個分類目前沒有單字";
        emptyDesc.textContent = "你可以新增單字、匯入 CSV 檔案，或載入範例字庫開始練習。";
        btnEmptyResetScope.classList.add("hidden");
      }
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
    reviewCountBadge.textContent = `已複習 ${card.review_count || 0} 次`;

    cardCounter.textContent = `第 ${state.currentIndex + 1} / ${state.cards.length} 張`;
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

  // --- Folder Tree & Word List Dual-Pane UI ---
  function selectBrowseFolder(target) {
    state.activeBrowseFolder = target;
    state.selectedWordIds.clear();
    if (window.innerWidth <= 768) {
      setFolderDrawerOpen(false);
    }
    renderFolderTree();
    renderWordList(searchInput.value);
  }

  function renderFolderTree() {
    folderCountAll.textContent = String(state.allCards.length);
    folderCountUncategorized.textContent = String(getUncategorizedCardCount());

    folderRowAll.classList.toggle("active", state.activeBrowseFolder === "all");
    folderRowUncategorized.classList.toggle("active", state.activeBrowseFolder === "uncategorized");

    cbExamUncategorized.checked =
      state.examScope.mode === "all" || Boolean(state.examScope.includeUncategorized);

    if (state.activeBrowseFolder === "all") {
      activeFolderTitle.textContent = "全部單字";
      drawerToggleLabel.textContent = "全部單字";
    } else if (state.activeBrowseFolder === "uncategorized") {
      activeFolderTitle.textContent = "未分類";
      drawerToggleLabel.textContent = "未分類";
    } else {
      const f = getFolderById(state.activeBrowseFolder);
      const label = f ? getFolderFullPath(f.id) : "全部單字";
      activeFolderTitle.textContent = label;
      drawerToggleLabel.textContent = f ? f.name : "全部單字";
    }

    folderTreeList.innerHTML = "";
    if (state.folders.length === 0) {
      folderTreeList.innerHTML = `<div class="folder-tree-empty">尚未建立資料夾<br>點上方「+ 新增資料夾」建立分類</div>`;
      return;
    }

    const visited = new Set();

    function renderNode(folder, depth) {
      const fid = Number(folder.id);
      if (visited.has(fid)) return;
      visited.add(fid);

      const children = getFolderChildren(fid);
      const hasChildren = children.length > 0;
      const isCollapsed = state.collapsedFolders.has(fid);
      const tri = getFolderTriState(fid);

      const row = document.createElement("div");
      row.className = "folder-row";
      if (state.activeBrowseFolder === fid) {
        row.classList.add("active");
      }
      row.style.paddingLeft = `${6 + depth * 16}px`;

      if (hasChildren) {
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "folder-toggle";
        toggleBtn.title = isCollapsed ? "展開子資料夾" : "收合子資料夾";
        toggleBtn.textContent = isCollapsed ? "▸" : "▾";
        toggleBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (state.collapsedFolders.has(fid)) {
            state.collapsedFolders.delete(fid);
          } else {
            state.collapsedFolders.add(fid);
          }
          renderFolderTree();
        });
        row.appendChild(toggleBtn);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "folder-row-spacer";
        row.appendChild(spacer);
      }

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "folder-exam-cb";
      cb.title = "勾選納入考試範圍";
      cb.checked = tri.checked;
      cb.indeterminate = tri.indeterminate;
      cb.addEventListener("change", () => toggleExamFolder(fid));
      row.appendChild(cb);

      const selBtn = document.createElement("button");
      selBtn.type = "button";
      selBtn.className = "folder-select-btn";
      selBtn.innerHTML = `<span class="folder-name">${escapeHtml(folder.name)}</span><span class="folder-count">${getFolderCardCount(fid)}</span>`;
      selBtn.addEventListener("click", () => selectBrowseFolder(fid));
      row.appendChild(selBtn);

      const actions = document.createElement("div");
      actions.className = "folder-row-actions";

      const btnAddSub = document.createElement("button");
      btnAddSub.type = "button";
      btnAddSub.className = "folder-act-btn";
      btnAddSub.title = "新增子資料夾";
      btnAddSub.textContent = "+";
      btnAddSub.addEventListener("click", async (e) => {
        e.stopPropagation();
        const subName = prompt(`在「${folder.name}」底下新增子資料夾名稱：`);
        if (subName && subName.trim()) {
          state.collapsedFolders.delete(fid);
          try {
            await createFolder(subName.trim(), fid);
            renderFolderTree();
            renderWordList(searchInput.value);
          } catch (err) {
            alert("建立資料夾失敗：" + err.message);
          }
        }
      });

      const btnRename = document.createElement("button");
      btnRename.type = "button";
      btnRename.className = "folder-act-btn";
      btnRename.title = "重新命名";
      btnRename.innerHTML = EDIT_SVG;
      btnRename.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextName = prompt("輸入新的資料夾名稱：", folder.name);
        if (nextName && nextName.trim()) {
          renameFolder(fid, nextName.trim());
        }
      });

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "folder-act-btn del";
      btnDel.title = "刪除資料夾";
      btnDel.innerHTML = TRASH_SVG;
      btnDel.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteFolder(fid);
      });

      actions.appendChild(btnAddSub);
      actions.appendChild(btnRename);
      actions.appendChild(btnDel);
      row.appendChild(actions);

      folderTreeList.appendChild(row);

      if (hasChildren && !isCollapsed) {
        for (const child of children) {
          renderNode(child, depth + 1);
        }
      }
    }

    for (const rootFolder of getFolderChildren(null)) {
      renderNode(rootFolder, 0);
    }
  }

  function updateBatchBarUI(visibleList) {
    // Prune selections no longer in allCards
    const validCardIds = new Set(state.allCards.map((c) => Number(c.id)));
    for (const id of Array.from(state.selectedWordIds)) {
      if (!validCardIds.has(id)) state.selectedWordIds.delete(id);
    }

    const selectedCount = state.selectedWordIds.size;
    if (selectedCount === 0) {
      batchActionBar.classList.add("hidden");
    } else {
      batchActionBar.classList.remove("hidden");
      batchSelectedCount.textContent = `已選取 ${selectedCount} 個`;
    }

    // Sync selectAllWordsCb state
    if (visibleList.length === 0) {
      selectAllWordsCb.checked = false;
      selectAllWordsCb.indeterminate = false;
    } else {
      let checkedInView = 0;
      for (const c of visibleList) {
        if (state.selectedWordIds.has(Number(c.id))) checkedInView++;
      }
      selectAllWordsCb.checked = checkedInView === visibleList.length;
      selectAllWordsCb.indeterminate = checkedInView > 0 && checkedInView < visibleList.length;
    }

    // Populate batchTargetFolder select
    const prevValue = batchTargetFolder.value;
    const flat = getFlattenedFolderTree();
    batchTargetFolder.innerHTML = "";
    if (flat.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "(請先在左側新增資料夾)";
      batchTargetFolder.appendChild(opt);
      btnBatchAddFolder.disabled = true;
      btnBatchRemoveFolder.disabled = true;
    } else {
      btnBatchAddFolder.disabled = false;
      btnBatchRemoveFolder.disabled = false;
      for (const { folder, path } of flat) {
        const opt = document.createElement("option");
        opt.value = String(folder.id);
        opt.textContent = path;
        batchTargetFolder.appendChild(opt);
      }
      if (prevValue && flat.some((x) => String(x.folder.id) === prevValue)) {
        batchTargetFolder.value = prevValue;
      } else if (typeof state.activeBrowseFolder === "number") {
        batchTargetFolder.value = String(state.activeBrowseFolder);
      }
    }
  }

  function renderWordList(searchQuery = "") {
    let baseList = state.allCards;

    if (state.activeBrowseFolder === "uncategorized") {
      baseList = state.allCards.filter((c) => getCardFolderIdSet(c.id).size === 0);
    } else if (typeof state.activeBrowseFolder === "number") {
      const targetIds = new Set([
        state.activeBrowseFolder,
        ...getDescendantFolderIds(state.activeBrowseFolder)
      ]);
      baseList = state.allCards.filter((c) => {
        const fSet = getCardFolderIdSet(c.id);
        for (const fid of fSet) {
          if (targetIds.has(fid)) return true;
        }
        return false;
      });
    }

    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? baseList.filter(
          (c) => c.english.toLowerCase().includes(q) || c.chinese.toLowerCase().includes(q)
        )
      : baseList;

    tableTotalCount.textContent = `共 ${list.length} 個`;
    updateBatchBarUI(list);
    vocabTableBody.innerHTML = "";

    if (list.length === 0) {
      vocabTableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:28px; color:var(--text-muted);">找不到符合條件的單字。</td></tr>`;
      return;
    }

    const cardMap = new Map(list.map((c) => [String(c.id), c]));

    list.forEach((c, idx) => {
      const meta = getLevelMeta(c.level);
      const cid = Number(c.id);
      const folderIds = Array.from(getCardFolderIdSet(cid));
      const chipsHtml =
        folderIds.length > 0
          ? `<div class="word-folder-chips">${folderIds
              .map((fid) => getFolderById(fid))
              .filter(Boolean)
              .map((f) => `<span class="folder-chip">${escapeHtml(getFolderFullPath(f.id))}</span>`)
              .join("")}</div>`
          : "";

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="col-check">
          <input type="checkbox" class="word-row-cb" aria-label="選取單字 ${escapeHtml(c.english)}" data-id="${c.id}" ${
        state.selectedWordIds.has(cid) ? "checked" : ""
      }>
        </td>
        <td class="col-num">${idx + 1}</td>
        <td class="col-word">
          <strong>${escapeHtml(c.english)}</strong>
          ${chipsHtml}
        </td>
        <td class="col-chinese">${escapeHtml(c.chinese)}</td>
        <td class="col-level"><span class="level-pill ${meta.className}">${meta.text}</span></td>
        <td class="col-reviews">${c.review_count || 0}</td>
        <td class="col-actions">
          <div class="table-actions">
            <button class="btn-edit" type="button" title="編輯單字" aria-label="編輯 ${escapeHtml(c.english)}" data-id="${c.id}">${EDIT_SVG}</button>
            <button class="btn-del" type="button" title="刪除單字" aria-label="刪除 ${escapeHtml(c.english)}" data-id="${c.id}">${TRASH_SVG}</button>
          </div>
        </td>
      `;
      vocabTableBody.appendChild(tr);
    });

    vocabTableBody.querySelectorAll(".word-row-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        const cid = Number(cb.dataset.id);
        if (cb.checked) {
          state.selectedWordIds.add(cid);
        } else {
          state.selectedWordIds.delete(cid);
        }
        updateBatchBarUI(list);
      });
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
        label: "已熟悉",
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
        label: "不熟悉",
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
        label: "已掌握",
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
      // Ignore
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
    closeMoreMenu();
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
    state.folders = [];
    state.cardFolders = [];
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

  // --- Theme & Overflow Menu Listeners ---
  const handleToggleTheme = () => {
    const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    applyTheme(current === "light" ? "dark" : "light", true);
  };
  btnThemeToggle.addEventListener("click", handleToggleTheme);
  btnThemeToggleAuth.addEventListener("click", handleToggleTheme);

  btnMoreMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = moreMenuDropdown.classList.contains("hidden");
    moreMenuDropdown.classList.toggle("hidden", !isHidden);
    btnMoreMenu.setAttribute("aria-expanded", String(isHidden));
  });

  document.addEventListener("click", (e) => {
    if (!moreMenuDropdown.classList.contains("hidden") && !e.target.closest(".more-menu-wrap")) {
      closeMoreMenu();
    }
  });

  // Exam Scope Bar Controls
  btnResetExamScope.addEventListener("click", selectAllExamScope);
  btnEmptyResetScope.addEventListener("click", selectAllExamScope);
  btnOpenFolderPicker.addEventListener("click", () => {
    wordListModal.classList.remove("hidden");
    searchInput.value = "";
    setFolderDrawerOpen(true);
    renderFolderTree();
    renderWordList();
    syncModalBodyLock();
  });

  // Keyboard Shortcuts & Escape-to-Close Modals
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!moreMenuDropdown.classList.contains("hidden")) {
        closeMoreMenu();
        return;
      }
      if (!wordFormModal.classList.contains("hidden")) {
        closeWordFormModal();
        return;
      }
      if (!uploadModal.classList.contains("hidden")) {
        if (!state.isScanningImages) {
          uploadModal.classList.add("hidden");
          syncModalBodyLock();
        }
        return;
      }
      if (!wordListModal.classList.contains("hidden")) {
        wordListModal.classList.add("hidden");
        syncModalBodyLock();
        return;
      }
    }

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

  btnQuickNewFolderInForm.addEventListener("click", async () => {
    const name = prompt("輸入新資料夾名稱（可輸入如 課本/Unit 1 建立多層）：");
    if (!name || !name.trim()) return;
    try {
      const checkedBefore = new Set(getCheckedFolderIds(wordFormFolders));
      const segments = name
        .split(/[\/\\]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const newId = await ensureFolderPath(segments);
      if (newId !== null) checkedBefore.add(newId);
      renderFolderChecklist(wordFormFolders, checkedBefore);
      if (!wordListModal.classList.contains("hidden")) {
        renderFolderTree();
      }
    } catch (err) {
      alert("建立資料夾失敗：" + err.message);
    }
  });

  // --- Import Modal & Gemini Vision Image Scan ---
  const MAX_SCAN_IMAGES = 5;

  function setImportTab(tab) {
    state.importTab = tab === "csv" ? "csv" : "image";
    const isImage = state.importTab === "image";
    tabImportImage.classList.toggle("active", isImage);
    tabImportImage.setAttribute("aria-selected", String(isImage));
    tabImportCsv.classList.toggle("active", !isImage);
    tabImportCsv.setAttribute("aria-selected", String(!isImage));
    panelImportImage.classList.toggle("hidden", !isImage);
    panelImportCsv.classList.toggle("hidden", isImage);
  }

  function showImageScanFeedback(msg, isSuccess = false) {
    imageScanFeedback.textContent = msg;
    imageScanFeedback.className = `upload-feedback ${isSuccess ? "success" : "error"}`;
    imageScanFeedback.classList.remove("hidden");
  }

  function showScanImportFeedback(msg, isSuccess = false) {
    scanImportFeedback.textContent = msg;
    scanImportFeedback.className = `upload-feedback ${isSuccess ? "success" : "error"}`;
    scanImportFeedback.classList.remove("hidden");
  }

  function setImageScanStep(step) {
    const isReview = step === "review";
    imageSelectStep.classList.toggle("hidden", isReview);
    imageReviewStep.classList.toggle("hidden", !isReview);
  }

  function compressImageFile(file, maxEdge = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("僅支援圖片格式（JPG、PNG、WEBP 等）。"));
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxEdge || height > maxEdge) {
            if (width >= height) {
              height = Math.round((height * maxEdge) / width);
              width = maxEdge;
            } else {
              width = Math.round((width * maxEdge) / height);
              height = maxEdge;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext("2d");
          // Fill white background so transparent PNG screenshots convert cleanly to JPEG
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          const base64 = dataUrl.split(",")[1] || "";
          URL.revokeObjectURL(objectUrl);

          resolve({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            name: file.name || "screenshot.jpg",
            base64,
            mimeType: "image/jpeg",
            previewUrl: dataUrl,
            sizeKb: Math.round((base64.length * 3) / 4 / 1024)
          });
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(`無法讀取圖片：${file.name || "圖片"}`));
      };
      img.src = objectUrl;
    });
  }

  function renderSelectedImages() {
    imagePreviewGrid.innerHTML = "";
    const count = state.selectedImages.length;

    if (count === 0) {
      imagePreviewGrid.classList.add("hidden");
      btnClearImages.classList.add("hidden");
      btnStartImageScan.disabled = true;
      btnStartImageScan.textContent = "開始辨識";
      return;
    }

    imagePreviewGrid.classList.remove("hidden");
    btnClearImages.classList.remove("hidden");
    btnStartImageScan.disabled = state.isScanningImages;
    btnStartImageScan.textContent = `開始辨識（共 ${count} 張）`;

    for (const item of state.selectedImages) {
      const card = document.createElement("div");
      card.className = "image-thumb-card";

      const img = document.createElement("img");
      img.src = item.previewUrl;
      img.alt = item.name;

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "image-thumb-remove";
      rmBtn.setAttribute("aria-label", `移除 ${item.name}`);
      rmBtn.textContent = "×";
      rmBtn.addEventListener("click", () => {
        if (state.isScanningImages) return;
        state.selectedImages = state.selectedImages.filter((x) => x.id !== item.id);
        renderSelectedImages();
      });

      card.appendChild(img);
      card.appendChild(rmBtn);
      imagePreviewGrid.appendChild(card);
    }
  }

  async function addImageFiles(fileList) {
    if (state.isScanningImages) return;
    const files = Array.from(fileList || []).filter((f) => f.type && f.type.startsWith("image/"));
    if (files.length === 0) {
      showImageScanFeedback("請選擇有效的圖片檔案（JPG、PNG、WEBP 等）。", false);
      return;
    }

    imageScanFeedback.classList.add("hidden");
    const remaining = MAX_SCAN_IMAGES - state.selectedImages.length;
    if (remaining <= 0) {
      showImageScanFeedback(`單次最多只能選擇 ${MAX_SCAN_IMAGES} 張圖片。`, false);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      showImageScanFeedback(`超過上限，已保留前 ${remaining} 張圖片（單次最多 ${MAX_SCAN_IMAGES} 張）。`, false);
    }

    for (const file of toProcess) {
      try {
        const compressed = await compressImageFile(file);
        state.selectedImages.push(compressed);
      } catch (err) {
        showImageScanFeedback(err.message || "圖片處理失敗。", false);
      }
    }
    renderSelectedImages();
  }

  function updateScanReviewSummary() {
    const validChecked = state.scanResults.filter(
      (r) => r.checked && r.english.trim() && r.chinese.trim()
    ).length;
    scanResultSummary.textContent = `共辨識 ${state.scanResults.length} 筆（已勾選 ${validChecked} 筆）`;
    btnConfirmScanImport.disabled = validChecked === 0;
    btnConfirmScanImport.textContent = `確認匯入（已選 ${validChecked} 個）`;
  }

  function renderScanResults() {
    scanResultList.innerHTML = "";
    const existingSet = new Set(state.allCards.map((c) => c.english.toLowerCase()));

    for (const item of state.scanResults) {
      item.existsInDeck = existingSet.has(item.english.trim().toLowerCase());

      const row = document.createElement("div");
      row.className = "scan-result-row";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "scan-row-cb";
      cb.checked = item.checked;
      cb.setAttribute("aria-label", `勾選匯入 ${item.english}`);
      cb.addEventListener("change", () => {
        item.checked = cb.checked;
        updateScanReviewSummary();
      });

      const inputsWrap = document.createElement("div");
      inputsWrap.className = "scan-row-inputs";

      const engInput = document.createElement("input");
      engInput.type = "text";
      engInput.className = "form-input scan-input";
      engInput.value = item.english;
      engInput.placeholder = "英文單字";
      engInput.setAttribute("aria-label", "英文單字");

      const chnInput = document.createElement("input");
      chnInput.type = "text";
      chnInput.className = "form-input scan-input";
      chnInput.value = item.chinese;
      chnInput.placeholder = "繁體中文釋義";
      chnInput.setAttribute("aria-label", "中文釋義");

      const existsBadge = document.createElement("span");
      existsBadge.className = `scan-exists-badge${item.existsInDeck ? "" : " hidden"}`;
      existsBadge.title = "字庫中已有此單字，匯入時只更新中文釋義並保留複習進度";
      existsBadge.textContent = "已存在";

      engInput.addEventListener("input", () => {
        item.english = engInput.value;
        item.existsInDeck = existingSet.has(item.english.trim().toLowerCase());
        existsBadge.classList.toggle("hidden", !item.existsInDeck);
        updateScanReviewSummary();
      });

      chnInput.addEventListener("input", () => {
        item.chinese = chnInput.value;
        updateScanReviewSummary();
      });

      inputsWrap.appendChild(engInput);
      inputsWrap.appendChild(chnInput);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "scan-row-del";
      delBtn.title = "移除此筆";
      delBtn.setAttribute("aria-label", `移除 ${item.english}`);
      delBtn.innerHTML = TRASH_SVG;
      delBtn.addEventListener("click", () => {
        state.scanResults = state.scanResults.filter((x) => x.id !== item.id);
        renderScanResults();
      });

      row.appendChild(cb);
      row.appendChild(inputsWrap);
      row.appendChild(existsBadge);
      row.appendChild(delBtn);
      scanResultList.appendChild(row);
    }

    updateScanReviewSummary();
  }

  async function extractEdgeFunctionErrorMessage(error) {
    if (!error) return "影像辨識失敗，請稍後再試。";
    try {
      if (error.context && typeof error.context.json === "function") {
        const body = await error.context.json();
        if (body && body.error) return String(body.error);
      }
    } catch (_) {}
    const msg = String(error.message || "");
    if (msg.toLowerCase().includes("failed to send a request") || msg.toLowerCase().includes("fetch")) {
      return "無法連線到 Supabase Edge Function（extract-vocab），請確認已完成部署並開啟網路。";
    }
    return msg || "影像辨識失敗，請確認 Edge Function 與 GEMINI_API_KEY 設定。";
  }

  async function handleStartImageScan() {
    if (state.isScanningImages || state.selectedImages.length === 0) return;

    if (!navigator.onLine) {
      showImageScanFeedback("影像辨識需要網路連線，請恢復網路後再試。", false);
      return;
    }
    if (!supabaseClient || !state.user) {
      showImageScanFeedback("請先登入帳號再使用影像辨識功能。", false);
      return;
    }

    state.isScanningImages = true;
    btnStartImageScan.disabled = true;
    btnTakePhoto.disabled = true;
    btnPickImages.disabled = true;
    btnClearImages.disabled = true;
    imageScanFeedback.classList.add("hidden");
    imageScanProgress.classList.remove("hidden");

    const mergedMap = new Map();
    const total = state.selectedImages.length;

    try {
      for (let i = 0; i < total; i++) {
        const img = state.selectedImages[i];
        imageScanProgressText.textContent = `AI 正在辨識第 ${i + 1} / ${total} 張...`;
        imageScanProgressBar.style.width = `${Math.round(((i + 0.35) / total) * 100)}%`;

        const { data, error } = await supabaseClient.functions.invoke("extract-vocab", {
          body: {
            imageBase64: img.base64,
            mimeType: img.mimeType,
            autoTranslate: cbAutoTranslate.checked
          }
        });

        if (error) {
          throw new Error(await extractEdgeFunctionErrorMessage(error));
        }
        if (data && data.error) {
          throw new Error(String(data.error));
        }

        const items = Array.isArray(data && data.items) ? data.items : [];
        for (const raw of items) {
          const eng = typeof raw.english === "string" ? raw.english.trim() : "";
          const chn = typeof raw.chinese === "string" ? raw.chinese.trim() : "";
          if (eng && chn) {
            const key = eng.toLowerCase();
            if (!mergedMap.has(key)) {
              mergedMap.set(key, {
                id: `${Date.now()}_${mergedMap.size}`,
                english: eng,
                chinese: chn,
                checked: true,
                existsInDeck: false
              });
            }
          }
        }
        imageScanProgressBar.style.width = `${Math.round(((i + 1) / total) * 100)}%`;
      }

      const results = Array.from(mergedMap.values());
      if (results.length === 0) {
        showImageScanFeedback(
          "這幾張圖片中沒有辨識到單字，請確認照片清晰度，或勾選「自動補上繁體中文釋義」後重試。",
          false
        );
        return;
      }

      state.scanResults = results;
      scanImportFeedback.classList.add("hidden");
      const preselected = new Set();
      if (typeof state.activeBrowseFolder === "number") {
        preselected.add(state.activeBrowseFolder);
      }
      renderFolderChecklist(scanTargetFolders, preselected);
      renderScanResults();
      setImageScanStep("review");
    } catch (err) {
      showImageScanFeedback(err.message || "影像辨識發生錯誤。", false);
    } finally {
      state.isScanningImages = false;
      btnStartImageScan.disabled = state.selectedImages.length === 0;
      btnTakePhoto.disabled = false;
      btnPickImages.disabled = false;
      btnClearImages.disabled = false;
      imageScanProgress.classList.add("hidden");
      imageScanProgressBar.style.width = "0%";
    }
  }

  async function handleConfirmScanImport() {
    const pairs = state.scanResults
      .filter((r) => r.checked && r.english.trim() && r.chinese.trim())
      .map((r) => ({
        english: r.english.trim(),
        chinese: r.chinese.trim(),
        folderPaths: []
      }));

    if (pairs.length === 0) {
      showScanImportFeedback("請至少勾選一筆有效的單字再匯入。", false);
      return;
    }

    btnConfirmScanImport.disabled = true;
    btnConfirmScanImport.textContent = "匯入中...";

    try {
      const folderIds = getCheckedFolderIds(scanTargetFolders);
      const { inserted, updated, offlineQueued } = await upsertVocabPairs(pairs, folderIds);

      const msg = offlineQueued
        ? `已暫存離線！新增 ${inserted} 筆、更新 ${updated} 筆，恢復連線後將自動同步。`
        : `匯入並同步完成！新增 ${inserted} 筆、更新 ${updated} 筆`;
      showScanImportFeedback(msg, true);
      setTimeout(() => {
        uploadModal.classList.add("hidden");
        syncModalBodyLock();
      }, 1200);
    } catch (err) {
      showScanImportFeedback(err.message || "匯入失敗，請稍後再試。", false);
      updateScanReviewSummary();
    }
  }

  function resetUploadModal() {
    setImportTab("image");
    setImageScanStep("select");
    state.selectedImages = [];
    state.scanResults = [];
    state.isScanningImages = false;
    cameraInput.value = "";
    imageFileInput.value = "";
    imageScanFeedback.classList.add("hidden");
    imageScanProgress.classList.add("hidden");
    scanImportFeedback.classList.add("hidden");
    renderSelectedImages();

    uploadFeedback.classList.add("hidden");
    uploadFeedback.textContent = "";
    btnSubmitUpload.disabled = true;
    btnSubmitUpload.textContent = "開始匯入";
    fileInput.value = "";
    state.selectedFile = null;
    dropzone.querySelector(".drop-text").innerHTML =
      "<strong>點擊選擇檔案</strong> 或將 .csv 拖曳到此處";
    const preselected = new Set();
    if (typeof state.activeBrowseFolder === "number") {
      preselected.add(state.activeBrowseFolder);
    }
    renderFolderChecklist(uploadTargetFolders, preselected);
  }

  // Upload & Image Scan Modal Listeners
  tabImportImage.addEventListener("click", () => {
    if (!state.isScanningImages) setImportTab("image");
  });
  tabImportCsv.addEventListener("click", () => {
    if (!state.isScanningImages) setImportTab("csv");
  });

  btnOpenUpload.addEventListener("click", () => {
    resetUploadModal();
    uploadModal.classList.remove("hidden");
    syncModalBodyLock();
  });

  btnTakePhoto.addEventListener("click", () => cameraInput.click());
  btnPickImages.addEventListener("click", () => imageFileInput.click());

  cameraInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length > 0) {
      addImageFiles(e.target.files);
      cameraInput.value = "";
    }
  });

  imageFileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length > 0) {
      addImageFiles(e.target.files);
      imageFileInput.value = "";
    }
  });

  imageDropzone.addEventListener("click", () => imageFileInput.click());
  imageDropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    imageDropzone.classList.add("dragover");
  });
  imageDropzone.addEventListener("dragleave", () => imageDropzone.classList.remove("dragover"));
  imageDropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    imageDropzone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addImageFiles(e.dataTransfer.files);
    }
  });

  window.addEventListener("paste", (e) => {
    if (
      uploadModal.classList.contains("hidden") ||
      state.importTab !== "image" ||
      imageSelectStep.classList.contains("hidden")
    ) {
      return;
    }
    const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    const pastedFiles = items
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (pastedFiles.length > 0) {
      e.preventDefault();
      addImageFiles(pastedFiles);
    }
  });

  btnClearImages.addEventListener("click", () => {
    if (state.isScanningImages) return;
    state.selectedImages = [];
    imageScanFeedback.classList.add("hidden");
    renderSelectedImages();
  });

  btnStartImageScan.addEventListener("click", handleStartImageScan);
  btnRescanImages.addEventListener("click", () => setImageScanStep("select"));

  btnToggleSelectAllScan.addEventListener("click", () => {
    const allChecked = state.scanResults.length > 0 && state.scanResults.every((r) => r.checked);
    for (const item of state.scanResults) {
      item.checked = !allChecked;
    }
    renderScanResults();
  });

  btnConfirmScanImport.addEventListener("click", handleConfirmScanImport);

  btnQuickNewFolderInScan.addEventListener("click", async () => {
    const name = prompt("輸入新資料夾名稱（可輸入如 課本/Unit 1 建立多層）：");
    if (!name || !name.trim()) return;
    try {
      const checkedBefore = new Set(getCheckedFolderIds(scanTargetFolders));
      const segments = name
        .split(/[\/\\]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const newId = await ensureFolderPath(segments);
      if (newId !== null) checkedBefore.add(newId);
      renderFolderChecklist(scanTargetFolders, checkedBefore);
      if (!wordListModal.classList.contains("hidden")) {
        renderFolderTree();
      }
    } catch (err) {
      alert("建立資料夾失敗：" + err.message);
    }
  });

  btnQuickNewFolderInUpload.addEventListener("click", async () => {
    const name = prompt("輸入新資料夾名稱（可輸入如 課本/Unit 1 建立多層）：");
    if (!name || !name.trim()) return;
    try {
      const checkedBefore = new Set(getCheckedFolderIds(uploadTargetFolders));
      const segments = name
        .split(/[\/\\]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const newId = await ensureFolderPath(segments);
      if (newId !== null) checkedBefore.add(newId);
      renderFolderChecklist(uploadTargetFolders, checkedBefore);
      if (!wordListModal.classList.contains("hidden")) {
        renderFolderTree();
      }
    } catch (err) {
      alert("建立資料夾失敗：" + err.message);
    }
  });

  const closeUploadModal = () => {
    if (state.isScanningImages) return;
    uploadModal.classList.add("hidden");
    syncModalBodyLock();
  };

  btnCloseUpload.addEventListener("click", closeUploadModal);
  btnCancelUpload.addEventListener("click", closeUploadModal);
  btnCancelImageSelect.addEventListener("click", closeUploadModal);
  btnCancelScanImport.addEventListener("click", closeUploadModal);

  [wordListModal, uploadModal, wordFormModal].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        if (modal === uploadModal && state.isScanningImages) return;
        modal.classList.add("hidden");
        syncModalBodyLock();
      }
    });
  });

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
      showUploadFeedback("請選擇副檔名為 .csv 的檔案。", false);
      return;
    }
    state.selectedFile = file;
    dropzone.querySelector(".drop-text").innerHTML = `已選擇：<strong>${escapeHtml(file.name)}</strong> (${(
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
    btnSubmitUpload.textContent = "匯入中...";

    try {
      const buffer = await state.selectedFile.arrayBuffer();
      const text = decodeCsvBuffer(buffer);
      if (!text) {
        throw new Error("無法解碼 CSV 檔案，請改用 UTF-8 或 GBK 編碼儲存。");
      }

      const pairs = extractVocabPairs(text);
      const modalFolderIds = getCheckedFolderIds(uploadTargetFolders);
      const { inserted, updated, offlineQueued } = await upsertVocabPairs(pairs, modalFolderIds);

      const msg = offlineQueued
        ? `已暫存離線！新增 ${inserted} 筆、更新 ${updated} 筆，恢復連線後將自動同步。`
        : `匯入並同步完成！新增 ${inserted} 筆、更新 ${updated} 筆`;
      showUploadFeedback(msg, true);
      setTimeout(() => {
        uploadModal.classList.add("hidden");
        syncModalBodyLock();
        btnSubmitUpload.textContent = "開始匯入";
      }, 1400);
    } catch (err) {
      showUploadFeedback(err.message || "匯入 CSV 失敗。", false);
      btnSubmitUpload.disabled = false;
      btnSubmitUpload.textContent = "開始匯入";
    }
  });

  // Load Sample Deck Button
  btnLoadSample.addEventListener("click", async () => {
    closeMoreMenu();
    btnLoadSample.disabled = true;
    const labelSpan = btnLoadSample.querySelector("span");
    if (labelSpan) labelSpan.textContent = "載入中...";
    try {
      const res = await fetch("./sample.csv");
      if (!res.ok) throw new Error("找不到 sample.csv");
      const text = await res.text();
      const pairs = extractVocabPairs(text);
      await upsertVocabPairs(pairs, []);
    } catch (err) {
      console.error("Error loading sample:", err);
      alert("載入範例字庫失敗：" + (err.message || "未知錯誤"));
    } finally {
      btnLoadSample.disabled = false;
      if (labelSpan) labelSpan.textContent = "載入範例字庫";
    }
  });

  // Word List & Folder Manager Controls
  btnToggleList.addEventListener("click", () => {
    wordListModal.classList.remove("hidden");
    searchInput.value = "";
    setFolderDrawerOpen(false);
    renderFolderTree();
    renderWordList();
    syncModalBodyLock();
  });
  btnCloseList.addEventListener("click", () => {
    wordListModal.classList.add("hidden");
    syncModalBodyLock();
  });

  btnToggleFolderDrawer.addEventListener("click", () => {
    setFolderDrawerOpen(!folderSidebar.classList.contains("open"));
  });

  btnNewRootFolder.addEventListener("click", async () => {
    const name = prompt("輸入新資料夾名稱（例如：課本、多益單字書，或輸入 課本/Unit 1 建立多層）：");
    if (!name || !name.trim()) return;
    try {
      const segments = name
        .split(/[\/\\]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const newId = await ensureFolderPath(segments);
      if (newId !== null) {
        state.activeBrowseFolder = newId;
      }
      renderFolderTree();
      renderWordList(searchInput.value);
    } catch (err) {
      alert("建立資料夾失敗：" + err.message);
    }
  });

  btnBrowseAll.addEventListener("click", () => selectBrowseFolder("all"));
  btnBrowseUncategorized.addEventListener("click", () => selectBrowseFolder("uncategorized"));
  cbExamUncategorized.addEventListener("change", toggleExamUncategorized);
  btnExamSelectAll.addEventListener("click", selectAllExamScope);
  btnExamClearAll.addEventListener("click", clearAllExamScope);

  searchInput.addEventListener("input", (e) => {
    renderWordList(e.target.value);
  });

  selectAllWordsCb.addEventListener("change", () => {
    const checkboxes = vocabTableBody.querySelectorAll(".word-row-cb");
    checkboxes.forEach((cb) => {
      const cid = Number(cb.dataset.id);
      cb.checked = selectAllWordsCb.checked;
      if (selectAllWordsCb.checked) {
        state.selectedWordIds.add(cid);
      } else {
        state.selectedWordIds.delete(cid);
      }
    });
    const visibleCards = Array.from(checkboxes)
      .map((cb) => state.allCards.find((c) => Number(c.id) === Number(cb.dataset.id)))
      .filter(Boolean);
    updateBatchBarUI(visibleCards);
  });

  btnBatchAddFolder.addEventListener("click", async () => {
    const fid = Number(batchTargetFolder.value);
    if (!fid || state.selectedWordIds.size === 0) return;
    await batchModifyCardFolders(Array.from(state.selectedWordIds), fid, "add");
  });

  btnBatchRemoveFolder.addEventListener("click", async () => {
    const fid = Number(batchTargetFolder.value);
    if (!fid || state.selectedWordIds.size === 0) return;
    await batchModifyCardFolders(Array.from(state.selectedWordIds), fid, "remove");
  });

  btnBatchClearSelect.addEventListener("click", () => {
    state.selectedWordIds.clear();
    renderWordList(searchInput.value);
  });

  // Online / Offline & Visibility Listeners
  window.addEventListener("online", () => {
    updateSyncBadge();
    if (state.user) {
      flushOfflineQueue().then(() => {
        fetchAllData({ preservePosition: true, skipFlush: true });
      });
    }
  });

  window.addEventListener("offline", () => {
    updateSyncBadge();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.user && navigator.onLine) {
      flushOfflineQueue().then(() => {
        fetchAllData({ preservePosition: true, skipFlush: true });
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

  initTheme();
  init();
});
