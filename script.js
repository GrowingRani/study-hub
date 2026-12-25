// ==========================================================================
// 1. CONFIGURATION & SUPABASE INITIALIZATION
// ==========================================================================
import { supabaseClient, MAIN_TABS } from "./js/config.js";
import { appStorage } from "./js/storage.js";
import {
  isOptionMatching,
  getNormalizedCorrectAnswerId,
  parseQuestionOptions,
  getLocalDateString,
  getAttemptLocalDate,
  shuffleArray,
  isSunday,
  escapeHtmlText,
  resolveBilingualField,
  flipReorderElements
} from "./js/utils.js";
import {
  clockSvg,
  docSvg,
  bookmarkOutlineSvg,
  bookmarkFilledSvg,
  starIconSvg,
  checkIconSvg,
  crossIconSvg,
  threeDotsSvg,
  flagIconSvg,
  noteIconSvg,
  sortArrowsSvg,
  getPinOutlineSvg,
  getPinnedRedSvg,
  getSearchIconSvg,
  DRILL_FILTER_SVGS,
  MODE_SVG_PATHS,
  getModeSvg,
  MODE_ICONS
} from "./js/icons.js";
import { bindState, registerActions } from "./js/state.js";
import {
  isQuestionFlagged,
  fetchUserQuestionFlags,
  openQuestionFlagSheet,
  closeQuestionFlagSheet,
  openAuditQueueModal,
  closeAuditQueueModal,
  renderProfileFlaggedQueue
} from "./js/profile-audit.js";
import {
  getTotalNotesCount,
  resetSubjectNotesFilters,
  getActiveNotesSearchQuery,
  clearActiveNotesSearch,
  isNotesWorkspaceSearchOpen,
  hydrateLocalNotesFromCache,
  getQuestionNote,
  fetchUserQuestionNotes,
  getSubjectNotesTelemetry,
  buildSubjectNotesStageHtml,
  filterSubjectNotesSearch,
  toggleNotesWsSearch,
  renderMyNotesWorkspace,
  openQuestionNoteSheet,
  closeQuestionNoteSheet,
  closeNoteActionMenu
} from "./js/notes.js";
import {
  getSelectedSprintSeconds,
  setSprintTimerSetting,
  mountExamSession,
  fetchTestQuestionsPayload,
  launchAssessment,
  abortExamSession,
  closeAbortExamModal,
  renderQuestion,
  advanceNextQuestion,
  closeExamModal,
  showExamSummaryModal,
  closeExamAndReload,
  setupMobileExamGestures
} from "./js/exam.js";
import {
  getCurrentSolutionsFilter,
  filterSolutionsView
} from "./js/solutions.js";
import {
  getActivePracticeMode,
  getLocalReadFilter,
  clearActiveReadWeakSnapshot,
  clearPracticeSubsetExitState,
  tryHandlePracticeSubsetPopState,
  getActiveReadFilterTabs,
  initPracticeScrollTracker,
  launchPracticeMode,
  filterReadMode,
  filterQuizReview,
  syncCanonicalModeIcons,
  setPracticeMode,
  closePracticeModeSwitcher,
  buildQuestionCardDOM
} from "./js/practice.js";
import {
  openMissionBriefingModal,
  closeMissionBriefingModal
} from "./js/briefing.js";
import {
  sortStageSetEntries,
  orderStageItems,
  syncStageFilterControlsUI,
  closeStageSortSheet,
  toggleStageSearchByScope,
  clearDeskStageSearchByScope,
  filterStageSetsByScope,
  buildStageTopBarHtml,
  buildStageFilterBarHtml,
  buildCatalogSetCardHtml,
  closeThreeDotsMenu
} from "./js/stage-ui.js";
import {
  getHubSubjectSearchQuery,
  isLibraryExplorerVisible,
  refreshLibraryExplorerIfVisible,
  enableLibrarySelectionMode,
  teardownLibrarySelectionMode,
  cancelLibrarySelectionMode,
  renderMatrixCompilingState,
  closeSubjectActionMenu,
  getSubjectHubViewMode,
  clearHubSubjectSearch,
  openCustomMockModal,
  closeCustomMockModal,
  renderSubjectHubGrid,
  toggleMastheadSearch,
  closeMobileLibTopicStage,
  updateLibStageInPlace,
  toggleLibTopicSearch,
  returnToSubjectHub,
  renderTopicSets,
  launchSubjectMistakeMode,
  launchStarredBankMode
} from "./js/library.js";

let currentCandidate = null, catalogData = [], activeSubject = null, userAttemptHistory = [], userWeakQuestions = [], currentLang = "en";
let userPlaylists = [], userPlaylistItems = [], dailyPerf = { total_questions_attempted: 0, is_century_hit: false, streak_count: 0, id: null };

function getSystemPlaylist(name) {
  return (userPlaylists || []).find(p => p.playlist_name === name);
}
let selectedTestForPlaylist = null, activePlaylistMenuTarget = null, pendingDeleteTarget = null;
let librarySelectionMode = false, targetPlaylistForSelection = null;
let activeTest = null, testQuestions = [], practiceQuestions = [], currentIndex = 0, userResponses = {}, isExamFinished = false;
let alertEngineStarted = false;

// 🚀 RENDER LOCKS & DEBOUNCING FOR PLAYLIST / AUTH ENGINE
let isRenderingPlaylists = false;
let pendingPlaylistRender = false;
let isAuthSessionInitializing = false;
let activeDashboardPlaylistId = null;
let isMobilePlaylistStageOpen = false;
let animateNextMobileStageEntry = false;
let ytPlaylistFilter = "all";
let ytStageFilter = "all";
let ytStageSort = "default";
let ytStageSearchQuery = "";
let isYtStageSearchOpen = false;
let isTodayCompletedCollapsed = appStorage.get("today_completed_collapsed") === "true";
let activeLibTopicKey = null;
let isMobileLibTopicOpen = false;
let libStageSort = "default";
let libTopicSearchQuery = "";
let isLibTopicSearchOpen = false;
let pendingVerifyQuestionId = null;
let userStarredQuestions = [];
let userStarredQuestionIdSet = new Set();
let activeStarredChunkIndex = 0;
let activeStarredTopicFilter = "all";
const _questionHydrationCache = new Map();


// 📌 UNIFIED ACTIVE FOCUS PIN ENGINE (SUBJECTS, SUBTOPICS & SETS)
let pinnedState = { subjects: [], subtopics: [], sets: [] };

function normalizePinnedState(raw) {
  const obj = (raw && typeof raw === "object") ? raw : {};
  return {
    subjects: Array.from(new Set((Array.isArray(obj.subjects) ? obj.subjects : []).map(s => String(s).trim()).filter(Boolean))),
    subtopics: Array.from(new Set((Array.isArray(obj.subtopics) ? obj.subtopics : []).map(s => String(s).trim()).filter(Boolean))),
    sets: Array.from(new Set((Array.isArray(obj.sets) ? obj.sets : []).map(s => String(s).trim()).filter(Boolean)))
  };
}

function loadCandidatePinnedState() {
  const roll = currentCandidate?.roll_number || "default";
  const localUnified = appStorage.getJSON("pinned_state_" + roll, null);
  const legacySubjects = appStorage.getJSON("pinned_subjects_" + roll, []);
  const serverUnified = (currentCandidate?.pinned_state && typeof currentCandidate.pinned_state === "object")
    ? currentCandidate.pinned_state
    : null;

  const base = serverUnified || localUnified || { subjects: legacySubjects, subtopics: [], sets: [] };
  const normalized = normalizePinnedState(base);
  if (!normalized.subjects.length && Array.isArray(legacySubjects) && legacySubjects.length > 0) {
    normalized.subjects = Array.from(new Set(legacySubjects.map(s => String(s).trim()).filter(Boolean)));
  }

  pinnedState = normalized;
  appStorage.setJSON("pinned_state_" + roll, pinnedState);
  appStorage.setJSON("pinned_subjects_" + roll, pinnedState.subjects);
}

function saveCandidatePinnedState() {
  const roll = currentCandidate?.roll_number;
  if (!roll) return;
  pinnedState = normalizePinnedState(pinnedState);
  appStorage.setJSON("pinned_state_" + roll, pinnedState);
  appStorage.setJSON("pinned_subjects_" + roll, pinnedState.subjects);
  if (currentCandidate) currentCandidate.pinned_state = pinnedState;

  supabaseClient
    .from("students")
    .update({ pinned_state: pinnedState })
    .eq("roll_number", roll)
    .then(() => {})
    .catch(() => {});
}

function isSubjectPinned(subName) {
  return pinnedState.subjects.includes(String(subName || "").trim());
}

function makeSubtopicPinKey(subName, topicName) {
  return `${String(subName || "").trim()}::${String(topicName || "").trim()}`;
}

function isSubtopicPinned(subName, topicName) {
  return pinnedState.subtopics.includes(makeSubtopicPinKey(subName, topicName));
}

function isSetPinned(testId) {
  return pinnedState.sets.includes(String(testId));
}

function syncSubtopicPinVisualInPlace(subName, topicName, isNowPinned) {
  const explorerVisible = document.getElementById("setsExplorerStage")?.style.display === "block";
  if (!explorerVisible) return;

  const isSameSubject = (activeSubject || "").trim().toLowerCase() === subName.toLowerCase();
  if (!isSameSubject) return;

  const libStage = document.getElementById("ytLibStage");
  const libRailList = document.querySelector(".yt-lib-rail .yt-folder-list");
  if (!libStage || !libRailList) {
    renderTopicSets();
    return;
  }

  const heroTitle = (libStage.querySelector(".yt-stage-title")?.textContent || "").trim();
  const heroPinBtn = libStage.querySelector(".btn-hero-pin-topic");
  if (heroPinBtn && heroTitle.toLowerCase() === topicName.toLowerCase()) {
    heroPinBtn.classList.toggle("pinned", isNowPinned);
    heroPinBtn.innerHTML = isNowPinned ? getPinnedRedSvg(15, 1.3) : getPinOutlineSvg(14, false);
    heroPinBtn.title = isNowPinned ? "Unpin Subtopic" : "Pin Subtopic to Top & Home";
    heroPinBtn.setAttribute("aria-label", isNowPinned ? "Unpin Subtopic" : "Pin Subtopic");
    heroPinBtn.classList.remove("pin-just-toggled");
    void heroPinBtn.offsetWidth;
    heroPinBtn.classList.add("pin-just-toggled");
    heroPinBtn.blur();
    setTimeout(() => heroPinBtn.classList.remove("pin-just-toggled"), 350);
  }

  const encodedTarget = encodeURIComponent(topicName);
  const rows = Array.from(libRailList.querySelectorAll(".yt-folder-row[data-topic-enc]"));
  const topicRows = [];
  rows.forEach(row => {
    const enc = row.getAttribute("data-topic-enc");
    if (enc === "__vault__" || enc === "__starred__" || enc === "__notes__") return;
    topicRows.push(row);
    if (enc === encodedTarget) {
      const thumbCover = row.querySelector(".yt-thumb-cover");
      if (thumbCover) {
        const existingBadge = thumbCover.querySelector(".yt-thumb-pin-badge");
        if (isNowPinned && !existingBadge) {
          thumbCover.insertAdjacentHTML("afterbegin", `<span class="yt-thumb-pin-badge pin-badge-pop" title="Pinned to Top & Home">${getPinnedRedSvg(10, 1.3)}</span>`);
        } else if (!isNowPinned && existingBadge) {
          existingBadge.remove();
        }
      }
    }
  });

  if (topicRows.length > 1) {
    const sortedRows = [...topicRows].sort((a, b) => {
      const tA = decodeURIComponent(a.getAttribute("data-topic-enc") || "");
      const tB = decodeURIComponent(b.getAttribute("data-topic-enc") || "");
      const aPin = isSubtopicPinned(subName, tA);
      const bPin = isSubtopicPinned(subName, tB);
      if (aPin && !bPin) return -1;
      if (!aPin && bPin) return 1;
      return tA.localeCompare(tB, undefined, { numeric: true, sensitivity: "base" });
    });
    flipReorderElements(libRailList, topicRows, sortedRows, null);
  }
}

function syncSetPinVisualInPlace(testId, isNowPinned) {
  const tidStr = String(testId);

  document.querySelectorAll(`.set-tile[data-test-id="${tidStr}"]`).forEach(tile => {
    const thumb = tile.querySelector(".yt-media-thumb");
    if (thumb) {
      const existingBadge = thumb.querySelector(".yt-media-pin-badge");
      if (isNowPinned && !existingBadge) {
        thumb.insertAdjacentHTML("afterbegin", `<span class="yt-media-pin-badge pin-badge-pop" title="Pinned to Top">${getPinnedRedSvg(10, 1.3)}</span>`);
      } else if (!isNowPinned && existingBadge) {
        existingBadge.remove();
      }
    }

    const metaRow = tile.querySelector(".set-tile-meta");
    if (metaRow) {
      const existingTag = metaRow.querySelector(".set-meta-pin-tag");
      if (isNowPinned && !existingTag) {
        metaRow.insertAdjacentHTML("beforeend", `<span class="set-meta-pin-tag pin-badge-pop" title="Pinned to Top">${getPinnedRedSvg(11, 1.3)} Pinned</span>`);
      } else if (!isNowPinned && existingTag) {
        existingTag.remove();
      }
    }
  });

  // 1. Reorder Dashboard Playlist Stage Grid (+ Completed Today sub-grid) in-place
  const dashGrid = document.querySelector("#viewDashboard .yt-playlist-stage .yt-stage-grid");
  if (dashGrid) {
    const plItems = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(activeDashboardPlaylistId));
    const orderMap = new Map(plItems.map((it, idx) => [String(it.test_id), idx]));
    const reorderDashBucket = (bucketEl, insertBeforeEl) => {
      if (!bucketEl) return;
      const cards = Array.from(bucketEl.children).filter(el => el.nodeType === 1 && el.hasAttribute("data-test-id"));
      if (cards.length <= 1) return;
      const baseSorted = ytStageSort === "default"
        ? [...cards].sort((a, b) => (orderMap.get(a.getAttribute("data-test-id")) ?? 9999) - (orderMap.get(b.getAttribute("data-test-id")) ?? 9999))
        : sortStageSetEntries(cards, ytStageSort, el => el.getAttribute("data-test-id"));
      const finalSorted = [
        ...baseSorted.filter(el => isSetPinned(el.getAttribute("data-test-id"))),
        ...baseSorted.filter(el => !isSetPinned(el.getAttribute("data-test-id")))
      ];
      flipReorderElements(bucketEl, cards, finalSorted, insertBeforeEl);
    };

    const doneGroupEl = dashGrid.querySelector("#ytTodayDoneGroup");
    const anchorEl = doneGroupEl || dashGrid.querySelector(".btn-create-playlist-trigger") || null;
    reorderDashBucket(dashGrid, anchorEl);
    reorderDashBucket(doneGroupEl?.querySelector(".yt-completed-grid"), null);
  }


  // 2. Reorder Library Topic Stage Grid in-place (if mounted)
  const libGrid = document.querySelector("#ytLibStage .yt-stage-grid");
  if (libGrid) {
    const libCards = Array.from(libGrid.children).filter(el => el.nodeType === 1 && el.hasAttribute("data-test-id"));
    if (libCards.length > 1) {
      const baseSorted = libStageSort === "default"
        ? [...libCards].sort((a, b) => {
            const tA = getSetScoreMeta(a.getAttribute("data-test-id")).title;
            const tB = getSetScoreMeta(b.getAttribute("data-test-id")).title;
            return String(tA || "").localeCompare(String(tB || ""), undefined, { numeric: true, sensitivity: "base" });
          })
        : sortStageSetEntries(libCards, libStageSort, el => el.getAttribute("data-test-id"));
      const finalSorted = [
        ...baseSorted.filter(el => isSetPinned(el.getAttribute("data-test-id"))),
        ...baseSorted.filter(el => !isSetPinned(el.getAttribute("data-test-id")))
      ];
      flipReorderElements(libGrid, libCards, finalSorted, null);
    }
  }
}

window.togglePinSubtopic = function(subName, topicName) {
  const s = String(subName || activeSubject || "").trim();
  const t = String(topicName || "").trim();
  if (!s || !t) return;

  const key = makeSubtopicPinKey(s, t);
  const idx = pinnedState.subtopics.indexOf(key);
  let isNowPinned = false;
  if (idx > -1) {
    pinnedState.subtopics.splice(idx, 1);
    showSelectionToast(`Unpinned "${t}"`);
  } else {
    pinnedState.subtopics.unshift(key);
    isNowPinned = true;
    showSelectionToast(`📌 Pinned "${t}" to Top & Home`);
  }

  saveCandidatePinnedState();
  renderPinnedSubtopicsShelf();
  syncSubtopicPinVisualInPlace(s, t, isNowPinned);
};

window.togglePinSet = function(testId, silent = false) {
  const tidStr = String(testId);
  const idx = pinnedState.sets.indexOf(tidStr);
  const meta = getSetScoreMeta(testId);
  const title = meta?.title || "Set";
  let isNowPinned = false;

  if (idx > -1) {
    pinnedState.sets.splice(idx, 1);
    if (!silent) showSelectionToast(`Unpinned "${title}"`);
  } else {
    pinnedState.sets.unshift(tidStr);
    isNowPinned = true;
    if (!silent) showSelectionToast(`📌 Pinned "${title}" to Top`);
  }

  saveCandidatePinnedState();
  syncSetPinVisualInPlace(testId, isNowPinned);
};

// 🚀 CHUNK & SHUFFLE STATE (DEFAULT: OFF)
let activeMistakeChunkIndex = 0;
let isShuffleEnabled = false;


// 🚀 IN-MEMORY CACHE & O(1) INDEXES (PREVENTS DUPLICATE RPC & LINEAR SCANS)
let cachedBoosterPool = null;
let cachedBoosterKey = "";
let catalogMap = new Map();
let catalogBySubjectMap = new Map();
let catalogByTopicMap = new Map();
let sortedCatalogSubjects = [];
let attemptsByTestMap = new Map();
let bestScoreByTestMap = new Map();
let attemptedTodayTestIdSet = new Set();
let attemptedTodayDateKey = "";
let _attemptHistoryPromise = null;
let _lastAttemptFetchTime = 0;


function isSetAttemptedToday(testId) {
  const todayStr = getLocalDateString();
  if (attemptedTodayDateKey !== todayStr) {
    const freshSet = new Set();
    (userAttemptHistory || []).forEach(att => {
      if (Number(att.test_id) > 0 && getAttemptLocalDate(att.attempt_date) === todayStr) {
        freshSet.add(String(att.test_id));
      }
    });
    attemptedTodayTestIdSet = freshSet;
    attemptedTodayDateKey = todayStr;
  }
  return attemptedTodayTestIdSet.has(String(testId));
}

function rebuildDataIndexes() {

  const byId = new Map();
  const bySubject = new Map();
  const byTopic = new Map();
  const subjectDisplayMap = new Map();

  (catalogData || []).forEach(item => {
    const tid = String(item.test_id);
    byId.set(tid, item);

    const subDisplay = (item.subject || "General Studies").trim();
    const subKey = subDisplay.toLowerCase();
    if (!subjectDisplayMap.has(subKey)) subjectDisplayMap.set(subKey, subDisplay);
    if (!bySubject.has(subKey)) bySubject.set(subKey, []);
    bySubject.get(subKey).push(item);

    const topicKey = `${subKey}::${(item.topic || "Core Practice").trim().toLowerCase()}`;
    if (!byTopic.has(topicKey)) byTopic.set(topicKey, []);
    byTopic.get(topicKey).push(item);
  });

  catalogMap = byId;
  catalogBySubjectMap = bySubject;
  catalogByTopicMap = byTopic;
  sortedCatalogSubjects = Array.from(subjectDisplayMap.values())
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

  const todayStr = getLocalDateString();
  const grouped = new Map();
  const bestScores = new Map();
  const todaySet = new Set();
  (userAttemptHistory || []).forEach(att => {
    const tid = String(att.test_id);
    if (!grouped.has(tid)) grouped.set(tid, []);
    grouped.get(tid).push(att);
    const sc = parseFloat(att.score) || 0;
    const prevBest = bestScores.get(tid);
    if (prevBest === undefined || sc > prevBest) bestScores.set(tid, sc);
    if (Number(att.test_id) > 0 && getAttemptLocalDate(att.attempt_date) === todayStr) {
      todaySet.add(tid);
    }
  });
  attemptsByTestMap = grouped;
  bestScoreByTestMap = bestScores;
  attemptedTodayTestIdSet = todaySet;
  attemptedTodayDateKey = todayStr;
}

 
let isExitingApp = false;

// 🔥 SHARED PRACTICE & WEAK-SNAPSHOT STATE
let currentPracticeContext = null;
let localQuizState = { answers: {}, isFinished: false, filter: "all" };
let practiceFullQuestions = [];
let activePracticeSubset = null;
let practiceBaseMetaSub = "";
const lastAttemptWeakCache = new Map();

function normalizeWeakSnapshot(raw) {
  if (!raw || typeof raw !== "object") return null;
  const wArr = Array.isArray(raw.w) ? raw.w.map(String).filter(Boolean) : [];
  const sArr = Array.isArray(raw.s) ? raw.s.map(String).filter(Boolean) : [];
  const mArr = Array.isArray(raw.m) ? raw.m.map(String).filter(Boolean) : [];
  if (!wArr.length && !sArr.length && !mArr.length) return null;
  return { wrongSet: new Set(wArr), skippedSet: new Set(sArr), markedSet: new Set(mArr) };
}

async function fetchLatestWeakSnapshot(testId) {

  const numId = Number(testId);
  if (!(numId > 0) || !currentCandidate?.roll_number) return null;
  const tidStr = String(numId);

  if (lastAttemptWeakCache.has(tidStr)) return lastAttemptWeakCache.get(tidStr);
  if (_lastAttemptFetchTime > 0 && !(attemptsByTestMap.get(tidStr)?.length)) {
    lastAttemptWeakCache.set(tidStr, null);
    return null;
  }

  try {
    const { data, error } = await supabaseClient
      .from("test_attempts")
      .select("weak_snapshot")
      .eq("student_roll", currentCandidate.roll_number)
      .eq("test_id", numId)
      .order("attempt_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return null;
    const normalized = normalizeWeakSnapshot(data?.weak_snapshot);
    lastAttemptWeakCache.set(tidStr, normalized);
    return normalized;
  } catch (e) {
    return null;
  }
}
let flashcardDeck = [];


window.toggleShuffleSetting = function(val) {
  isShuffleEnabled = !!val;
};

if ("serviceWorker" in navigator) { 
  window.addEventListener("load", () => { 
    navigator.serviceWorker.register("./service-worker.js").catch(err => console.error("SW Error:", err)); 
  }); 
}


function getLocalizedText(obj) {
  const parsed = resolveBilingualField(obj);
  let text = "";
  if (typeof parsed === "object" && parsed !== null) { 
    // 🚀 FIX: parsed.text को सपोर्ट दिया गया ताकि नया JSONB format खाली न हो
    const englishText = parsed.en || parsed.text || "";
    if (currentLang === "hi") { 
      text = parsed.hi ? parsed.hi : (englishText ? `${englishText}\n\n*(यह सामग्री अभी हिंदी में उपलब्ध नहीं है)*` : ""); 
    } else { 
      text = englishText || parsed.hi || ""; 
    } 
  } else { 
    text = String(parsed || ""); 
  } 
  return typeof text === "string" ? text.replace(/\\n/g, "\n") : String(text || "");
}

function formatExplanation(exp) {
  if (!exp) return "Yet to add explanation";
  const parsed = resolveBilingualField(exp);
  let text = "";
  if (typeof parsed === "object" && parsed !== null) { 
    // 🚀 FIX: parsed.text को भी चेक करें
    text = currentLang === "hi" 
      ? (parsed.hi || parsed.text || parsed.en || "") 
      : (parsed.en || parsed.text || parsed.hi || ""); 
  } else { 
    text = String(parsed || "").trim(); 
  } 
  text = String(text || "").trim(); 
  if (!text || text === '{"en":""}' || text === '{"hi":""}' || text === '{"text":""}' || text === '{"en":"","hi":""}' || text === 'null' || text === 'undefined') { 
    return "Yet to add explanation"; 
  } 
  return text.replace(/\\n/g, "\n");
}

function initPlaylistSwipeGestures() {
  let startX = 0, startY = 0;
  let activeWrapper = null, activeTile = null, activeBackdrop = null;
  let currentTranslateX = 0;
  let isHorizontalGesture = null;
  let hasHapticTriggered = false;

  document.addEventListener("touchstart", (e) => {
    const wrapper = e.target.closest(".swipe-item-wrapper");
    if (!wrapper) {
      document.querySelectorAll(".swipe-item-wrapper").forEach(w => {
        const t = w.querySelector(".set-tile");
        if (t && t.style.transform && t.style.transform !== "translateX(0px)") {
          t.style.transition = "transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)";
          t.style.transform = "translateX(0px)";
          setTimeout(() => w.classList.remove("is-swiping"), 230);
        } else {
          w.classList.remove("is-swiping");
        }
      });
      return;
    }

    if (e.target.closest("button")) return;

    const tile = wrapper.querySelector(".set-tile");
    const backdrop = wrapper.querySelector(".swipe-action-backdrop");
    if (!tile) return;

    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    currentTranslateX = 0;

    activeWrapper = wrapper;
    activeTile = tile;
    activeBackdrop = backdrop;
    isHorizontalGesture = null;
    hasHapticTriggered = false;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!activeWrapper || !activeTile) return;

    const touchX = e.touches[0].clientX;
    const touchY = e.touches[0].clientY;
    const diffX = touchX - startX;
    const diffY = touchY - startY;
    const absX = Math.abs(diffX);
    const absY = Math.abs(diffY);

    if (isHorizontalGesture === null) {
      if (absX > 10 && absX > absY * 1.35) {
        isHorizontalGesture = true;
      } else if (absY > 8 && absY >= absX) {
        isHorizontalGesture = false;
      }
    }

    if (!isHorizontalGesture) return;

    if (e.cancelable) {
      e.preventDefault();
    }

    if (diffX <= 0) {
      currentTranslateX = diffX;
      activeWrapper.classList.toggle("is-swiping", diffX < -4);
      activeTile.style.transition = "none";
      activeTile.style.transform = `translateX(${currentTranslateX}px)`;

      const wrapperWidth = activeWrapper.offsetWidth || 300;
      const isPastThreshold = Math.abs(currentTranslateX) > (wrapperWidth * 0.45);

      if (activeBackdrop) {
        activeBackdrop.classList.toggle("is-active-threshold", isPastThreshold);
      }

      // Haptic tick upon crossing commit threshold
      if (isPastThreshold && !hasHapticTriggered) {
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          try { navigator.vibrate(15); } catch(err) {}
        }
        hasHapticTriggered = true;
      } else if (!isPastThreshold && hasHapticTriggered) {
        hasHapticTriggered = false;
      }
    }
  }, { passive: false });

  const endGesture = () => {
    if (!activeWrapper || !activeTile) return;

    const wrapper = activeWrapper;
    const tile = activeTile;
    const backdrop = activeBackdrop;
    const wrapperWidth = wrapper.offsetWidth || 300;
    const shouldCommit = isHorizontalGesture && (Math.abs(currentTranslateX) > (wrapperWidth * 0.45));

    activeWrapper = null;
    activeTile = null;
    activeBackdrop = null;
    isHorizontalGesture = null;

    if (shouldCommit) {
      // 🚀 Threshold cross hone par card wahin ke wahin turant gayab ho jayega (No left sliding out)
      const pId = wrapper.getAttribute("data-playlist-id");
      const testId = wrapper.getAttribute("data-test-id");
      const pName = wrapper.closest("[data-playlist-name]")?.getAttribute("data-playlist-name") || "Playlist";

      window.executeSwipeRemove(pId, testId, pName, wrapper);

    } else {
      // Safe snap back
      tile.style.transition = "transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)";
      tile.style.transform = "translateX(0px)";
      if (backdrop) backdrop.classList.remove("is-active-threshold");
      setTimeout(() => {
        if (!tile.style.transform || tile.style.transform === "translateX(0px)") {
          wrapper.classList.remove("is-swiping");
        }
      }, 230);
    }
  };

  document.addEventListener("touchend", endGesture, { passive: true });
  document.addEventListener("touchcancel", endGesture, { passive: true });
}

function initGlobalLongPress() {
  let lpTimer = null;
  let suppressTimer = null;
  let startX = 0, startY = 0;
  let suppressNextClick = false;
  let activeKind = null; // "question" | "card"

  const clearLp = () => {
    if (lpTimer) {
      clearTimeout(lpTimer);
      lpTimer = null;
    }
  };

  const releaseSuppress = (delayMs) => {
    clearLp();
    if (!suppressNextClick) return;
    if (suppressTimer) clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => {
      suppressNextClick = false;
      suppressTimer = null;
    }, delayMs);
  };

  const handlePressStart = (clientX, clientY, target, isMouse = false) => {
    if (!target) return;
    clearLp();
    activeKind = null;

    // 1. Question Card Long-Press (Touch + Desktop Mouse) -> Note & Flag Quick Pill
    if (!target.closest("button, input, textarea, select, .sol-personal-note, #questionQuickActionPill")) {
      const qCard = target.closest(".solution-card");
      const match = qCard ? /^(read|quiz|review)Card_(\d+)$/.exec(qCard.id || "") : null;
      if (match) {
        const mode = match[1];
        const idx = Number(match[2]);
        startX = clientX;
        startY = clientY;
        activeKind = "question";
        lpTimer = setTimeout(() => {
          lpTimer = null;
          suppressNextClick = true;
          if (typeof navigator !== "undefined" && navigator.vibrate) {
            try { navigator.vibrate(3); } catch (err) {}
          }
          qCard.classList.add("q-card-lp-pulse");
          setTimeout(() => qCard.classList.remove("q-card-lp-pulse"), 240);
          openQuestionQuickActionPill(mode, idx, startX, startY);
        }, 420);
        return;
      }
    }

    // 2. Set Card & Sub-Topic Row Long-Press (Touch Only) -> Pin / Unpin
    if (isMouse || target.closest("button, .swipe-action-backdrop")) return;

    let pinAction = null;
    const tile = target.closest(".set-tile[data-test-id]");
    if (tile) {
      const tid = tile.getAttribute("data-test-id");
      if (tid && Number(tid) > 0) pinAction = () => window.togglePinSet(tid);
    } else {
      const topicRow = target.closest(".yt-lib-rail .yt-folder-row[data-topic-enc]");
      const encoded = topicRow?.getAttribute("data-topic-enc");
      if (encoded && encoded !== "__vault__" && encoded !== "__starred__" && encoded !== "__notes__" && activeSubject) {
        const topicName = decodeURIComponent(encoded);
        pinAction = () => window.togglePinSubtopic(activeSubject, topicName);
      }
    }

    if (!pinAction) return;

    startX = clientX;
    startY = clientY;
    activeKind = "card";
    lpTimer = setTimeout(() => {
      lpTimer = null;
      suppressNextClick = true;
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        try { navigator.vibrate(18); } catch (err) {}
      }
      pinAction();
    }, 460);
  };

  const dismissPillIfOutside = (e) => {
    if (!e.target.closest("#questionQuickActionPill")) {
      closeQuestionQuickActionPill();
    }
  };

  document.addEventListener("touchstart", (e) => {
    dismissPillIfOutside(e);
    if (e.touches.length !== 1) return clearLp();
    handlePressStart(e.touches[0].clientX, e.touches[0].clientY, e.target, false);
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!lpTimer || !e.touches.length) return;
    if (Math.abs(e.touches[0].clientX - startX) > 10 || Math.abs(e.touches[0].clientY - startY) > 10) clearLp();
  }, { passive: true });

  const onTouchEnd = () => releaseSuppress(activeKind === "question" ? 120 : 450);
  document.addEventListener("touchend", onTouchEnd, { passive: true });
  document.addEventListener("touchcancel", onTouchEnd, { passive: true });

  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    dismissPillIfOutside(e);
    handlePressStart(e.clientX, e.clientY, e.target, true);
  }, { passive: true });

  document.addEventListener("mousemove", (e) => {
    if (!lpTimer) return;
    if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) clearLp();
  }, { passive: true });

  document.addEventListener("mouseup", () => releaseSuppress(120), { passive: true });

  document.getElementById("practiceContainer")?.addEventListener("scroll", closeQuestionQuickActionPill, { passive: true });
  document.getElementById("solutionsContainer")?.addEventListener("scroll", closeQuestionQuickActionPill, { passive: true });

  document.addEventListener("click", (e) => {
    if (e.target.closest("#questionQuickActionPill")) {
      suppressNextClick = false;
      return;
    }
    if (suppressNextClick) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClick = false;
    }
  }, true);
}


// 🪄 LONG-PRESS FLOATING QUICK ACTION PILL (NOTE & FLAG IN READ / QUIZ / SOLUTIONS)
let _qPillDismissTimer = null;

window.closeQuestionQuickActionPill = function() {
  const pill = document.getElementById("questionQuickActionPill");
  if (!pill) return false;
  const wasOpen = pill.classList.contains("show") || pill.style.display === "inline-flex";
  pill.classList.remove("show");
  pill.style.pointerEvents = "none";
  if (_qPillDismissTimer) {
    clearTimeout(_qPillDismissTimer);
    _qPillDismissTimer = null;
  }
  setTimeout(() => {
    if (!pill.classList.contains("show")) pill.style.display = "none";
  }, 180);
  return wasOpen;
};

window.triggerQuickPillAction = function(actionType, mode, idx, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  closeQuestionQuickActionPill();
  if (actionType === "note") {
    openQuestionNoteSheet(mode, idx);
  } else if (actionType === "flag") {
    openQuestionFlagSheet(mode, idx);
  }
};

function openQuestionQuickActionPill(mode, idx, clientX, clientY) {
  const q = mode === "review" ? testQuestions[idx] : practiceQuestions[idx];
  if (!q || !q.id) return;

  const hasNote = Boolean(getQuestionNote(q.id));
  const isFlagged = isQuestionFlagged(q.id);

  let pill = document.getElementById("questionQuickActionPill");
  if (!pill) {
    pill = document.createElement("div");
    pill.id = "questionQuickActionPill";
    pill.className = "q-quick-action-pill";
    document.body.appendChild(pill);
  }

  pill.innerHTML = `
    <button type="button" class="q-pill-btn ${hasNote ? "is-note-active" : ""}" onclick="triggerQuickPillAction('note', '${mode}', ${idx}, event)">
      ${noteIconSvg}
      <span>${hasNote ? "Edit Note" : "Add Note"}</span>
    </button>
    <span class="q-pill-divider"></span>
    <button type="button" class="q-pill-btn ${isFlagged ? "is-flag-active" : ""}" onclick="triggerQuickPillAction('flag', '${mode}', ${idx}, event)">
      ${flagIconSvg}
      <span>${isFlagged ? "Flagged" : "Flag"}</span>
    </button>
  `;

  pill.classList.remove("show");
  pill.style.pointerEvents = "";
  pill.style.display = "inline-flex";
  pill.style.left = "0px";
  pill.style.top = "0px";

  const pillW = pill.offsetWidth || 210;
  const pillH = pill.offsetHeight || 44;
  const halfW = (pillW / 2) + 12;
  const safeX = Math.max(halfW, Math.min(window.innerWidth - halfW, clientX));
  const topAbove = clientY - pillH - 22;
  const safeY = topAbove >= 14
    ? topAbove
    : Math.min(window.innerHeight - pillH - 14, clientY + 24);

  pill.style.left = `${safeX}px`;
  pill.style.top = `${safeY}px`;

  requestAnimationFrame(() => {
    pill.style.pointerEvents = "auto";
    pill.classList.add("show");
  });

  if (_qPillDismissTimer) clearTimeout(_qPillDismissTimer);
  _qPillDismissTimer = setTimeout(() => {
    closeQuestionQuickActionPill();
  }, 4500);
}

function initCardDoubleTapStar() {
  ["practiceContainer", "solutionsContainer"].forEach(containerId => {
    const el = document.getElementById(containerId);
    if (!el || el.dataset.dtapBound) return;
    el.dataset.dtapBound = "1";

    let lastCardId = "";
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    el.addEventListener("touchend", (e) => {
      if (window.innerWidth > 768) return;
      if (e.touches.length > 0 || e.changedTouches.length !== 1) return;
      if (e.target.closest("button, .sol-personal-note")) return;

      const card = e.target.closest(".solution-card");
      const match = card ? /^(read|quiz|review)Card_(\d+)$/.exec(card.id || "") : null;
      if (!match) return;

      const mode = match[1];
      const idx = Number(match[2]);
      const isQuizUnanswered = mode === "quiz" && localQuizState.answers?.[idx] === undefined && !localQuizState.isFinished;
      if (isQuizUnanswered && e.target.closest(`#quizOpts_${idx}`)) return;

      const touch = e.changedTouches[0];
      const now = Date.now();
      const dt = now - lastTapTime;
      const dx = Math.abs(touch.clientX - lastTapX);
      const dy = Math.abs(touch.clientY - lastTapY);

      if (card.id === lastCardId && dt > 0 && dt < 320 && dx < 28 && dy < 28) {
        lastTapTime = 0;
        lastCardId = "";
        if (e.cancelable) e.preventDefault();
        window.toggleQuestionStar(mode, idx, true);
      } else {
        lastCardId = card.id;
        lastTapTime = now;
        lastTapX = touch.clientX;
        lastTapY = touch.clientY;
      }
    }, { passive: false });
  });
}

window.addEventListener("DOMContentLoaded", () => {

  document.documentElement.style.overscrollBehaviorY = 'none'; 
  document.body.style.overscrollBehaviorY = 'none';

  // 🚀 0ms SYNCHRONOUS PWA EXIT GATE (Fixes instant cold-swipe closing)
  const hasAuthHash = /access_token=|refresh_token=|type=recovery|error=/.test(window.location.hash);
  if (!hasAuthHash && (!history.state || history.state.page !== 'dashboard')) {
    history.replaceState({ page: 'exit-gate' }, '', window.location.pathname);
    history.pushState({ page: 'dashboard', view: 'viewDashboard' }, '', '#viewDashboard');
  }

  bindState({
    currentCandidate: { get: () => currentCandidate, set: (v) => { currentCandidate = v; }, enumerable: true, configurable: true },
    activeSubject: { get: () => activeSubject, set: (v) => { activeSubject = v; }, enumerable: true, configurable: true },
    activeLibTopicKey: { get: () => activeLibTopicKey, set: (v) => { activeLibTopicKey = v; }, enumerable: true, configurable: true },
    libraryHubDirty: { get: () => libraryHubDirty, set: (v) => { libraryHubDirty = v; }, enumerable: true, configurable: true },
    libraryExplorerDirty: { get: () => libraryExplorerDirty, set: (v) => { libraryExplorerDirty = v; }, enumerable: true, configurable: true },
    isMobilePlaylistStageOpen: { get: () => isMobilePlaylistStageOpen, set: (v) => { isMobilePlaylistStageOpen = v; }, enumerable: true, configurable: true },
    isMobileLibTopicOpen: { get: () => isMobileLibTopicOpen, set: (v) => { isMobileLibTopicOpen = v; }, enumerable: true, configurable: true },
    activeDashboardPlaylistId: { get: () => activeDashboardPlaylistId, set: (v) => { activeDashboardPlaylistId = v; }, enumerable: true, configurable: true },
    ytStageSort: { get: () => ytStageSort, set: (v) => { ytStageSort = v; }, enumerable: true, configurable: true },
    libStageSort: { get: () => libStageSort, set: (v) => { libStageSort = v; }, enumerable: true, configurable: true },
    ytStageSearchQuery: { get: () => ytStageSearchQuery, set: (v) => { ytStageSearchQuery = v; }, enumerable: true, configurable: true },
    isYtStageSearchOpen: { get: () => isYtStageSearchOpen, set: (v) => { isYtStageSearchOpen = v; }, enumerable: true, configurable: true },
    libTopicSearchQuery: { get: () => libTopicSearchQuery, set: (v) => { libTopicSearchQuery = v; }, enumerable: true, configurable: true },
    isLibTopicSearchOpen: { get: () => isLibTopicSearchOpen, set: (v) => { isLibTopicSearchOpen = v; }, enumerable: true, configurable: true },
    isTodayCompletedCollapsed: { get: () => isTodayCompletedCollapsed, set: (v) => { isTodayCompletedCollapsed = v; }, enumerable: true, configurable: true },
    librarySelectionMode: { get: () => librarySelectionMode, set: (v) => { librarySelectionMode = v; }, enumerable: true, configurable: true },
    targetPlaylistForSelection: { get: () => targetPlaylistForSelection, set: (v) => { targetPlaylistForSelection = v; }, enumerable: true, configurable: true },
    pinnedState: { get: () => pinnedState, set: (v) => { pinnedState = v; }, enumerable: true, configurable: true },
    userPlaylistItems: { get: () => userPlaylistItems, set: (v) => { userPlaylistItems = v; }, enumerable: true, configurable: true },
    activeMistakeChunkIndex: { get: () => activeMistakeChunkIndex, set: (v) => { activeMistakeChunkIndex = v; }, enumerable: true, configurable: true },
    activeStarredChunkIndex: { get: () => activeStarredChunkIndex, set: (v) => { activeStarredChunkIndex = v; }, enumerable: true, configurable: true },
    activeStarredTopicFilter: { get: () => activeStarredTopicFilter, set: (v) => { activeStarredTopicFilter = v; }, enumerable: true, configurable: true },
    localQuizState: { get: () => localQuizState, set: (v) => { localQuizState = v; }, enumerable: true, configurable: true },
    catalogData: { get: () => catalogData, set: (v) => { catalogData = v; }, enumerable: true, configurable: true },
    catalogMap: { get: () => catalogMap, set: (v) => { catalogMap = v; }, enumerable: true, configurable: true },
    catalogBySubjectMap: { get: () => catalogBySubjectMap, set: (v) => { catalogBySubjectMap = v; }, enumerable: true, configurable: true },
    catalogByTopicMap: { get: () => catalogByTopicMap, set: (v) => { catalogByTopicMap = v; }, enumerable: true, configurable: true },
    userAttemptHistory: { get: () => userAttemptHistory, set: (v) => { userAttemptHistory = v; }, enumerable: true, configurable: true },
    userWeakQuestions: { get: () => userWeakQuestions, set: (v) => { userWeakQuestions = v; }, enumerable: true, configurable: true },
    userStarredQuestions: { get: () => userStarredQuestions, set: (v) => { userStarredQuestions = v; }, enumerable: true, configurable: true },
    userStarredQuestionIdSet: { get: () => userStarredQuestionIdSet, set: (v) => { userStarredQuestionIdSet = v; }, enumerable: true, configurable: true },
    dailyPerf: { get: () => dailyPerf, set: (v) => { dailyPerf = v; }, enumerable: true, configurable: true },
    cachedBoosterPool: { get: () => cachedBoosterPool, set: (v) => { cachedBoosterPool = v; }, enumerable: true, configurable: true },
    lastAttemptWeakCache: { get: () => lastAttemptWeakCache, enumerable: true, configurable: true },
    _questionHydrationCache: { get: () => _questionHydrationCache, enumerable: true, configurable: true },
    activeTest: { get: () => activeTest, set: (v) => { activeTest = v; }, enumerable: true, configurable: true },
    currentIndex: { get: () => currentIndex, set: (v) => { currentIndex = v; }, enumerable: true, configurable: true },
    userResponses: { get: () => userResponses, set: (v) => { userResponses = v; }, enumerable: true, configurable: true },
    isExamFinished: { get: () => isExamFinished, set: (v) => { isExamFinished = v; }, enumerable: true, configurable: true },
    isShuffleEnabled: { get: () => isShuffleEnabled, set: (v) => { isShuffleEnabled = v; }, enumerable: true, configurable: true },
    flashcardDeck: { get: () => flashcardDeck, set: (v) => { flashcardDeck = v; }, enumerable: true, configurable: true },
    testQuestions: { get: () => testQuestions, set: (v) => { testQuestions = v; }, enumerable: true, configurable: true },
    practiceQuestions: { get: () => practiceQuestions, set: (v) => { practiceQuestions = v; }, enumerable: true, configurable: true },
    practiceFullQuestions: { get: () => practiceFullQuestions, set: (v) => { practiceFullQuestions = v; }, enumerable: true, configurable: true },
    practiceBaseMetaSub: { get: () => practiceBaseMetaSub, set: (v) => { practiceBaseMetaSub = v; }, enumerable: true, configurable: true },
    activePracticeSubset: { get: () => activePracticeSubset, set: (v) => { activePracticeSubset = v; }, enumerable: true, configurable: true },
    currentPracticeContext: { get: () => currentPracticeContext, set: (v) => { currentPracticeContext = v; }, enumerable: true, configurable: true },
    pendingVerifyQuestionId: { get: () => pendingVerifyQuestionId, set: (v) => { pendingVerifyQuestionId = v; }, enumerable: true, configurable: true }
  });
  registerActions({
    syncAttemptHistory,
    updateHeaderBadges,
    getSortedCatalogSubjects,
    getSetScoreMeta,
    hydrateStarredQuestionIds,
    mountExamSession,
    setSprintTimerSetting,
    showAppNoticeModal: (...args) => window.showAppNoticeModal(...args),
    showSelectionToast: (...args) => window.showSelectionToast(...args),
    getLocalizedText,
    resolveQuestionOriginMeta,
    openBottomSheetDrawer,
    showBottomSheetDrawer,
    closeBottomSheetDrawer,
    toggleModalDOM,
    copyTextToClipboardSafe,
    launchPracticeMode,
    switchView: (...args) => window.switchView(...args),
    setPracticeMode,
    isLibraryExplorerVisible,
    refreshLibraryExplorerIfVisible,
    renderTopicSets,
    closeThreeDotsMenu,
    closePlaylistActionMenu: () => window.closePlaylistActionMenu(),
    closeSubjectActionMenu,
    updateBottomNav: (btn) => window.updateBottomNav(btn),
    autoExpandPlaylistCard,
    isSubjectPinned,
    isSubtopicPinned,
    makeSubtopicPinKey,
    togglePinSubtopic: (...args) => window.togglePinSubtopic(...args),
    saveCandidatePinnedState,
    compileMasteryBoosterPool,
    getSubjectMistakeTelemetry,
    getStarredTelemetry,
    isSetAttemptedToday,
    getSystemPlaylist,
    updateLibStageInPlace,
    updateDashboardStageInPlace,
    openPlaylistBottomSheet: (...args) => window.openPlaylistBottomSheet(...args),
    executeSwipeRemove: (...args) => window.executeSwipeRemove(...args),
    openAnchoredPopupMenu,
    closeAnchoredPopupMenu,
    closeAllOverlaysAndPopups,
    renderViewDOM,
    recordSetHistory: (...args) => window.recordSetHistory(...args),
    isQuestionStarred,
    normalizeWeakSnapshot,
    fetchLatestWeakSnapshot,
    formatExplanation,
    toggleShuffleSetting: (val) => window.toggleShuffleSetting(val),
    launchBoosterMode: (...args) => window.launchBoosterMode(...args),
    launchSubjectMistakeMode,
    launchStarredBankMode,
    openCustomMockModal,
    rebuildDataIndexes,
    isSetPinned,
    togglePinSet: (...args) => window.togglePinSet(...args),
    syncMistakeBank,
    renderRecentHistoryShelf,
    renderHomePlaylists,
    fetchPlaylistsAndCheckRollover,
    fetchStudentAnalytics,
    buildQuestionCardDOM
  });

  setupAppEvents();
  initAuthSessionWatcher();
  setupMobileExamGestures();
  setupMobileFilterSwipeGestures();
  initBottomSheetSwipeDismiss();
  initPlaylistSwipeGestures();
  initGlobalLongPress();
  initCardDoubleTapStar();
  syncCanonicalModeIcons();
  initPracticeScrollTracker();


  let _resizeNavTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(_resizeNavTimer);
    _resizeNavTimer = setTimeout(() => {
      const bottomNav = document.getElementById('mobileBottomNav');
      if (!bottomNav) return;
      const activeView = Array.from(document.querySelectorAll('.view-screen')).find(v => v.style.display === 'flex')?.id;
      if (librarySelectionMode || document.body.classList.contains("staging-active")) {
        bottomNav.style.setProperty("display", "none", "important");
        bottomNav.classList.add("nav-hidden");
      } else if (window.innerWidth <= 768 && MAIN_TABS.includes(activeView)) {
        bottomNav.style.setProperty("display", "flex", "important");
        bottomNav.classList.remove("nav-hidden");
      } else {
        bottomNav.style.setProperty("display", "none", "important");
        bottomNav.classList.add("nav-hidden");
      }
    }, 120);
  });
});

function updateDesktopNav(viewId) {
  document.querySelectorAll('.desk-nav-btn').forEach(btn => {
    btn.classList.remove('active');
    const id = btn.id || "";
    if (viewId === 'viewDashboard' && id.startsWith('deskNavHome')) btn.classList.add('active');
    if (viewId === 'viewLibrary' && id.startsWith('deskNavLib')) btn.classList.add('active');
    if (viewId === 'viewAnalytics' && id.startsWith('deskNavStats')) btn.classList.add('active');
    if (viewId === 'viewProfile' && id.startsWith('deskNavProfile')) btn.classList.add('active');
  });
}

// 🚀 INSTANT 0ms HEADER TELEMETRY SYNC (STREAK + ACCURACY TOGETHER)
function updateHeaderBadges(streakOverride = null, accOverride = null) {
  const isMobile = window.innerWidth <= 768;
  const roll = currentCandidate?.roll_number;

  // 1. Streak Sync
  const streak = streakOverride !== null ? streakOverride : (dailyPerf?.streak_count || 0);
  const streakText = streak + (isMobile ? "" : " Days");
  ['headerStreakCount', 'headerStreakCount_lib', 'headerStreakCount_stats', 'headerStreakCount_prof'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.innerText !== streakText) el.innerText = streakText;
  });

  // 2. Accuracy Sync (Live Override or 0ms Cache)
  const resolvedAcc = accOverride !== null ? accOverride : (roll ? appStorage.get("cache_accuracy_" + roll) : null);
  const accText = resolvedAcc !== null ? resolvedAcc + "%" : "--%";
  ['headerAccuracyCount', 'headerAccuracyCount_lib', 'headerAccuracyCount_stats', 'headerAccuracyCount_prof'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.innerText !== accText) el.innerText = accText;
  });
}


// 🚀 UNIVERSAL MODAL DOM TOGGLE HELPER
function toggleModalDOM(modalId, isOpen, displayType = "flex") {
  const el = document.getElementById(modalId);
  if (!el) return false;
  if (isOpen) {
    el.style.setProperty("display", displayType, "important");
    el.style.pointerEvents = "auto";
  } else {
    el.style.setProperty("display", "none", "important");
    el.style.pointerEvents = "none";
  }
  return true;
}

// 🚀 UNIFIED & LOOP-BASED OVERLAY DISMISSAL (ZERO REDUNDANCY)
function closeAllOverlaysAndPopups() {
  let closedSomething = false;

  const isVisible = (id) => {
    const el = document.getElementById(id);
    if (!el) return false;
    return el.style.display === 'flex' || el.style.display === 'block' || el.classList.contains('open');
  };

  // Declarative Overlay Registry
const OVERLAYS = [
    { id: 'threeDotsMenuOverlay', action: closeThreeDotsMenu },
    { id: 'playlistActionMenuOverlay', action: closePlaylistActionMenu },
    { id: 'subjectActionMenuOverlay', action: closeSubjectActionMenu },
    { id: 'noteActionMenuOverlay', action: closeNoteActionMenu },
    { id: 'playlistBottomSheetOverlay', action: closePlaylistBottomSheet },
    { id: 'missionBriefingModal', action: closeMissionBriefingModal },
    { id: 'appNoticeModal', action: closeAppNoticeModal },
    { id: 'createPlaylistModal', action: closeCreatePlaylistModal },
    { id: 'editPlaylistModal', action: closeEditPlaylistModal },
    { id: 'deletePlaylistConfirmModal', action: closeDeletePlaylistModal },
    { id: 'abortExamModal', action: closeAbortExamModal },
    { id: 'practiceModeSwitcherSheet', action: closePracticeModeSwitcher },
    { id: 'stageSortBottomSheetOverlay', action: closeStageSortSheet },
    { id: 'questionFlagBottomSheetOverlay', action: closeQuestionFlagSheet },
    { id: 'questionNoteBottomSheetOverlay', action: closeQuestionNoteSheet },
    { id: 'auditQueueModal', action: closeAuditQueueModal },
    { id: 'customMockModal', action: closeCustomMockModal }
  ];

  for (const item of OVERLAYS) {
    if (isVisible(item.id)) {
      item.action();
      closedSomething = true;
    }
  }

  const submitModal = document.getElementById('submitModalContainer');
  const isSprintLockedSummary = activeTest?.sprintSeconds > 0 && Object.values(userResponses || {}).every(r => r.locked);
  if (submitModal && isVisible('submitModalContainer') && submitModal.innerHTML !== "" && !isSprintLockedSummary) { 
    closeExamModal(); 
    closedSomething = true; 
  }

  if (closeQuestionQuickActionPill()) {
    closedSomething = true;
  }
  return closedSomething;
}

function renderViewDOM(viewId) {
  ["viewLogin", "viewDashboard", "viewLibrary", "viewExam", "viewSolutions", "viewAnalytics", "viewPractice", "viewProfile", "viewNotes"].forEach(id => {
    const el = document.getElementById(id); 
    if (el) el.style.display = (id === viewId) ? "flex" : "none";
  });


  const isMobile = window.innerWidth <= 768;
  document.body.classList.toggle("mobile-playlist-active", viewId === "viewDashboard" && isMobilePlaylistStageOpen && isMobile);
  document.body.classList.toggle("mobile-lib-topic-active", viewId === "viewLibrary" && isMobileLibTopicOpen && isMobile);

  const bottomNav = document.getElementById('mobileBottomNav');
  if (bottomNav) { 
    if (librarySelectionMode || document.body.classList.contains("staging-active")) {
      bottomNav.style.setProperty("display", "none", "important");
      bottomNav.classList.add("nav-hidden");
    } else if (isMobile && MAIN_TABS.includes(viewId)) {
      bottomNav.style.setProperty("display", "flex", "important");
      bottomNav.classList.remove("nav-hidden");
    } else {
      bottomNav.style.setProperty("display", "none", "important");
      bottomNav.classList.add("nav-hidden");
    }
  }

  const navMap = { viewDashboard: 'navHomeBtn', viewLibrary: 'navLibraryBtn', viewAnalytics: 'navAnalyticsBtn', viewProfile: 'navProfileBtn' };
  if (navMap[viewId]) updateBottomNav(document.getElementById(navMap[viewId]));
  updateDesktopNav(viewId);
}

let libraryExplorerDirty = false;
let libraryHubDirty = false;

window.switchView = function(viewId, pushHistory = true) {
  closeAllOverlaysAndPopups();
  const currentActiveView = Array.from(document.querySelectorAll('.view-screen')).find(v => v.style.display === 'flex')?.id;
  if (currentActiveView === viewId) {
    if (viewId === 'viewDashboard' && isMobilePlaylistStageOpen) {
      closeMobilePlaylistStage(false);
    } else if (viewId === 'viewLibrary') {
      if (isMobileLibTopicOpen) closeMobileLibTopicStage(false);
      else if (document.getElementById("setsExplorerStage")?.style.display === "block") returnToSubjectHub(false);
      else if (getHubSubjectSearchQuery().trim() !== "") clearHubSubjectSearch();
    }
    return;
  }

  // 🧹 DOCKED FILTER STRIP CLEANUP (Prevents ghost bars when switching away from Practice)
  if (viewId !== 'viewPractice') {
    const readBar = document.getElementById("readFixedFilterBar");
    if (readBar) readBar.classList.remove("show-dock");
    clearPracticeSubsetExitState();
  }

  // 🎯 LIBRARY STAGING SELECTION TEARDOWN
  if (librarySelectionMode && viewId !== 'viewLibrary') {
    teardownLibrarySelectionMode();
  }

  renderViewDOM(viewId);

  // 🚀 0ms LIVE ANALYTICS SYNC: Fetch and render metrics immediately on tab entry
  if (viewId === 'viewAnalytics') {
    fetchStudentAnalytics(false);
  }
  if (viewId === 'viewProfile') {
    renderProfileFlaggedQueue();
  }
  if (viewId === 'viewLibrary') {
    if (libraryExplorerDirty && isLibraryExplorerVisible()) {
      libraryExplorerDirty = false;
      renderTopicSets();
    } else if (libraryHubDirty) {
      libraryHubDirty = false;
      renderSubjectHubGrid();
    }
  }

  if (pushHistory) {
    if (viewId === 'viewDashboard') {
      if (isMobilePlaylistStageOpen && window.innerWidth <= 768 && activeDashboardPlaylistId) {
        history.pushState({ page: 'playlist-detail', view: 'viewDashboard', playlistId: String(activeDashboardPlaylistId) }, '', '#playlist_' + encodeURIComponent(String(activeDashboardPlaylistId)));
      } else {
        history.pushState({ page: 'dashboard', view: 'viewDashboard' }, '', '#viewDashboard');
      }
    } else if (viewId === 'viewLibrary' && isMobileLibTopicOpen && window.innerWidth <= 768 && activeLibTopicKey) {
      history.pushState({ page: 'lib-topic', view: 'viewLibrary', subView: 'setsExplorer', subject: activeSubject, topic: activeLibTopicKey }, '', '#topic_' + encodeURIComponent(activeLibTopicKey));
    } else if (MAIN_TABS.includes(viewId)) {
      if (history.state?.page === 'main-tab') {
        history.replaceState({ page: 'main-tab', view: viewId }, '', '#' + viewId);
      } else {
        history.pushState({ page: 'main-tab', view: viewId }, '', '#' + viewId);
      }
    } else {
      history.pushState({ page: 'sub-view', view: viewId }, '', '#' + viewId);
    }
  }
};

window.addEventListener("popstate", function(e) {
  if (typeof isExitingApp !== 'undefined' && isExitingApp) return;

  const currentActiveView = Array.from(document.querySelectorAll('.view-screen')).find(v => v.style.display === 'flex')?.id;

  if (currentActiveView === 'viewExam') {
    if (!isExamFinished) {
      history.pushState({ page: 'sub-view', view: 'viewExam' }, '', '#viewExam');
      abortExamSession();
      return;
    }
    const noticeEl = document.getElementById('appNoticeModal');
    if (noticeEl && (noticeEl.style.display === 'flex' || noticeEl.style.display === 'block')) {
      closeAppNoticeModal();
      history.pushState({ page: 'sub-view', view: 'viewExam' }, '', '#viewExam');
      return;
    }
    closeExamAndReload();
    return;
  }


  if (closeAllOverlaysAndPopups()) {
    if (currentActiveView === 'viewPractice' && activePracticeSubset && !activePracticeSubset.directLaunch) {
      history.pushState({ page: 'practice-subset', view: 'viewPractice', filter: activePracticeSubset.filter }, '', '#practice_subset');
    } else {
      history.pushState({ 
        page: MAIN_TABS.includes(currentActiveView) ? (currentActiveView === 'viewDashboard' ? 'dashboard' : 'main-tab') : 'sub-view', 
        view: currentActiveView 
      }, '', '#' + currentActiveView);
    }
    return; 
  }

  const searchBar = document.getElementById("mastheadSearchBar");
  if (searchBar && searchBar.style.display === "flex") { 
    toggleMastheadSearch(false); 
    history.pushState(e.state || { page: 'main-tab', view: 'viewLibrary' }, '', window.location.hash);
    return; 
  }

  if (currentActiveView === 'viewNotes' && isNotesWorkspaceSearchOpen()) {
    toggleNotesWsSearch(false);
    history.pushState({ page: 'notes-workspace', view: 'viewNotes' }, '', '#viewNotes');
    return;
  }

  if (currentActiveView === 'viewSolutions') {
    closeExamAndReload();
    return;
  }

  if (currentActiveView === 'viewPractice') {
    if (tryHandlePracticeSubsetPopState()) return;
    isExamFinished = true;

    if (e.state && e.state.view) {
      renderViewDOM(e.state.view);
      if (e.state.view === 'viewDashboard') {
        const shouldShowPlaylist = Boolean(e.state.page === "playlist-detail" && window.innerWidth <= 768);
        if (shouldShowPlaylist && e.state.playlistId) {
          activeDashboardPlaylistId = String(e.state.playlistId);
        }
        isMobilePlaylistStageOpen = shouldShowPlaylist;
        document.body.classList.toggle("mobile-playlist-active", shouldShowPlaylist);
        renderRecentHistoryShelf();
        renderHomePlaylists();
      } else if (e.state.view === 'viewLibrary' && (e.state.subView === "setsExplorer" || e.state.page === "lib-topic") && activeSubject) {
        const hub = document.getElementById("subjectHubStage");
        const exp = document.getElementById("setsExplorerStage");
        if (hub) hub.style.display = "none";
        if (exp) exp.style.display = "block";
        isMobileLibTopicOpen = Boolean(e.state.page === "lib-topic" && window.innerWidth <= 768);
        document.body.classList.toggle("mobile-lib-topic-active", isMobileLibTopicOpen);
        renderTopicSets();
      } else if (e.state.view === 'viewNotes') {
        renderMyNotesWorkspace();
      }
      return;
    }
  }


  if (currentActiveView === 'viewLibrary') {
    if (isLibTopicSearchOpen) {
      toggleLibTopicSearch(false);
      history.pushState(e.state || { page: "lib-topic", view: "viewLibrary" }, "", window.location.hash);
      return;
    }
    if (isMobileLibTopicOpen) {
      closeMobileLibTopicStage(true);
      return;
    }
    const setsExp = document.getElementById("setsExplorerStage");
    if (setsExp && setsExp.style.display === "block") {
      returnToSubjectHub(true);
      return; 
    }
    if (getHubSubjectSearchQuery().trim() !== "") {
      clearHubSubjectSearch();
      history.pushState({ page: "main-tab", view: "viewLibrary", subView: "hub" }, "", "#viewLibrary");
      return;
    }
  }


  if (librarySelectionMode) {
    cancelLibrarySelectionMode();
    return; 
  }

  if (currentActiveView === 'viewDashboard' && isYtStageSearchOpen) {
    toggleYtStageSearch(false);
    history.pushState(e.state || { page: "playlist-detail", view: "viewDashboard" }, "", window.location.hash);
    return;
  }

  if (currentActiveView === 'viewDashboard' && isMobilePlaylistStageOpen) {
    closeMobilePlaylistStage(true);
    return;
  }

  if (e.state && e.state.view) {
    if (e.state.view === 'viewDashboard') {
      isMobilePlaylistStageOpen = Boolean(e.state.page === 'playlist-detail' && window.innerWidth <= 768);
      if (isMobilePlaylistStageOpen && e.state.playlistId) {
        activeDashboardPlaylistId = String(e.state.playlistId);
      }
      renderHomePlaylists();
    } else if (e.state.view === 'viewLibrary') {
      isMobileLibTopicOpen = Boolean(e.state.page === 'lib-topic' && window.innerWidth <= 768);
      if (document.getElementById("setsExplorerStage")?.style.display === "block") renderTopicSets();
      else if (libraryHubDirty) renderSubjectHubGrid();
    } else if (e.state.view === 'viewProfile') {
      renderProfileFlaggedQueue();
    } else if (e.state.view === 'viewNotes') {
      renderMyNotesWorkspace();
    }
    renderViewDOM(e.state.view);
    return;

  }

  if (['viewLibrary', 'viewAnalytics', 'viewProfile'].includes(currentActiveView)) {
    renderViewDOM('viewDashboard');
    history.replaceState({ page: 'dashboard', view: 'viewDashboard' }, '', '#viewDashboard');
    return; 
  }

  // 🚀 HOME EXIT GATE: Native Double-Back Trigger
  if (!e.state || e.state.page === 'exit-gate' || currentActiveView === 'viewDashboard') {
    handleNativeExitTrigger();
    return;
  }
});



const filterTabScrollMemory = { solutions: {}, read: {}, quiz: {} };

function getSwipeFilterContext(view) {
  const isModalOpen = Boolean(
    document.querySelector("#questionFlagBottomSheetOverlay.open, #questionNoteBottomSheetOverlay.open, #stageSortBottomSheetOverlay.open") ||
    document.getElementById("practiceModeSwitcherSheet")?.style.display === "block" ||
    document.getElementById("appNoticeModal")?.style.display === "flex"
  );
  if (isModalOpen) return null;

  if (view === "solutions") {
    const scrollEl = document.getElementById("solutionsContainer");
    if (!scrollEl) return null;
    return {
      scope: "solutions",
      tabs: ["all", "priority", "wrong", "skipped", "marked"],
      currentTab: getCurrentSolutionsFilter(),
      scrollEl,
      slideEl: scrollEl,
      applyFn: (tab) => filterSolutionsView(tab)
    };
  }


  if (view === "practice") {
    const scrollEl = document.getElementById("practiceContainer");
    if (!scrollEl) return null;

    const currentPracticeMode = getActivePracticeMode();
    if (currentPracticeMode === "read") {
      return {
        scope: "read",
        tabs: getActiveReadFilterTabs(),
        currentTab: getLocalReadFilter(),
        scrollEl,
        slideEl: scrollEl,
        applyFn: (tab) => filterReadMode(tab)
      };
    }

    if (currentPracticeMode === "quiz" && localQuizState.isFinished) {

      // Score banner & subset banner ko stationary rakhne ke liye cards ko .quiz-cards-stream mein wrap karein
      let streamEl = scrollEl.querySelector(".quiz-cards-stream");
      if (!streamEl) {
        streamEl = document.createElement("div");
        streamEl.className = "quiz-cards-stream";
        Array.from(scrollEl.children).forEach(child => {
          if (!child.classList.contains("quiz-score-banner") && !child.classList.contains("practice-subset-banner")) {
            streamEl.appendChild(child);
          }
        });
        scrollEl.appendChild(streamEl);
      }

      return {
        scope: "quiz",
        tabs: ["all", "priority", "wrong", "skipped", "starred"],
        currentTab: localQuizState.filter,
        scrollEl,
        slideEl: streamEl,
        applyFn: (tab) => filterQuizReview(tab)
      };
    }
  }

  return null;
}


function setupMobileFilterSwipeGestures() {
  const containers = [
    { el: document.getElementById("solutionsContainer"), view: "solutions" },
    { el: document.getElementById("practiceContainer"), view: "practice" }
  ];

  const EDGE_DEADZONE = 30;
  const VELOCITY_THRESHOLD = 0.35;

  containers.forEach(({ el, view }) => {
    if (!el) return;

    let startX = 0, startY = 0, startTime = 0;
    let gestureLock = null; // null | "horizontal" | "vertical"
    let activeCtx = null;

    const resetTransformSmoothly = (targetEl) => {
      if (!targetEl) return;
      targetEl.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
      targetEl.style.transform = "translate3d(0, 0, 0)";
      setTimeout(() => {
        targetEl.style.transition = "";
        targetEl.style.transform = "";
      }, 230);
    };

    el.addEventListener("touchstart", (e) => {
      gestureLock = null;
      activeCtx = null;

      if (window.innerWidth > 768 || e.touches.length !== 1) return;

      const touch = e.touches[0];
      if (
        touch.clientX <= EDGE_DEADZONE ||
        touch.clientX >= (window.innerWidth - EDGE_DEADZONE) ||
        e.target.closest(".quiz-filter-strip, .solutions-filter-strip, .read-filter-strip, .practice-subset-banner, button, input, select, textarea") ) {
        gestureLock = "vertical";
        return;
      }

      const ctx = getSwipeFilterContext(view);
      if (!ctx) {
        gestureLock = "vertical";
        return;
      }

      activeCtx = ctx;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
    }, { passive: true });

    el.addEventListener("touchmove", (e) => {
      if (!activeCtx || gestureLock === "vertical") return;
      if (e.touches.length !== 1) {
        resetTransformSmoothly(activeCtx.slideEl);
        gestureLock = "vertical";
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (gestureLock === null) {
        if (Math.max(absX, absY) < 10) return;
        gestureLock = absX > absY * 1.45 ? "horizontal" : "vertical";
        if (gestureLock === "vertical") return;
      }

      if (e.cancelable) e.preventDefault();

      const currIdx = activeCtx.tabs.indexOf(activeCtx.currentTab);
      const isAtBoundary = (currIdx === 0 && dx > 0) || (currIdx === activeCtx.tabs.length - 1 && dx < 0);

      // Boundary par damped rubber-band resistance, warna live finger tracking
      const visualDx = isAtBoundary
        ? Math.sign(dx) * Math.min(46, Math.pow(absX, 0.72))
        : dx * 0.85;

      activeCtx.slideEl.style.transition = "none";
      activeCtx.slideEl.style.transform = `translate3d(${visualDx}px, 0, 0)`;
    }, { passive: false });

    const finishGesture = (e, isCancelled = false) => {
      if (!activeCtx || gestureLock !== "horizontal") {
        gestureLock = null;
        activeCtx = null;
        return;
      }

      const ctx = activeCtx;
      gestureLock = null;
      activeCtx = null;

      if (isCancelled || !e.changedTouches?.length) {
        return resetTransformSmoothly(ctx.slideEl);
      }

      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const duration = Math.max(1, Date.now() - startTime);
      const velocity = Math.abs(dx) / duration;
      const distanceThreshold = Math.min(120, window.innerWidth * 0.28);

      const direction = dx < 0 ? 1 : -1; // Left swipe = Next (+1), Right swipe = Prev (-1)
      const currIdx = ctx.tabs.indexOf(ctx.currentTab);
      const nextIdx = currIdx + direction;
      const shouldCommit =
        nextIdx >= 0 &&
        nextIdx < ctx.tabs.length &&
        (Math.abs(dx) >= distanceThreshold || (Math.abs(dx) >= 42 && velocity >= VELOCITY_THRESHOLD));

      if (!shouldCommit) {
        return resetTransformSmoothly(ctx.slideEl);
      }

      const nextTab = ctx.tabs[nextIdx];

      // 1. Current tab ka scroll position save karein
      filterTabScrollMemory[ctx.scope][ctx.currentTab] = ctx.scrollEl.scrollTop;

      // 2. Continuous forward exit glide (no backward bounce)
      const exitTargetX = -direction * Math.max(Math.abs(dx) + 55, Math.min(130, window.innerWidth * 0.34));
      ctx.slideEl.style.transition = "transform 0.13s cubic-bezier(0.32, 0, 0.67, 0), opacity 0.13s ease-out";
      ctx.slideEl.style.transform = `translate3d(${exitTargetX}px, 0, 0)`;
      ctx.slideEl.style.opacity = "0";

      setTimeout(() => {
        ctx.slideEl.style.transition = "";
        ctx.slideEl.style.transform = "";
        ctx.slideEl.style.opacity = "";

        ctx.applyFn(nextTab);

        // Naye DOM par scroll restore (chip auto-center applyFn ke andar se chalega)
        const freshCtx = getSwipeFilterContext(view) || ctx;
        freshCtx.scrollEl.scrollTop = filterTabScrollMemory[ctx.scope][nextTab] || 0;
      }, 125);
    };

    el.addEventListener("touchend", (e) => finishGesture(e, false), { passive: true });
    el.addEventListener("touchcancel", (e) => finishGesture(e, true), { passive: true });
  });
}

function initBottomSheetSwipeDismiss() {
  const SHEET_SELECTOR = ".mission-briefing-sheet, #practiceModeSwitcherSheet, .playlist-bottom-sheet, .custom-mock-sheet, .audit-queue-sheet, .tcs-side-panel";
  const HANDLE_SELECTOR = ".bottom-sheet-drag-handle, .sheet-grab-bar, #paletteGrabHandle, .briefing-header, .bottom-sheet-header, .sheet-header-row, .custom-mock-header, .audit-queue-header";
  let activeCtx = null;
  let startX = 0, startY = 0, startTime = 0, currentDy = 0;
  let gestureState = null; // null | "drag" | "ignore"
  let startedOnHandle = false;
  let scrollAncestor = null;
  const findScrollableAncestor = (target, boundaryEl) => {
    let node = target;
    while (node && node !== boundaryEl && node !== document.body) {
      if (node.nodeType === 1) {
        const oy = window.getComputedStyle(node).overflowY;
        if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight + 1) {
          return node;
        }
      }
      node = node.parentElement;
    }
    return null;
  };

  const resolveSheetContext = (target) => {
    if (!target || window.innerWidth > 768) return null;
    const sheet = target.closest(SHEET_SELECTOR);
    if (!sheet || sheet.dataset.swipeClosing === "1") return null;

    if (sheet.classList.contains("mission-briefing-sheet")) {
      const modal = document.getElementById("missionBriefingModal");
      if (!modal || modal.style.display === "none") return null;
      return { sheet, closeFn: closeMissionBriefingModal };
    }
    if (sheet.id === "practiceModeSwitcherSheet") {
      if (sheet.style.display === "none") return null;
      return { sheet, closeFn: closePracticeModeSwitcher };
    }
    if (sheet.classList.contains("custom-mock-sheet")) {
      const modal = document.getElementById("customMockModal");
      if (!modal || modal.style.display === "none") return null;
      return { sheet, closeFn: closeCustomMockModal };
    }
        if (sheet.classList.contains("audit-queue-sheet")) {
      const modal = document.getElementById("auditQueueModal");
      if (!modal || modal.style.display === "none") return null;
      return { sheet, closeFn: closeAuditQueueModal };
    }
    if (sheet.classList.contains("tcs-side-panel")) {
      if (!sheet.classList.contains("open")) return null;
      return {
        sheet,
        closeFn: () => {
          sheet.classList.remove("open");
          const ov = document.getElementById("paletteOverlay");
          if (ov) {
            ov.classList.remove("open");
            ov.style.pointerEvents = "none";
          }
        }
      };
    }
    if (sheet.classList.contains("playlist-bottom-sheet")) {
      const overlay = document.getElementById(sheet.id + "Overlay");
      if (!overlay || !overlay.classList.contains("open")) return null;
      const closeMap = {
        playlistBottomSheet: closePlaylistBottomSheet,
        stageSortBottomSheet: closeStageSortSheet,
        questionFlagBottomSheet: closeQuestionFlagSheet,
        questionNoteBottomSheet: closeQuestionNoteSheet
      };
      const closeFn = closeMap[sheet.id];
      return closeFn ? { sheet, closeFn } : null;
    }
    return null;
  };

  const snapBack = (sheet) => {
    sheet.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
    sheet.style.transform = "translate3d(0, 0, 0)";
    setTimeout(() => {
      sheet.style.transition = "";
      sheet.style.transform = "";
      sheet.style.willChange = "";
    }, 230);
  };

  const detachMoveListeners = () => {
    document.removeEventListener("touchmove", onTouchMove, { passive: false });
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", onTouchCancel);
  };

  const onTouchMove = (e) => {
    if (!activeCtx || gestureState === "ignore") return;
    if (e.touches.length !== 1) {
      if (gestureState === "drag") snapBack(activeCtx.sheet);
      gestureState = "ignore";
      detachMoveListeners();
      return;
    }

    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (gestureState === null) {
      if (Math.max(absX, absY) < 8) return;
      if (dy > 0 && dy > absX * 1.25 && (startedOnHandle || !scrollAncestor || scrollAncestor.scrollTop <= 2)) {
        gestureState = "drag";
        activeCtx.sheet.style.willChange = "transform";
      } else {
        gestureState = "ignore";
        detachMoveListeners();
        return;
      }
    }

    if (e.cancelable) e.preventDefault();
    currentDy = Math.max(0, dy);
    activeCtx.sheet.style.transition = "none";
    activeCtx.sheet.style.transform = `translate3d(0, ${currentDy}px, 0)`;
  };

  const finishDrag = (isCancelled = false) => {
    detachMoveListeners();
    if (!activeCtx || gestureState !== "drag") {
      activeCtx = null;
      gestureState = null;
      return;
    }

    const { sheet, closeFn } = activeCtx;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = currentDy / elapsed;
    const threshold = Math.min(110, Math.max(68, (sheet.offsetHeight || 320) * 0.24));
    const shouldDismiss = !isCancelled && (currentDy >= threshold || (currentDy >= 36 && velocity >= 0.45));

    activeCtx = null;
    gestureState = null;

    if (!shouldDismiss) {
      return snapBack(sheet);
    }

    sheet.dataset.swipeClosing = "1";
    document.activeElement?.blur?.();
    sheet.style.transition = "transform 0.18s cubic-bezier(0.32, 0, 0.67, 0)";
    sheet.style.transform = "translate3d(0, 100%, 0)";

    setTimeout(() => {
      sheet.style.transition = "none";
      closeFn();
      void sheet.offsetWidth;
      sheet.style.transform = "";
      sheet.style.transition = "";
      sheet.style.willChange = "";
      delete sheet.dataset.swipeClosing;
    }, 180);
  };

  const onTouchEnd = () => finishDrag(false);
  const onTouchCancel = () => finishDrag(true);

  document.addEventListener("touchstart", (e) => {
    detachMoveListeners();
    activeCtx = null;
    gestureState = null;
    currentDy = 0;

    if (window.innerWidth > 768 || e.touches.length !== 1) return;
    if (e.target.closest("input, textarea, select")) return;

    const ctx = resolveSheetContext(e.target);
    if (!ctx) return;

    activeCtx = ctx;
    startedOnHandle = Boolean(e.target.closest(HANDLE_SELECTOR));
    scrollAncestor = startedOnHandle ? null : findScrollableAncestor(e.target, ctx.sheet);
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    startTime = Date.now();

    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", onTouchCancel, { passive: true });
  }, { passive: true });
}

window.updateBottomNav = function(clickedBtn) {
  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  if (clickedBtn) clickedBtn.classList.add('active');
};

// ==========================================================================
// 4. AUTHENTICATION & CANDIDATE SESSION
// ==========================================================================
let initHash = window.location.hash || window.location.href;
if (initHash.includes("type=recovery")) sessionStorage.setItem("recovery_mode", "true");

function initAuthSessionWatcher() {
  if (sessionStorage.getItem("recovery_mode") === "true") return showPasswordResetUI();
  
  supabaseClient.auth.getSession().then(({ data: { session } }) => {
    if (sessionStorage.getItem("recovery_mode") === "true") return showPasswordResetUI();
    if (session && session.user && session.user.email_confirmed_at) {
      if (!currentCandidate && !isAuthSessionInitializing) {
        isAuthSessionInitializing = true;
        initCandidateSession(session.user).finally(() => { isAuthSessionInitializing = false; });
      }
    } else { 
      currentCandidate = null; 
      switchView("viewLogin", false); 
    }
  });

  supabaseClient.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY" || sessionStorage.getItem("recovery_mode") === "true") { 
      sessionStorage.setItem("recovery_mode", "true"); 
      return showPasswordResetUI(); 
    }
    if (event === "SIGNED_OUT" || !session || !session.user || !session.user.email_confirmed_at) { 
      currentCandidate = null; 
      return switchView("viewLogin"); 
    }
    if ((!currentCandidate || currentCandidate.email !== session.user.email.toLowerCase()) && !isAuthSessionInitializing) {
      isAuthSessionInitializing = true;
      initCandidateSession(session.user).finally(() => { isAuthSessionInitializing = false; });
    }
  });
}

function showPasswordResetUI() {
  switchView("viewLogin");
  ["signInForm", "registerForm", "forgotForm", "authNavTabs"].forEach(id => { 
    const el = document.getElementById(id); 
    if (el) el.style.display = "none"; 
  });
  const resetForm = document.getElementById("resetPasswordForm");
  if (resetForm) {
    resetForm.style.display = "block";
    if (!document.getElementById("btnCancelReset")) {
      const b = document.createElement("button"); 
      b.id = "btnCancelReset"; 
      b.type = "button"; 
      b.innerText = "Cancel & Sign Out";
      b.style.cssText = "background:none; border:none; color:var(--danger); font-size:12px; font-weight:bold; width:100%; margin-top:16px; cursor:pointer; text-decoration:underline;";
      b.onclick = () => { 
        sessionStorage.removeItem("recovery_mode"); 
        supabaseClient.auth.signOut().then(() => { window.location.href = window.location.pathname; }); 
      };
      resetForm.appendChild(b);
    }
  }
  showAuthNotice("Security Verified! Enter your new password below.", false);
}

async function initCandidateSession(user) {
  if (sessionStorage.getItem("recovery_mode") === "true") return showPasswordResetUI();
  try {
    const userEmail = (user.email || "").toLowerCase();
    const { data: student } = await supabaseClient.from("students").select("*").eq("email", userEmail).maybeSingle();
    if (student) {
      currentCandidate = student;
    } else {
      const roll = user.user_metadata?.roll_number || "ROLL-" + Math.floor(1000 + Math.random() * 9000);
      const name = user.user_metadata?.full_name || user.user_metadata?.name || userEmail.split("@")[0];
      const { data: newS, error: insErr } = await supabaseClient.from("students").upsert({ roll_number: roll, full_name: name, email: userEmail }, { onConflict: "email" }).select().single();
      if (insErr) throw insErr;
      currentCandidate = newS;
    }
    const nameEl = document.getElementById("editProfileName"); if (nameEl) nameEl.value = currentCandidate.full_name || "";
    const rollEl = document.getElementById("editProfileRoll"); if (rollEl) rollEl.value = currentCandidate.roll_number || "";
    const targetEl = document.getElementById("editProfileTarget"); if (targetEl) targetEl.value = currentCandidate.target_exam || "";
    const savedExamDate = currentCandidate.target_exam_date || appStorage.get("target_exam_date_" + currentCandidate.roll_number, "");
    currentCandidate.target_exam_date = savedExamDate || "";
    const targetDateEl = document.getElementById("editProfileTargetDate"); if (targetDateEl) targetDateEl.value = currentCandidate.target_exam_date || "";
    const pName = document.getElementById("dashCandidateName"); if (pName) pName.innerText = currentCandidate.full_name || "Candidate";
    const pRoll = document.getElementById("dashCandidateRoll"); if (pRoll) pRoll.innerText = "ROLL: " + (currentCandidate.roll_number || "---");
    mountDashboard();
  } catch (err) {
    showAuthNotice("Candidate profile load failed: " + err.message); 
    switchView("viewLogin"); 
  }
}

function showAuthNotice(msg, isError = true) {
  const box = document.getElementById("authErrorMsg"); 
  if (!box) return;
  box.innerText = msg; 
  box.style.display = "block";
  box.style.background = isError ? "var(--danger-bg-subtle)" : "var(--success-bg-subtle)";
  box.style.borderColor = isError ? "var(--danger)" : "var(--success)"; 
  box.style.color = isError ? "var(--danger)" : "var(--success-dark)";
}

// ==========================================================================
// 5. APPLICATION EVENTS & INTERACTIVE CONTROLLERS
// ==========================================================================

function setupAppEvents() {
  document.addEventListener("click", (e) => {
    const pMenu = document.getElementById("playlistActionMenu");
    if (pMenu && pMenu.style.display !== "none" && !pMenu.contains(e.target) && !e.target.closest(".btn-playlist-dots")) closePlaylistActionMenu();
    const tMenu = document.getElementById("threeDotsMenu");
    if (tMenu && tMenu.style.display !== "none" && !tMenu.contains(e.target) && !e.target.closest(".btn-three-dots:not(.btn-subject-dots)")) closeThreeDotsMenu();
    const sMenu = document.getElementById("subjectActionMenu");
    if (sMenu && sMenu.style.display !== "none" && !sMenu.contains(e.target) && !e.target.closest(".btn-subject-dots, .btn-subtopic-dots")) closeSubjectActionMenu();
    const nMenu = document.getElementById("noteActionMenu");
    if (nMenu && nMenu.style.display !== "none" && !nMenu.contains(e.target) && !e.target.closest(".btn-note-dots")) closeNoteActionMenu();
  });

  const tabIn = document.getElementById("tabSignIn"), 
        tabReg = document.getElementById("tabRegister"), 
        fIn = document.getElementById("signInForm"), 
        fReg = document.getElementById("registerForm"), 
        fForgot = document.getElementById("forgotForm"), 
        fReset = document.getElementById("resetPasswordForm"), 
        aErr = document.getElementById("authErrorMsg");

  tabIn?.addEventListener("click", () => { 
    tabIn.classList.add("active"); 
    tabReg?.classList.remove("active"); 
    if (fIn) fIn.style.display = "block"; 
    if (fReg) fReg.style.display = "none"; 
    if (fForgot) fForgot.style.display = "none"; 
    if (fReset) fReset.style.display = "none"; 
    if (aErr) aErr.style.display = "none"; 
  });

  tabReg?.addEventListener("click", () => { 
    tabReg.classList.add("active"); 
    tabIn?.classList.remove("active"); 
    if (fReg) fReg.style.display = "block"; 
    const st = document.getElementById("regFieldsStep"), sc = document.getElementById("regSuccessCard"); 
    if (st) st.style.display = "block"; 
    if (sc) sc.style.display = "none"; 
    if (fIn) fIn.style.display = "none"; 
    if (fForgot) fForgot.style.display = "none"; 
    if (fReset) fReset.style.display = "none"; 
    if (aErr) aErr.style.display = "none"; 
  });

  fForgot?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("inputForgotEmail")?.value.trim().toLowerCase();
    const btn = document.getElementById("btnSendForgotOtp");
    if (!email) return showAuthNotice("Please enter your registered email.");

    if (aErr) aErr.style.display = "none";
    if (btn) { btn.innerText = "Sending..."; btn.disabled = true; }
    try {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (error) throw error;
      const em = document.getElementById("forgotEmailStep"), su = document.getElementById("forgotSuccessStep");
      if (em) em.style.display = "none";
      if (su) su.style.display = "block";
    } catch (err) {
      showAuthNotice(err.message || "Failed to send reset link.");
    } finally {
      if (btn) { btn.innerText = "Send Password Recovery Link"; btn.disabled = false; }
    }
  });

  document.getElementById("btnOpenForgot")?.addEventListener("click", () => { 
    if (fIn) fIn.style.display = "none"; 
    if (fReg) fReg.style.display = "none"; 
    if (fReset) fReset.style.display = "none"; 
    if (fForgot) fForgot.style.display = "block"; 
    const em = document.getElementById("forgotEmailStep"), su = document.getElementById("forgotSuccessStep"); 
    if (em) em.style.display = "block"; 
    if (su) su.style.display = "none"; 
    if (aErr) aErr.style.display = "none"; 
  });

  document.getElementById("btnBackToSignIn")?.addEventListener("click", () => tabIn?.click());
  document.getElementById("btnBackToSignInFromReg")?.addEventListener("click", () => tabIn?.click());
  
  document.getElementById("btnGoogleAuth")?.addEventListener("click", async () => { 
    if (aErr) aErr.style.display = "none"; 
    const { error } = await supabaseClient.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } }); 
    if (error) showAuthNotice(error.message); 
  });

  fIn?.addEventListener("submit", async (e) => {
    e.preventDefault(); 
    const email = document.getElementById("inputSignInEmail")?.value.trim().toLowerCase(), password = document.getElementById("inputSignInPass")?.value, btn = document.getElementById("btnSignInSubmit");
    if (aErr) aErr.style.display = "none"; 
    if (btn) { btn.innerText = "Authenticating..."; btn.disabled = true; }
    try { 
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password }); 
      if (error) throw error; 
      if (!data.user?.email_confirmed_at) { 
        await supabaseClient.auth.signOut(); 
        throw new Error("Email not verified. Please verify using link dispatched to inbox."); 
      } 
      await initCandidateSession(data.user); 
    } catch (err) { 
      showAuthNotice(err.message || "Invalid credentials."); 
    } finally { 
      if (btn) { btn.innerText = "Authenticate & Enter"; btn.disabled = false; } 
    }
  });

  fReg?.addEventListener("submit", async (e) => {
    e.preventDefault(); 
    const name = document.getElementById("inputRegName")?.value.trim(), roll = document.getElementById("inputRegRoll")?.value.trim().toUpperCase(), email = document.getElementById("inputRegEmail")?.value.trim().toLowerCase(), password = document.getElementById("inputRegPass")?.value, btn = document.getElementById("btnRegisterSubmit");
    if (aErr) aErr.style.display = "none"; 
    if (btn) { btn.innerText = "Sending Link..."; btn.disabled = true; }
    try { 
      const { error } = await supabaseClient.auth.signUp({ email, password, options: { data: { full_name: name, roll_number: roll }, emailRedirectTo: window.location.origin } }); 
      if (error) throw error; 
      const st = document.getElementById("regFieldsStep"), sc = document.getElementById("regSuccessCard"); 
      if (st) st.style.display = "none"; 
      if (sc) sc.style.display = "block"; 
    } catch (err) { 
      showAuthNotice(err.message || "Registration failed."); 
    } finally { 
      if (btn) { btn.innerText = "Create Profile & Send Link"; btn.disabled = false; } 
    }
  });

  fReset?.addEventListener("submit", async (e) => {
    e.preventDefault(); 
    const newPass = document.getElementById("inputNewPassword")?.value, btn = document.getElementById("btnSaveNewPassword");
    if (!newPass || newPass.length < 6) return showAuthNotice("Password must contain at least 6 characters.");
    if (btn) { btn.innerText = "Updating..."; btn.disabled = true; }
    try { 
      const { error } = await supabaseClient.auth.updateUser({ password: newPass }); 
      if (error) throw error; 
      sessionStorage.removeItem("recovery_mode"); 
      if (window.history?.replaceState) window.history.replaceState(null, null, window.location.pathname); 
      setTimeout(async () => { 
        const { data: { session } } = await supabaseClient.auth.getSession(); 
        if (session?.user) await initCandidateSession(session.user); 
      }, 1200); 
    } catch (err) { 
      showAuthNotice(err.message || "Password update failed."); 
    } finally { 
      if (btn) { btn.innerText = "Update Password & Enter"; btn.disabled = false; } 
    }
  });

  document.getElementById("btnSaveProfile")?.addEventListener("click", async () => {
    const newName = document.getElementById("editProfileName")?.value.trim();
    const newTarget = document.getElementById("editProfileTarget")?.value.trim();
    const newExamDate = (document.getElementById("editProfileTargetDate")?.value || "").trim();
    try {
      const payload = { full_name: newName, target_exam: newTarget };
      if (newExamDate) payload.target_exam_date = newExamDate;
      else payload.target_exam_date = null;

      const { error } = await supabaseClient.from("students").update(payload).eq("roll_number", currentCandidate.roll_number);
      if (error) {
        const { error: fallbackErr } = await supabaseClient.from("students").update({ full_name: newName, target_exam: newTarget }).eq("roll_number", currentCandidate.roll_number);
        if (fallbackErr) throw fallbackErr;
      }

      currentCandidate.full_name = newName;
      currentCandidate.target_exam = newTarget;
      currentCandidate.target_exam_date = newExamDate;
      if (currentCandidate.roll_number) {
        if (newExamDate) appStorage.set("target_exam_date_" + currentCandidate.roll_number, newExamDate);
        else appStorage.remove("target_exam_date_" + currentCandidate.roll_number);
      }

      const dName = document.getElementById("dashCandidateName");
      if (dName) dName.innerText = newName;
      showAppNoticeModal("Profile Updated", "Changes Saved Successfully", "Your profile details and target exam specifications have been updated.", "👤", "Return to Home", () => switchView('viewDashboard'));
    } catch (err) {
      showAppNoticeModal("Profile Error", "Update Failed", err.message, "⚠️", "Dismiss");
    }
  });

  document.getElementById("btnLogoutDrawer")?.addEventListener("click", async () => {
    await supabaseClient.auth.signOut(); 
    currentCandidate = null; 
    lastAttemptWeakCache.clear();
    clearActiveReadWeakSnapshot();
    sessionStorage.removeItem("recovery_mode"); 
    switchView("viewLogin"); 
    document.getElementById("tabSignIn")?.click();
  });

  const themeBtns = document.querySelectorAll(".theme-toggle-btn");
  if (appStorage.get("theme") === "dark") { 
    document.body.classList.add("dark-theme"); 
    themeBtns.forEach(b => b.innerText = "☀️"); 
  }
  themeBtns.forEach(btn => {
    btn.onclick = () => {
      document.body.classList.toggle("dark-theme"); 
      const isDark = document.body.classList.contains("dark-theme");
      appStorage.set("theme", isDark ? "dark" : "light"); 
      themeBtns.forEach(b => b.innerText = isDark ? "☀️" : "🌙");
      if (document.getElementById('viewAnalytics')?.style.display === 'flex') fetchStudentAnalytics();
    };
  });

  let _topicSearchDebounce = null;
  document.getElementById("topicSearchInput")?.addEventListener("input", () => {
    if (_topicSearchDebounce) clearTimeout(_topicSearchDebounce);
    _topicSearchDebounce = setTimeout(() => {
      if (document.getElementById("setsExplorerStage")?.style.display === "block") renderTopicSets();
    }, 110);
  });

  document.getElementById("btnSaveNext")?.addEventListener("click", () => { if (!userResponses[currentIndex]) return; userResponses[currentIndex].status = (userResponses[currentIndex].selected !== null) ? 2 : 1; if (activeTest?.sprintSeconds > 0) userResponses[currentIndex].locked = true; advanceNextQuestion(); });
  document.getElementById("btnMarkReview")?.addEventListener("click", () => { if (!userResponses[currentIndex]) return; userResponses[currentIndex].status = (userResponses[currentIndex].selected !== null) ? 4 : 3; if (activeTest?.sprintSeconds > 0) userResponses[currentIndex].locked = true; advanceNextQuestion(); });
  document.getElementById("btnClear")?.addEventListener("click", () => { if (!userResponses[currentIndex]) return; userResponses[currentIndex].selected = null; userResponses[currentIndex].status = 1; renderQuestion(currentIndex, false); });
  document.getElementById("btnSubmit")?.addEventListener("click", () => showExamSummaryModal());
  document.getElementById("langSwitch")?.addEventListener("change", (e) => { currentLang = e.target.value; if (document.getElementById("viewExam")?.style.display === "flex") renderQuestion(currentIndex, false); });
  document.getElementById("btnMobilePalette")?.addEventListener("click", (e) => { 
    e.stopPropagation(); 
    const p = document.querySelector(".tcs-side-panel"), ov = document.getElementById("paletteOverlay"), isOpen = p?.classList.contains("open"); 
    if (isOpen) { p?.classList.remove("open"); if (ov) { ov.classList.remove("open"); ov.style.pointerEvents = "none"; } } 
    else { p?.classList.add("open"); if (ov) { ov.classList.add("open"); ov.style.pointerEvents = "auto"; } } 
  });
  document.getElementById("paletteOverlay")?.addEventListener("click", () => { 
    document.querySelector(".tcs-side-panel")?.classList.remove("open"); 
    const ov = document.getElementById("paletteOverlay"); 
    if (ov) { ov.classList.remove("open"); ov.style.pointerEvents = "none"; } 
  });
}


function start5PMEngine() {
  if (alertEngineStarted) return; 
  alertEngineStarted = true;
  setInterval(() => {
    if (!currentCandidate) return; 
    const d = new Date(), dateStr = d.toDateString();
    // 👑 शनिवार शाम 5 बजे अगले दिन रविवार (Sunday Crucible) है, इसलिए Tomorrow Queue अलर्ट स्किप करें
    if (d.getDay() === 6) return;

    if (d.getHours() === 17 && !appStorage.get("5pm_alert_" + dateStr)) {
      const tomLoad = parseInt(appStorage.get("tomorrow_load_" + currentCandidate.roll_number, "0"));
      const tomList = getSystemPlaylist('Tomorrow');
      const openTomorrowStaging = tomList ? () => enableLibrarySelectionMode(tomList.id, 'Tomorrow') : null;

      if (tomLoad === 0) {
        showAppNoticeModal("Tomorrow's Queue", "Target Queue Empty", "Tomorrow's Playlist has no sets staged. Add sets before you sleep to maintain your Century Streak!", "⏳", "Stage Sets", openTomorrowStaging);
      } else if (tomLoad < 100) {
        showAppNoticeModal("Tomorrow's Queue", "Target Load Incomplete", `Tomorrow has only ${tomLoad} questions staged (Target is 100). Add more sets!`, "⚠️", "Add More Sets", openTomorrowStaging);
      } else {
        showAppNoticeModal(
          "Tomorrow's Queue",
          "Target Locked",
          `Tomorrow's payload is locked & ready (${tomLoad} Questions).`,
          "🎯",
          "View Queue",
          () => {
            switchView("viewDashboard");
            autoExpandPlaylistCard("Tomorrow");
          },
          "Got It"
        );
      }
      appStorage.set("5pm_alert_" + dateStr, "true");
    }
  }, 60000);
}

// ==========================================================================
// 6. CUSTOM IN-APP MODALS (ALERT, CREATE, EDIT & DELETE PLAYLIST)
// ==========================================================================

window.showAppNoticeModal = function(title, heading, message, icon = '🎯', actionText = 'Explore Library', actionCallback = null, secText = 'Dismiss', secCallback = null) {
  const modal = document.getElementById("appNoticeModal"); 
  if (!modal) return alert(message);
  
  document.getElementById("noticeModalTitle").innerText = title; 
  document.getElementById("noticeHeading").innerText = heading; 
  document.getElementById("noticeMessage").innerText = message; 
  document.getElementById("noticeIconBadge").innerText = icon;

  const actionBtn = document.getElementById("btnNoticeAction") || modal.querySelector(".notice-modal-actions .btn-primary");
  if (actionBtn) { 
    actionBtn.innerText = actionText; 
    actionBtn.onclick = () => { 
      closeAppNoticeModal(); 
      if (actionCallback) actionCallback(); 
      else { switchView("viewLibrary"); returnToSubjectHub(true); } 
    }; 
  }

  const secBtn = document.getElementById("btnNoticeSecondary") || modal.querySelector(".notice-modal-actions .btn-secondary");
  if (secBtn) {
    secBtn.innerText = secText;
    secBtn.onclick = () => {
      closeAppNoticeModal();
      if (secCallback) secCallback();
    };
  }

  toggleModalDOM("appNoticeModal", true);
};

window.closeAppNoticeModal = () => toggleModalDOM("appNoticeModal", false);

window.openCreatePlaylistModal = function(fromSpecificTest = false) { 
  if (!fromSpecificTest) selectedTestForPlaylist = null;
  const inp = document.getElementById("inputNewPlaylistName"); 
  if (inp) inp.value = ""; 
  toggleModalDOM("createPlaylistModal", true);
  setTimeout(() => inp?.focus(), 60); 
};

window.closeCreatePlaylistModal = () => toggleModalDOM("createPlaylistModal", false);

window.handleCreatePlaylistSubmit = async function(e) {
  e.preventDefault(); 
  const inp = document.getElementById("inputNewPlaylistName"), name = inp ? inp.value.trim() : ""; 
  if (!name) return;
  const btn = document.getElementById("btnSubmitNewPlaylist"); 
  if (btn) { btn.innerText = "Creating..."; btn.disabled = true; }
  try { 
    const existing = userPlaylists.find(p => p.playlist_name.trim().toLowerCase() === name.toLowerCase());
    if (existing) {
      closeCreatePlaylistModal();
      showSelectionToast(`Playlist "${name}" already exists`);
      return;
    }
    const { error } = await supabaseClient
      .from("playlists")
      .insert({ student_roll: currentCandidate.roll_number, playlist_name: name, is_system_playlist: false, display_order: 10 });
    if (error) throw error;
    
    closeCreatePlaylistModal(); 
    await fetchPlaylistsAndCheckRollover(); 
    if (!autoExpandPlaylistCard(name)) await renderHomePlaylists();

    if (selectedTestForPlaylist) {
      openPlaylistBottomSheet(selectedTestForPlaylist);
    }
  } catch(err) { 
    showAppNoticeModal("Playlist Error", "Could Not Create Playlist", err.message, "⚠️", "Retry", () => openCreatePlaylistModal(Boolean(selectedTestForPlaylist))); 
  } finally { 
    if (btn) { btn.innerText = "Create Playlist"; btn.disabled = false; } 
  }
};

window.promptNewPlaylistFromSheet = () => openCreatePlaylistModal(true);

function openAnchoredPopupMenu(anchorEl, menuEl, overlayEl, fallbackW = 160, fallbackH = 100, gap = 5, pad = 12) {
  if (!anchorEl || !menuEl) return;
  const btnRect = anchorEl.getBoundingClientRect();
  menuEl.style.display = "block";
  menuEl.style.zIndex = "3200";
  if (overlayEl) {
    overlayEl.style.display = "block";
    overlayEl.style.zIndex = "3100";
    overlayEl.style.pointerEvents = "auto";
    overlayEl.classList.add("open");
  }
  const actualWidth = menuEl.offsetWidth || fallbackW;
  let leftPos = btnRect.right - actualWidth;
  if (leftPos + actualWidth > window.innerWidth - pad) leftPos = window.innerWidth - actualWidth - pad;
  if (leftPos < pad) leftPos = pad;

  const actualHeight = menuEl.offsetHeight || fallbackH;
  let topPos = btnRect.bottom + gap;
  if (topPos + actualHeight > window.innerHeight - pad) {
    topPos = Math.max(pad, btnRect.top - actualHeight - gap);
  }
  menuEl.style.top = `${topPos}px`;
  menuEl.style.left = `${leftPos}px`;
}

function closeAnchoredPopupMenu(menuId, overlayId) {
  const menu = document.getElementById(menuId);
  const overlay = document.getElementById(overlayId);
  if (menu) menu.style.display = "none";
  if (overlay) {
    overlay.style.display = "none";
    overlay.style.pointerEvents = "none";
    overlay.classList.remove("open");
  }
}

window.openPlaylistActionMenu = function(event, playlistId, playlistName, isSystem = false) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  closeThreeDotsMenu();
  let realId = playlistId;
  if (String(playlistId).startsWith('system_')) { 
    const matched = userPlaylists.find(p => p.playlist_name === playlistName); 
    realId = matched ? matched.id : playlistId; 
  }
  activePlaylistMenuTarget = { id: realId, name: playlistName, isSystem };

  const menu = document.getElementById("playlistActionMenu"), 
        overlay = document.getElementById("playlistActionMenuOverlay"), 
        btnEdit = document.getElementById("btnPlaylistActionEdit"), 
        btnClear = document.getElementById("btnPlaylistActionClear"),
        btnDel = document.getElementById("btnPlaylistActionDelete");

  if (!menu) return;

  if (isSystem) { 
    if (btnEdit) btnEdit.style.display = "none"; 
    if (btnClear) btnClear.style.display = "flex";
    if (btnDel) btnDel.style.display = "none"; 
  } else { 
    if (btnEdit) btnEdit.style.display = "flex"; 
    if (btnClear) btnClear.style.display = "flex";
    if (btnDel) btnDel.style.display = "flex"; 
  }

  openAnchoredPopupMenu(event.currentTarget, menu, overlay, 160, 100);
};

window.closePlaylistActionMenu = function() {
  closeAnchoredPopupMenu("playlistActionMenu", "playlistActionMenuOverlay");
  activePlaylistMenuTarget = null;
};

window.triggerEditPlaylistFromMenu = function() { 
  const t = activePlaylistMenuTarget; 
  closePlaylistActionMenu(); 
  if (!t || t.isSystem) return; 
  openEditPlaylistModal(t.id, t.name); 
};

window.triggerClearPlaylistFromMenu = function() {
  const t = activePlaylistMenuTarget;
  closePlaylistActionMenu();
  if (!t) return;
  openDeletePlaylistModal(t.id, t.name, true);
};

window.triggerDeletePlaylistFromMenu = function() { 
  const t = activePlaylistMenuTarget; 
  closePlaylistActionMenu(); 
  if (!t || t.isSystem) return; 
  openDeletePlaylistModal(t.id, t.name, false); 
};

window.openEditPlaylistModal = function(pId, pName) {
  const idIn = document.getElementById("editPlaylistId");
  const nameIn = document.getElementById("inputEditPlaylistName");
  if (idIn) idIn.value = pId; 
  if (nameIn) nameIn.value = pName;
  toggleModalDOM("editPlaylistModal", true);
  setTimeout(() => nameIn?.focus(), 60); 
};

window.closeEditPlaylistModal = () => toggleModalDOM("editPlaylistModal", false);

window.handleEditPlaylistSubmit = async function(e) {
  e.preventDefault(); 
  const pId = document.getElementById("editPlaylistId")?.value, newName = document.getElementById("inputEditPlaylistName")?.value.trim();
  if (!pId || !newName) return; 
  const btn = document.getElementById("btnSubmitEditPlaylist"); 
  if (btn) { btn.innerText = "Saving..."; btn.disabled = true; }
  try { 
    const { error } = await supabaseClient.from("playlists").update({ playlist_name: newName }).eq("id", pId); 
    if (error) throw error; 
    closeEditPlaylistModal(); 
    await fetchPlaylistsAndCheckRollover(); 
    await renderHomePlaylists(); 
  } catch (err) { 
    showAppNoticeModal("Update Error", "Failed to Rename Playlist", err.message, "⚠️", "Dismiss"); 
  } finally { 
    if (btn) { btn.innerText = "Save Changes"; btn.disabled = false; } 
  }
};

window.openDeletePlaylistModal = function(pId, pName, isClearOnly) {
  pendingDeleteTarget = { id: pId, name: pName, isClearOnly };
  const modal = document.getElementById("deletePlaylistConfirmModal");
  const tEl = document.getElementById("deleteModalTitle"); 
  const hEl = document.getElementById("deleteModalHeading"); 
  const msgEl = document.getElementById("deleteModalMessage"); 
  const btn = document.getElementById("btnConfirmDeletePlaylist");
  const badge = modal?.querySelector(".notice-icon-badge");

  if (modal) modal.classList.toggle("is-clear-mode", Boolean(isClearOnly));

  // Calculate live set & question telemetry for the target playlist
  const items = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(pId));
  let totalQs = 0;
  items.forEach(i => {
    const c = catalogMap.get(String(i.test_id));
    totalQs += c ? (c.total_questions || 10) : 10;
  });

  if (hEl) {
    let scopePill = document.getElementById("deleteModalScopePill");
    if (!scopePill) {
      scopePill = document.createElement("div");
      scopePill.id = "deleteModalScopePill";
      scopePill.className = "delete-scope-pill";
      hEl.parentNode.insertBefore(scopePill, hEl);
    }
    scopePill.innerText = items.length > 0
      ? `${items.length} ${items.length === 1 ? "SET" : "SETS"} • ${totalQs} QUESTIONS`
      : "EMPTY PLAYLIST";
  }

  if (badge) {
    badge.innerHTML = isClearOnly
      ? `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"></path><line x1="18" y1="9" x2="12" y2="15"></line><line x1="12" y1="9" x2="18" y2="15"></line></svg>`
      : `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;
  }

  if (btn) btn.disabled = false;

  if (isClearOnly) {
    if (tEl) tEl.innerText = "Queue Reset"; 
    if (hEl) hEl.innerText = `Clear "${pName}"?`; 
    if (msgEl) msgEl.innerText = `All queued sets will be removed from this playlist. Your playlist folder will remain intact.`; 
    if (btn) { btn.innerText = "Clear Sets"; btn.onclick = confirmDeletePlaylist; }
  } else {
    if (tEl) tEl.innerText = "Permanent Removal"; 
    if (hEl) hEl.innerText = `Delete "${pName}"?`; 
    if (msgEl) msgEl.innerText = `This playlist and its queued references will be removed. You can undo immediately from the toast.`; 
    if (btn) { btn.innerText = "Delete Playlist"; btn.onclick = confirmDeletePlaylist; }
  }
  toggleModalDOM("deletePlaylistConfirmModal", true);
};

let lastDeletedPlaylistSnapshot = null;

window.closeDeletePlaylistModal = function() { 
  toggleModalDOM("deletePlaylistConfirmModal", false);
  pendingDeleteTarget = null; 
};

window.triggerUndoPlaylistDelete = async function() {
  if (!lastDeletedPlaylistSnapshot || !currentCandidate) return;
  const snap = lastDeletedPlaylistSnapshot;
  lastDeletedPlaylistSnapshot = null;
  const roll = currentCandidate.roll_number;

  try {
    let targetPlaylistId = snap.playlist.id;
    if (!snap.isClearOnly) {
      const { data: restoredPl, error: plErr } = await supabaseClient
        .from("playlists")
        .insert({
          student_roll: roll,
          playlist_name: snap.playlist.playlist_name,
          is_system_playlist: Boolean(snap.playlist.is_system_playlist),
          display_order: snap.playlist.display_order ?? 10
        })
        .select()
        .single();
      if (plErr) throw plErr;
      targetPlaylistId = restoredPl.id;
    }

    if (snap.items.length > 0) {
      const rowsToInsert = snap.items.map(it => ({
        playlist_id: targetPlaylistId,
        test_id: it.test_id,
        student_roll: roll,
        is_rollover: Boolean(it.is_rollover)
      }));
      const { error: itemsErr } = await supabaseClient.from("playlist_items").insert(rowsToInsert);
      if (itemsErr) throw itemsErr;
    }

    await fetchPlaylistsAndCheckRollover();
    if (!autoExpandPlaylistCard(snap.playlist.playlist_name)) await renderHomePlaylists();
    showSelectionToast(`Restored "${snap.playlist.playlist_name}"`);
  } catch (err) {
    console.error("Undo playlist delete failed:", err);
    showSelectionToast("Could not restore playlist.");
  }
};

window.confirmDeletePlaylist = async function() {
  if (!pendingDeleteTarget) return; 
  const { id, name, isClearOnly } = pendingDeleteTarget, btn = document.getElementById("btnConfirmDeletePlaylist");
  if (btn) { btn.innerText = "Processing..."; btn.disabled = true; }

  const playlistObj = userPlaylists.find(p => String(p.id) === String(id)) || { id, playlist_name: name, is_system_playlist: false, display_order: 10 };
  const itemsBackup = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(id)).map(pi => ({ ...pi }));

  try { 
    if (isClearOnly) { 
      const { error } = await supabaseClient.from("playlist_items").delete().eq("playlist_id", id).eq("student_roll", currentCandidate.roll_number); 
      if (error) throw error; 
    } else { 
      await supabaseClient.from("playlist_items").delete().eq("playlist_id", id); 
      const { error } = await supabaseClient.from("playlists").delete().eq("id", id); 
      if (error) throw error; 
    }
    lastDeletedPlaylistSnapshot = { playlist: { ...playlistObj }, items: itemsBackup, isClearOnly };
    closeDeletePlaylistModal(); 
    await fetchPlaylistsAndCheckRollover(); 
    await renderHomePlaylists(); 
    showSelectionToast(
      isClearOnly ? `Cleared "${name}"` : `Deleted "${name}"`,
      window.triggerUndoPlaylistDelete
    );
  } catch (err) { 
    showAppNoticeModal("Error", "Action Failed", err.message, "⚠️", "Dismiss"); 
  } finally { 
    if (btn) btn.disabled = false; 
  }
};

// ==========================================================================
// 8. HOME DECK & PLAYLIST ENGINE (QUANTUM CORE BOOSTER & ANTI-DRIFT ROLLOVER)
// ==========================================================================
function getMilestoneBeaconHtml(count) {
  if (count >= 300) {
    return `
      <span class="milestone-beacon-pip beacon-tier-300" title="Apex Tier Conquered (300+ Qs)">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/>
        </svg>
      </span>`;
  }
  if (count >= 200) {
    return `
      <span class="milestone-beacon-pip beacon-tier-200" title="Overdrive Tier (200+ Qs)">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      </span>`;
  }
  if (count >= 100) {
    return `
      <span class="milestone-beacon-pip beacon-tier-100" title="Target Lock Secured (100+ Qs)">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="7"></circle>
          <line x1="12" y1="2" x2="12" y2="5"></line>
          <line x1="12" y1="19" x2="12" y2="22"></line>
          <line x1="2" y1="12" x2="5" y2="12"></line>
          <line x1="19" y1="12" x2="22" y2="12"></line>
          <circle cx="12" cy="12" r="1.5" fill="currentColor"></circle>
        </svg>
      </span>`;
  }
  return "";
}

function getMilestoneTelemetryHtml(attemptedCount = 0, masteredCount = 0, isSundayMode = false, isSundayHit = false, poolTotal = 0) {
  const count = Number(attemptedCount) || 0;
  const mastered = Number(masteredCount) || 0;

  const svgTarget = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"></circle><line x1="12" y1="2" x2="12" y2="4"></line><line x1="12" y1="20" x2="12" y2="22"></line><line x1="2" y1="12" x2="4" y2="12"></line><line x1="20" y1="12" x2="22" y2="12"></line></svg>`;
  const svgFlag = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>`;
  const svgShield = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>`;
  const svgCheck = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  const svgLightning = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`;
  const svgFastForward = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 17 18 12 13 7"></polyline><polyline points="6 17 11 12 6 7"></polyline></svg>`;
  const svgDiamond = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 13L2 9z"></path></svg>`;
  const svgStar = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;

  if (isSundayMode) {
    const ratioLabel = poolTotal > 0 ? `${count} / ${poolTotal} Qs` : `${count} Qs`;
    return `
      <div class="honest-satellite-cluster">
        <span class="telemetry-pill pill-tier-crucible">${svgTarget} ${ratioLabel}</span>
        <span class="telemetry-pill pill-tier-crucible">${isSundayHit ? svgShield : svgFlag} ${isSundayHit ? 'CONQUERED' : 'CRUCIBLE'}</span>
      </div>
    `;
  }

  if (count < 100) {
    const deficit = Math.max(0, 100 - count);
    return `
      <div class="honest-satellite-cluster">
        <span class="telemetry-pill pill-tier-ascent">${svgTarget} ${count} / 100 Qs</span>
        <span class="telemetry-pill pill-tier-deficit">${svgFlag} ${deficit} REM</span>
      </div>
    `;
  }

  if (count < 200) {
    const surplus = count - 100;
    const rightContent = mastered > 0
      ? `${svgCheck} ${mastered} MAST (+${surplus})`
      : `${svgFlag} +${surplus} SURPLUS`;
    return `
      <div class="honest-satellite-cluster">
        <span class="telemetry-pill pill-tier-secured">${svgShield} 100 SECURED</span>
        <span class="telemetry-pill pill-tier-secured">${rightContent}</span>
      </div>
    `;
  }

  if (count < 300) {
    const buffer = count - 100;
    return `
      <div class="honest-satellite-cluster">
        <span class="telemetry-pill pill-tier-overdrive">${svgLightning} 200+ OVERDRIVE</span>
        <span class="telemetry-pill pill-tier-overdrive">${svgFastForward} +${buffer} BUFFER</span>
      </div>
    `;
  }

  const apexYield = count - 100;
  return `
    <div class="honest-satellite-cluster">
      <span class="telemetry-pill pill-tier-apex">${svgDiamond} 300+ APEX</span>
      <span class="telemetry-pill pill-tier-apex">${svgStar} +${apexYield} YIELD</span>
    </div>
  `;
}

window.toggleMilestoneVisibility = function() {
  const card = document.getElementById("dailyMilestoneCard");
  if (!card) return;

  const isCollapsed = card.classList.toggle("milestone-collapsed");
  appStorage.set("milestone_collapsed", isCollapsed ? "true" : "false");
};

// ==========================================================================
// 🕒 YOUTUBE-STYLE RECENT HISTORY ENGINE (LRU 12-SET HORIZONTAL SHELF)
// ==========================================================================
const MAX_RECENT_HISTORY = 12;

function getRecentHistoryList() {
  const roll = currentCandidate?.roll_number;
  if (!roll) return [];
  const raw = appStorage.getJSON("recent_history_" + roll, []);
  if (!Array.isArray(raw)) return [];
  if (catalogData.length > 0) {
    return raw.filter(item => catalogMap.has(String(item.test_id)));
  }
  return raw;
}

function formatHistoryTimeAgo(ts) {
  if (!ts) return "";
  const diffMins = Math.max(0, Math.floor((Date.now() - Number(ts)) / 60000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return "Yesterday";
  return `${diffDays}d ago`;
}

window.recordSetHistory = function(testId, mode = "read") {
  const roll = currentCandidate?.roll_number;
  const numId = Number(testId);
  if (!roll || !numId || numId <= 0) return;

  let normMode = String(mode || "read").toLowerCase();
  if (normMode === "flashcard") normMode = "flashcards";
  if (!["read", "quiz", "flashcards", "exam"].includes(normMode)) normMode = "read";

  const key = "recent_history_" + roll;
  const existing = appStorage.getJSON(key, []);
  const filtered = (Array.isArray(existing) ? existing : []).filter(item => String(item.test_id) !== String(numId));
  filtered.unshift({ test_id: numId, mode: normMode, timestamp: Date.now() });

  appStorage.setJSON(key, filtered.slice(0, MAX_RECENT_HISTORY));
  renderRecentHistoryShelf();
};

window.resumeFromHistory = function(testId, mode = "read") {
  const numId = Number(testId) || testId;
  if (mode === "exam") {
    launchAssessment(numId);
  } else {
    launchPracticeMode(numId, mode);
  }
};

window.removeRecentHistoryItem = function(event, testId) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  const roll = currentCandidate?.roll_number;
  if (!roll) return;

  const key = "recent_history_" + roll;
  const prevList = appStorage.getJSON(key, []);
  const nextList = prevList.filter(item => String(item.test_id) !== String(testId));
  appStorage.setJSON(key, nextList);
  renderRecentHistoryShelf();

  showSelectionToast("Removed from history", () => {
    appStorage.setJSON(key, prevList);
    renderRecentHistoryShelf();
    showSelectionToast("History item restored");
  });
};

window.clearAllRecentHistory = function() {
  const roll = currentCandidate?.roll_number;
  if (!roll) return;

  const key = "recent_history_" + roll;
  const prevList = appStorage.getJSON(key, []);
  if (!prevList.length) return;

  appStorage.setJSON(key, []);
  renderRecentHistoryShelf();

  showSelectionToast("Recent history cleared", () => {
    appStorage.setJSON(key, prevList);
    renderRecentHistoryShelf();
    showSelectionToast("Recent history restored");
  });
};

function renderPinnedSubtopicsShelf() {
  const milestoneCard = document.getElementById("dailyMilestoneCard");
  if (!milestoneCard) return;

  let section = document.getElementById("pinnedSubtopicsSection");
  if (!section) {
    section = document.createElement("section");
    section.id = "pinnedSubtopicsSection";
    section.className = "pinned-focus-section";
    milestoneCard.insertAdjacentElement("afterend", section);
  }

  const keys = pinnedState.subtopics || [];
  if (!keys.length || !catalogData.length) {
    section.style.display = "none";
    section.innerHTML = "";
    return;
  }

  const chipsHtml = keys.map(key => {
    const sepIdx = key.indexOf("::");
    if (sepIdx === -1) return "";
    const subName = key.slice(0, sepIdx).trim();
    const topicName = key.slice(sepIdx + 2).trim();
    const sets = catalogByTopicMap.get(`${subName.toLowerCase()}::${topicName.toLowerCase()}`) || [];

    if (!sets.length) return "";

    let mastered = 0;
    sets.forEach(s => { if (getSetScoreMeta(s.test_id).status === "mastered") mastered++; });
    const pct = Math.round((mastered / sets.length) * 100);
    const subEsc = subName.replace(/'/g, "\\'");
    const topEsc = topicName.replace(/'/g, "\\'");

    return `
      <div class="pinned-topic-chip" onclick="jumpToPinnedSubtopic('${subEsc}', '${topEsc}')" title="${subName} › ${topicName}">
        <span class="pinned-topic-sub">${subName}</span>
        <span class="pinned-topic-sep">›</span>
        <span class="pinned-topic-name">${topicName}</span>
        <span class="pinned-topic-pct">${pct}%</span>
        <button type="button" class="btn-unpin-chip" onclick="event.stopPropagation(); togglePinSubtopic('${subEsc}', '${topEsc}')" title="Unpin">✕</button>
      </div>
    `;
  }).join("");

  if (!chipsHtml.trim()) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  section.innerHTML = `
    <div class="pinned-focus-track">
      <span class="pinned-focus-label">📌 Pinned</span>
      ${chipsHtml}
    </div>
  `;
}

function renderRecentHistoryShelf() {
  const anchorEl = document.getElementById("pinnedSubtopicsSection") || document.getElementById("dailyMilestoneCard");
  if (!anchorEl) return;

  let section = document.getElementById("recentHistorySection");
  if (!section) {
    section = document.createElement("section");
    section.id = "recentHistorySection";
    section.className = "recent-history-section";
    anchorEl.insertAdjacentElement("afterend", section);
  }

  const list = getRecentHistoryList();
  if (!list.length || !catalogData.length) {
    section.style.display = "none";
    section.innerHTML = "";
    return;
  }

  const modeLabels = {
    read: `${getModeSvg("read", 12)}<span>Read</span>`,
    quiz: `${getModeSvg("quiz", 12)}<span>Quiz</span>`,
    flashcards: `${getModeSvg("flashcards", 12)}<span>Cards</span>`,
    exam: `${getModeSvg("exam", 12)}<span>Exam</span>`
  };

  const cardsHtml = list.map(item => {
    const meta = getSetScoreMeta(item.test_id);
    if (!meta.setCat) return "";

    const subj = (meta.setCat.subject || "General").trim();
    const timeAgo = formatHistoryTimeAgo(item.timestamp);
    const modeKey = item.mode || "read";
    const resumeLabel = modeLabels[modeKey] || "▶ Resume";
    const scoreText = meta.isAtt
      ? `<span>★ ${Number.isInteger(meta.bestScore) ? meta.bestScore : meta.bestScore.toFixed(1)}/${meta.maxMarks}</span><span class="set-att-pill" title="${meta.attempts.length} ${meta.attempts.length === 1 ? "Attempt" : "Attempts"}">${meta.attempts.length} att</span>`
      : `${meta.qCount} Qs`;
    return `
      <div class="history-mini-card mode-${modeKey}" onclick="openMissionBriefingModal(${item.test_id})" title="Tap for options or click Resume">
        <div class="history-card-top">
          <div class="history-meta-left">
            <span class="history-sub-pill">${subj}</span>
            <span class="history-time-ago">• ${timeAgo}</span>
          </div>
          <button type="button" class="btn-remove-history" onclick="removeRecentHistoryItem(event, ${item.test_id})" title="Remove">✕</button>
        </div>
        <div class="history-card-title">${meta.title}</div>
        <div class="history-card-footer">
          <span class="history-score-tag">${scoreText}</span>
          <button type="button" class="btn-history-resume" onclick="event.stopPropagation(); resumeFromHistory(${item.test_id}, '${modeKey}')">${resumeLabel}</button>
        </div>
      </div>
    `;
  }).join("");

  if (!cardsHtml.trim()) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  section.innerHTML = `
    <div class="recent-history-header">
      <div class="recent-history-title-wrap">
        <h4 class="recent-history-title">🕒 Recently Viewed</h4>
        <span class="recent-history-count">${list.length}</span>
      </div>
      <button type="button" class="btn-clear-history" onclick="clearAllRecentHistory()">Clear</button>
    </div>
    <div class="recent-history-track">${cardsHtml}</div>
  `;
}

function renderHomeDeckSkeleton() {
  const deckContainer = document.querySelector("#viewDashboard .mission-deck-container");
  if (!deckContainer) return;

  const railRows = Array.from({ length: 4 }, () => `
    <div class="home-skel-folder">
      <div class="home-skel-thumb skeleton-shimmer"></div>
      <div class="matrix-skel-lines">
        <div class="matrix-skel-bar w-65 skeleton-shimmer"></div>
        <div class="matrix-skel-bar w-40 h-xs skeleton-shimmer"></div>
      </div>
    </div>
  `).join("");

  const stageCards = Array.from({ length: 6 }, () => `
    <div class="home-skel-card">
      <div class="matrix-skel-bar w-75 skeleton-shimmer"></div>
      <div class="matrix-skel-bar w-45 h-xs skeleton-shimmer"></div>
      <div class="matrix-skel-footer">
        <div class="matrix-skel-bar w-40 h-xs skeleton-shimmer"></div>
        <div class="matrix-skel-bar w-25 h-xs skeleton-shimmer"></div>
      </div>
    </div>
  `).join("");

  deckContainer.innerHTML = `
    <aside class="yt-playlists-rail">
      <div class="matrix-compile-banner" style="flex-shrink:0;">
        <div class="matrix-mini-orb">
          <div class="quantum-ring ring-1"></div>
          <div class="quantum-ring ring-2"></div>
          <div class="quantum-core"></div>
        </div>
        <div class="matrix-compile-copy">
          <div class="matrix-compile-title">SYNCING EXECUTION DECK</div>
          <div class="matrix-compile-sub">Loading playlists & daily payload...</div>
        </div>
        <div class="matrix-compile-track"><div class="loader-progress-shimmer"></div></div>
      </div>
      <div class="yt-folder-list">${railRows}</div>
    </aside>
    <section class="yt-playlist-stage">
      <div class="home-skel-hero">
        <div class="home-skel-artwork skeleton-shimmer"></div>
        <div class="matrix-skel-lines">
          <div class="matrix-skel-bar w-25 h-xs skeleton-shimmer"></div>
          <div class="matrix-skel-bar w-45 skeleton-shimmer"></div>
          <div class="matrix-skel-bar w-40 h-xs skeleton-shimmer"></div>
        </div>
      </div>
      <div class="yt-stage-grid sets-card-grid">${stageCards}</div>
    </section>
  `;
}


async function mountDashboard() {
  const cName = document.getElementById("dashCandidateName");
  if (cName) cName.innerText = currentCandidate?.full_name || "Candidate";
  const rollEl = document.getElementById("dashCandidateRoll"); 
  if (rollEl) rollEl.innerText = "ROLL: " + (currentCandidate?.roll_number || "---");

  // 1. LocalStorage से 0ms Instant State Restore
  const roll = currentCandidate?.roll_number;
  if (roll) {
    const todayStr = getLocalDateString();
    const cachedPerf = appStorage.getJSON("cache_daily_perf_" + roll, null);
    if (cachedPerf && cachedPerf.target_date === todayStr) {
      dailyPerf = cachedPerf;
    } else if (cachedPerf) {
      // 🚀 Naya din shuru: Agar kal target hit tha toh streak barkarar rahegi, par aaj ka count 0 se shuru hoga
      const streakCarry = cachedPerf.is_century_hit ? (cachedPerf.streak_count || 0) : 0;
      dailyPerf = {
        student_roll: roll,
        target_date: todayStr,
        total_questions_attempted: 0,
        total_correct: 0,
        is_century_hit: false,
        streak_count: streakCarry,
        id: null
      };
    }
    loadCandidatePinnedState();
    userPlaylists = appStorage.getJSON("cache_playlists_" + roll, userPlaylists);
    userPlaylistItems = appStorage.getJSON("cache_playlist_items_" + roll, userPlaylistItems);
    userStarredQuestions = appStorage.getJSON("cache_starred_questions_" + roll, userStarredQuestions);
    userStarredQuestionIdSet = new Set((userStarredQuestions || []).map(s => String(s.question_id)));
    hydrateLocalNotesFromCache(roll);
    userAttemptHistory = appStorage.getJSON("cache_attempt_history_" + roll, userAttemptHistory);
    catalogData = appStorage.getJSON("cache_catalog_data", catalogData);
    rebuildDataIndexes();
  }

  // 👑 Sunday Golden UI & Header Sync (Immediate 0ms UI Swap)
  const isSun = isSunday();
  document.body.classList.toggle("sunday-mode", isSun);

  const pTag = document.querySelector("#viewDashboard .portal-tag");
  const pSub = document.querySelector("#viewDashboard .portal-sub");
  if (pTag) pTag.innerText = isSun ? "REVISION PROTOCOL" : "HOME";
  if (pSub) pSub.innerText = isSun ? "Sunday Crucible Deck" : "Execution Deck";

  const cIcon = document.getElementById("centuryIcon"), 
        cTitle = document.getElementById("centuryTitleText"), 
        cSub = document.getElementById("centurySubtitleText"),
        cMeter = document.getElementById("centuryLoadText");

  const cachedCount = dailyPerf?.total_questions_attempted || 0;
  const cachedCorrect = dailyPerf?.total_correct || 0;

  if (cIcon) cIcon.innerText = isSun ? "👑" : "🎯";
  if (cTitle) cTitle.innerText = isSun ? "Sunday Revision Target" : "Daily Milestone";
  if (cSub) {
    if (isSun) {
      cSub.innerText = "Weekly Review & Mastery Crucible";
    } else if (cachedCount >= 100) {
      cSub.innerText = `Scale: Total Attempted (${cachedCount} Qs) • Overdrive Active`;
    } else {
      cSub.innerText = "100-Question Target & Precision Barometer";
    }
  }

  // 🚀 0ms Anti-Flicker Badge & Hyperdrive Beam Initialization
  const isOverdriveInit = !isSun && cachedCount >= 100;
  const attFillInit = document.getElementById("centuryAttemptedFill");
  const masFillInit = document.getElementById("centuryMasteredFill");
  const trackInit = attFillInit?.parentElement || document.querySelector(".multi-tier-track");
  const savedSunPoolInit = (isSun && roll) ? appStorage.getJSON(`daily_booster_pool_${roll}_${getLocalDateString()}`, []) : [];
  const sunPoolTotalInit = savedSunPoolInit.length;

  if (attFillInit && masFillInit) {
    if (isSun) {
      const sunAttPct = sunPoolTotalInit > 0 ? Math.min(100, Math.round((cachedCount / sunPoolTotalInit) * 100)) : 0;
      const sunMasPct = sunPoolTotalInit > 0 ? Math.min(sunAttPct, Math.round((cachedCorrect / sunPoolTotalInit) * 100)) : 0;
      attFillInit.style.width = sunAttPct + "%";
      masFillInit.style.width = sunMasPct + "%";
    } else if (cachedCount >= 100) {
      attFillInit.style.width = "100%";
      const masInitPct = cachedCount > 0 ? Math.min(100, Math.round((cachedCorrect / cachedCount) * 100)) : 0;
      masFillInit.style.width = masInitPct + "%";
    } else {
      attFillInit.style.width = Math.min(100, cachedCount) + "%";
      masFillInit.style.width = Math.min(cachedCount, cachedCorrect) + "%";
    }
  }

  // Hyperdrive dynamic physical beam mounting on track
  if (trackInit) {
    trackInit.classList.toggle("hyperdrive-active-track", isOverdriveInit);
    const existingBeam = trackInit.querySelector(".hyperdrive-physical-beam");
    if (isOverdriveInit) {
      if (!existingBeam) {
        const beamLayer = document.createElement("div");
        beamLayer.className = "hyperdrive-physical-beam";
        beamLayer.innerHTML = `<div class="hyperdrive-flare-head"></div>`;
        trackInit.appendChild(beamLayer);
      }
    } else if (existingBeam) {
      existingBeam.remove();
    }
  }

  // 🎯 1. Dedicated Slot mein Achievement Beacon mount karein
  const beaconSlot = document.getElementById("milestoneBeaconSlot");
  if (beaconSlot) {
    beaconSlot.innerHTML = getMilestoneBeaconHtml(cachedCount);
  }

  // 🎯 2. cMeter mein 4-Tier Crisp Telemetry Pills rahengi
    if (cMeter) {
      cMeter.innerHTML = getMilestoneTelemetryHtml(cachedCount, dailyPerf?.total_correct || 0, isSun, dailyPerf?.is_century_hit, sunPoolTotalInit);
    }

  // 🚀 स्ट्रीक बैज व Milestone Collapse स्टेट को 0ms पर पेंट करें
  updateHeaderBadges();
  const isCollapsedSaved = appStorage.get("milestone_collapsed") === "true";
  document.getElementById("dailyMilestoneCard")?.classList.toggle("milestone-collapsed", isCollapsedSaved);
  
  // स्क्रीन तुरंत बिना किसी लोडर के दिखेगी
  renderViewDOM('viewDashboard');

  renderPinnedSubtopicsShelf();
  renderRecentHistoryShelf();
  if (catalogData.length > 0 && userPlaylists.length > 0) {
    renderHomePlaylists();
  } else {
    renderHomeDeckSkeleton();
  }


  if (!history.state || history.state.page !== 'dashboard') {
    history.pushState({ page: 'dashboard', view: 'viewDashboard' }, '', '#viewDashboard');
  }

  // 🚀 WATERFALL ELIMINATED: सभी कॉल्स एक साथ (Parallel) चलेंगी
  await Promise.allSettled([
    fetchPlaylistsAndCheckRollover(),
    fetchWeakQuestions(),
    fetchTestCatalog(),
    fetchUserQuestionFlags(),
    fetchUserStarredQuestions(),
    fetchUserQuestionNotes()
  ]);

  renderPinnedSubtopicsShelf();
  renderRecentHistoryShelf();
  await renderHomePlaylists();

  fetchStudentAnalytics(true);
  start5PMEngine();

}

// 🚀 SINGLE-FLIGHT PAGINATED ATTEMPT HISTORY SYNC (1,000+ ROWS SAFE)
async function syncAttemptHistory(forceRefresh = false) {
  if (!currentCandidate?.roll_number) return [];
  if (!forceRefresh && userAttemptHistory.length > 0 && (Date.now() - _lastAttemptFetchTime < 10000)) {
    return userAttemptHistory;
  }
  if (_attemptHistoryPromise) return _attemptHistoryPromise;

  const roll = currentCandidate.roll_number;
  _attemptHistoryPromise = (async () => {
    try {
      const allHist = [];
      let from = 0;
      const step = 1000;
      let fetchFailed = false;

      while (true) {
        const { data: chunk, error } = await supabaseClient
          .from("test_attempts")
          .select("test_id, score, total_correct, total_incorrect, attempt_date, time_spent_seconds")
          .eq("student_roll", roll)
          .order("attempt_date", { ascending: false })
          .range(from, from + step - 1);

        if (error || !Array.isArray(chunk)) {
          fetchFailed = true;
          break;
        }
        allHist.push(...chunk);
        if (chunk.length < step) break;
        from += step;
      }

      if (!fetchFailed) {
        userAttemptHistory = allHist;
        _lastAttemptFetchTime = Date.now();
        lastAttemptWeakCache.clear();
        appStorage.setJSON("cache_attempt_history_" + roll, userAttemptHistory);
        rebuildDataIndexes();
      }
      return userAttemptHistory;
    } finally {
      _attemptHistoryPromise = null;
    }
  })();

  return _attemptHistoryPromise;
}


async function fetchPlaylistsAndCheckRollover() {
  if (!currentCandidate) return; 
  const roll = currentCandidate.roll_number;
  try {
    let { data: pData, error: pErr } = await supabaseClient
      .from("playlists")
      .select("*")
      .eq("student_roll", roll)
      .order("display_order", { ascending: true });
    if (pErr) console.error("Playlists fetch error:", pErr);
    
    const required = [
      { name: 'Today', order: 1 }, 
      { name: 'Tomorrow', order: 2 }, 
      { name: 'This Week', order: 3 },
      { name: 'Starred Sets', order: 4 }
    ];
    let missing = [];
    if (!pData || pData.length === 0) {
      missing = required.map(r => ({ student_roll: roll, playlist_name: r.name, is_system_playlist: true, display_order: r.order }));
    } else {
      required.forEach(r => { 
        if (!pData.some(p => p.playlist_name === r.name)) {
          missing.push({ student_roll: roll, playlist_name: r.name, is_system_playlist: true, display_order: r.order }); 
        }
      });
    }
    if (missing.length > 0) {
      await supabaseClient.from("playlists").insert(missing);
      const { data: refData } = await supabaseClient
        .from("playlists")
        .select("*")
        .eq("student_roll", roll)
        .order("display_order", { ascending: true });
      pData = refData || pData || [];
    }

    const uniquePlaylists = [];
    const seenPlaylistNames = new Set();
    (pData || []).forEach(p => {
      const pNameKey = (p.playlist_name || "").trim().toLowerCase();
      if (!seenPlaylistNames.has(pNameKey)) {
        seenPlaylistNames.add(pNameKey);
        uniquePlaylists.push(p);
      }
    });
    userPlaylists = uniquePlaylists;

    const { data: piData } = await supabaseClient
      .from("playlist_items")
      .select("*")
      .eq("student_roll", roll);
    const uniqueItems = [];
    const seenItemKeys = new Set();
    (piData || []).forEach(item => {
      const key = `${item.playlist_id}_${item.test_id}`;
      if (!seenItemKeys.has(key)) {
        seenItemKeys.add(key);
        uniqueItems.push(item);
      }
    });
    userPlaylistItems = uniqueItems;

    const todayStr = getLocalDateString();
    const todayAttRows = await syncAttemptHistory(false);

    // 🚀 FIX: getAttemptLocalDate ensures local date match (No timezone drop)
    const uniqueSetsAttemptedToday = new Map();
    let customMockAttemptedToday = 0;
    (todayAttRows || []).forEach(a => {
      const attDate = getAttemptLocalDate(a.attempt_date);
      const tid = Number(a.test_id);
      if (attDate === todayStr && (tid > 0 || tid === -6 || (tid === -1 && isSunday()))) {
        const attemptedInRun = (a.total_correct || 0) + (a.total_incorrect || 0);
        if (tid === -6) {
          customMockAttemptedToday += attemptedInRun;
        } else {
          const prevAttempted = uniqueSetsAttemptedToday.get(tid) || 0;
          if (attemptedInRun > prevAttempted) {
            uniqueSetsAttemptedToday.set(tid, attemptedInRun);
          }
        }
      }
    });

    const actualExamAttemptedToday = Array.from(uniqueSetsAttemptedToday.values()).reduce((sum, q) => sum + q, 0) + customMockAttemptedToday;

    let { data: dpData } = await supabaseClient
      .from("daily_performance")
      .select("*")
      .eq("student_roll", roll)
      .eq("target_date", todayStr)
      .maybeSingle();

    const isSun = isSunday();
    const savedSunPool = isSun ? appStorage.getJSON(`daily_booster_pool_${roll}_${todayStr}`, []) : [];
    const sunReq = savedSunPool.length > 0 ? Math.min(50, Math.ceil(savedSunPool.length * 0.70)) : 0;
    const sunCrucibleAtt = uniqueSetsAttemptedToday.get(-1) || 0;

    const targetHitToday = isSun 
      ? Boolean(dpData?.is_century_hit || (dailyPerf?.target_date === todayStr && dailyPerf?.is_century_hit) || (sunReq > 0 && sunCrucibleAtt >= sunReq))
      : (actualExamAttemptedToday >= 100);

    const yesterday = getLocalDateString(new Date(Date.now() - 86400000));
    const { data: yData } = await supabaseClient
      .from("daily_performance")
      .select("streak_count, is_century_hit")
      .eq("student_roll", roll)
      .eq("target_date", yesterday)
      .maybeSingle();

    const baseStreak = (yData && yData.is_century_hit) ? (yData.streak_count || 0) : 0;
    const correctStreakToday = targetHitToday ? (baseStreak + 1) : baseStreak;

    // 🎯 GROUND TRUTH FIX: Hamesha actual database attempts ko hi maanein
    const resolvedAttempted = actualExamAttemptedToday;
    const resolvedHit = targetHitToday;

    if (dpData) {
      if (
        dpData.total_questions_attempted !== resolvedAttempted || 
        dpData.is_century_hit !== resolvedHit ||
        dpData.streak_count !== correctStreakToday
      ) {
        dpData.total_questions_attempted = resolvedAttempted;
        dpData.is_century_hit = resolvedHit;
        dpData.streak_count = correctStreakToday;

        await supabaseClient.from("daily_performance").update({
          total_questions_attempted: resolvedAttempted,
          is_century_hit: resolvedHit,
          streak_count: correctStreakToday
        }).eq("id", dpData.id);
      }
      dailyPerf = dpData;
    } else {
      const { data: insData } = await supabaseClient.from("daily_performance").insert({ 
        student_roll: roll, 
        target_date: todayStr, 
        total_questions_attempted: resolvedAttempted, 
        is_century_hit: resolvedHit,
        streak_count: correctStreakToday 
      }).select().single();
      if (insData) dailyPerf = insData;
    }

    updateHeaderBadges();

    appStorage.setJSON("cache_daily_perf_" + roll, dailyPerf);
    appStorage.setJSON("cache_playlists_" + roll, userPlaylists);
    appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);

    // 🚀 Date-Aware Smart Rollover Engine (Only Truly Unattempted Sets go to Backlog)
    const serverLastRollover = currentCandidate?.last_rollover_date;
    if (serverLastRollover !== todayStr && !isSunday()) {
      const todayList = getSystemPlaylist('Today');
      const tomorrowList = getSystemPlaylist('Tomorrow');
      const weekList = getSystemPlaylist('This Week');

      if (todayList && tomorrowList) {
        const targetRolloverDate = serverLastRollover || getLocalDateString(new Date(Date.now() - 86400000));
        const todayItems = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(todayList.id));
        const weekItemTestIds = new Set(
          userPlaylistItems
            .filter(pi => weekList && String(pi.playlist_id) === String(weekList.id))
            .map(pi => String(pi.test_id))
        );

        const testIdsToDelete = [];
        const testIdsToBacklog = [];

        todayItems.forEach(item => {
          const tid = String(item.test_id);
          // Check if set was attempted on the rollover date or today
          const wasAttemptedOnDate = (todayAttRows || []).some(a => 
            String(a.test_id) === tid && 
            (getAttemptLocalDate(a.attempt_date) === targetRolloverDate || getAttemptLocalDate(a.attempt_date) === todayStr)
          );

          if (wasAttemptedOnDate || weekItemTestIds.has(tid)) {
            // Attempted or already in backlog: Dismiss from Today without polluting backlog
            testIdsToDelete.push(item.test_id);
          } else {
            // Truly unattempted on that day: Move to This Week Backlog
            testIdsToBacklog.push(item.test_id);
          }
        });

        if (testIdsToDelete.length > 0) {
          await supabaseClient
            .from("playlist_items")
            .delete()
            .eq("playlist_id", todayList.id)
            .eq("student_roll", roll)
            .in("test_id", testIdsToDelete);
        }

        if (testIdsToBacklog.length > 0 && weekList) {
          await supabaseClient
            .from("playlist_items")
            .update({ playlist_id: weekList.id, is_rollover: true })
            .eq("playlist_id", todayList.id)
            .eq("student_roll", roll)
            .in("test_id", testIdsToBacklog);
        }

        await supabaseClient
          .from("playlist_items")
          .update({ playlist_id: todayList.id })
          .eq("playlist_id", tomorrowList.id)
          .eq("student_roll", roll);
      }

      await supabaseClient.from("students").update({ last_rollover_date: todayStr }).eq("roll_number", roll);
      if (currentCandidate) currentCandidate.last_rollover_date = todayStr;

      const { data: piData2 } = await supabaseClient.from("playlist_items").select("*").eq("student_roll", roll);
      userPlaylistItems = piData2 || [];
      appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);
    }
  } catch (error) { 
    console.error("Playlist Init Error:", error); 
  }
}

// 🚀 UNIFIED CROSS-DEVICE BOOSTER & SUNDAY CRUCIBLE POOL COMPILER (ATOMIC RPC)
async function compileMasteryBoosterPool(maxLimit = 25) {
  const isSun = typeof isSunday === 'function' ? isSunday() : (new Date().getDay() === 0);
  const roll = currentCandidate?.roll_number;
  if (!roll) return [];

  const todayStr = getLocalDateString();
  const dailyCacheKey = `daily_booster_pool_${roll}_${todayStr}`;

  if (cachedBoosterKey === dailyCacheKey && Array.isArray(cachedBoosterPool) && cachedBoosterPool.length > 0) {
    return cachedBoosterPool.slice(0, maxLimit);
  }

  // 1. 0ms Local Device Cache (Mon-Sat 25 Qs & Sunday 100 Qs दोनों के लिए)
  const lockedDailyPool = appStorage.getJSON(dailyCacheKey, null);
  if (Array.isArray(lockedDailyPool) && lockedDailyPool.length > 0) {
    cachedBoosterPool = lockedDailyPool;
    cachedBoosterKey = dailyCacheKey;
    return lockedDailyPool.slice(0, maxLimit);
  }

  // 2. Single Atomic PostgreSQL RPC Call (Mobile <-> PC 100% Synced)
  try {
    const { data: poolRows, error: rpcErr } = await supabaseClient.rpc('get_daily_booster_pool', {
      p_roll: roll,
      p_date: todayStr,
      p_is_sunday: isSun,
      p_limit: maxLimit
    });
    if (rpcErr) throw rpcErr;

    if (Array.isArray(poolRows) && poolRows.length > 0) {
      const result = poolRows.map((q, idx) => {
        const opts = parseQuestionOptions(q.options);
        return {
          qNum: idx + 1,
          id: String(q.id),
          subject: q.subject || "General Studies",
          content: q.content,
          options: opts,
          correctAnswer: getNormalizedCorrectAnswerId(q.correct_answer, opts),
          explanation: q.explanation,
          isMistake: Boolean(q.is_mistake)
        };
      });

      cachedBoosterPool = result;
      cachedBoosterKey = dailyCacheKey;

      try {
        const prefix = `daily_booster_pool_${roll}_`;
        Object.keys(localStorage).forEach(k => {
          if (k.startsWith(prefix) && k !== dailyCacheKey) localStorage.removeItem(k);
        });
        // पुराने sunday_crucible_pool_ कीज़ साफ़ करें
        Object.keys(localStorage).forEach(k => {
          if (k.startsWith(`sunday_crucible_pool_${roll}_`)) localStorage.removeItem(k);
        });
      } catch (e) {}

      appStorage.setJSON(dailyCacheKey, result);
      return result.slice(0, maxLimit);
    }
    return [];
  } catch (err) {
    console.error("Daily Booster RPC error:", err);
    return [];
  }
}

window.launchBoosterMode = async function(mode = 'exam') {
  const isSun = isSunday();
  const todayStr = getLocalDateString();
  const isBoosterAttempted = userAttemptHistory.some(a => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr);

  let boosterQuestions = await compileMasteryBoosterPool(isSun ? 100 : 25);
  if (!boosterQuestions.length) {
    return showAppNoticeModal("Notice", "No Pending Reviews", "You have no pending mistakes or review questions right now.", "⚪", "Dismiss");
  }

  const sunReqThreshold = isSun ? Math.min(50, Math.ceil(boosterQuestions.length * 0.70)) : 0;
  const sunBestAtt = isSun
    ? userAttemptHistory
        .filter(a => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr)
        .reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0)
    : 0;
  const isQuotaCompleted = isSun
    ? Boolean(dailyPerf?.is_century_hit || (sunReqThreshold > 0 && sunBestAtt >= sunReqThreshold))
    : isBoosterAttempted;

  if (mode === 'exam' && isQuotaCompleted) {
    return showAppNoticeModal(
      "Exam Mode Locked",
      isSun ? "Crucible Conquered" : "Completed for Today",
      isSun
        ? "You have already conquered today's Sunday Crucible Exam! You can continue practicing in Quiz, Flashcard, or Read mode."
        : "You have already completed today's official Booster Exam session. You can continue practicing in Quiz, Flashcard, or Read mode!",
      "🛡️",
      "Dismiss"
    );
  }

  if (isShuffleEnabled) {
    boosterQuestions = shuffleArray(boosterQuestions);
    boosterQuestions.forEach((q, idx) => { q.qNum = idx + 1; });
  }

  const qCount = boosterQuestions.length;

  if (mode === 'exam') {
    const boosterDuration = isSun 
      ? Math.min(60, Math.max(15, Math.ceil(qCount * 0.6))) 
      : Math.max(3, Math.ceil(qCount * 0.6));

    mountExamSession({
      id: -1,
      title: isSun ? "Sunday Crucible Exam" : "Bonus Mastery Booster",
      subject: isSun ? "Sunday Crucible" : "Bonus Booster",
      total_duration_minutes: boosterDuration
    }, boosterQuestions, isSun ? 'Comprehensive Weekly Review' : 'Active Review');
  } else {
    // 🚀 Record active context for one-way exam switcher routing
    currentPracticeContext = { type: 'booster' };

    practiceQuestions = boosterQuestions;
    const tEl = document.getElementById("practiceSetTitle");
    const subEl = document.getElementById("practiceMetaSub");
    const boosterTitle = isSun ? "Sunday Crucible" : "Bonus Mastery Booster";

    if (tEl) {
      tEl.innerText = boosterTitle;
      tEl.title = boosterTitle;
    }
    if (subEl) {
      subEl.innerText = `${isSun ? 'Weekly Review' : 'Mistakes & Recall'} • ${qCount} Questions`;
    }

    switchView("viewPractice", true);
    window.setPracticeMode(mode);
  }
};

// 🚀 1. PURE O(1) SET SCORE & TELEMETRY CALCULATOR (SINGLE SOURCE OF TRUTH)
function getSetScoreMeta(testId, defaultQuestions = 10) {
  const tidStr = String(testId);
  const c = catalogMap.get(tidStr);
  const qCount = c ? (c.total_questions || defaultQuestions) : defaultQuestions;
  const maxMarks = qCount * 2;
  const duration = c ? (c.total_duration_minutes || 15) : 15;
  const title = c ? c.test_title : "Question Set";

  const attempts = attemptsByTestMap.get(tidStr) || [];
  const isAtt = attempts.length > 0;
  const bestScore = isAtt ? (bestScoreByTestMap.get(tidStr) ?? 0) : 0;
  const bestPct = (maxMarks > 0 && isAtt) ? (bestScore / maxMarks) * 100 : 0;
  const status = isAtt ? (bestPct >= 100 ? 'mastered' : 'revise') : 'unattempted';

  return { setCat: c, testId, title, qCount, maxMarks, duration, attempts, isAtt, bestScore, bestPct, status };
}

// 🚀 REUSABLE FLIP REMOVE ENGINE (Instantly hides target & smoothly glides siblings up)
function animateAndRemoveWrapper(wrapper, onComplete) {
  if (!wrapper || !wrapper.parentElement) {
    if (onComplete) onComplete();
    return;
  }
  const container = wrapper.parentElement;
  const siblings = Array.from(container.children).filter(child => child !== wrapper && child.nodeType === 1);

  const firstPositions = new Map();
  siblings.forEach(child => {
    firstPositions.set(child, child.getBoundingClientRect());
  });

  wrapper.style.display = 'none';

  siblings.forEach(child => {
    const firstRect = firstPositions.get(child);
    const lastRect = child.getBoundingClientRect();
    const deltaX = firstRect.left - lastRect.left;
    const deltaY = firstRect.top - lastRect.top;

    if (deltaX !== 0 || deltaY !== 0) {
      child.style.transition = 'none';
      child.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
    }
  });

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      siblings.forEach(child => {
        child.style.transition = 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)';
        child.style.transform = '';
      });
    });
  });

  setTimeout(() => {
    siblings.forEach(child => { child.style.transition = ''; });
    if (onComplete) onComplete();
  }, 280);
}

window.triggerUndoPlaylistRemove = async function() {
  if (!lastRemovedPayload) return;
  const { pId, testId, pName } = lastRemovedPayload;
  lastRemovedPayload = null;
  await togglePlaylistMembership(pId, Number(testId) || testId, false);
  showSelectionToast(`Restored to "${pName}"`);
};

window.executeSwipeRemove = async function(pId, testId, pName, el) {
  const numericTestId = Number(testId) || testId;
  const isViewingThisPlaylist = String(activeDashboardPlaylistId) === String(pId);
  const wrapper = el?.closest('.swipe-item-wrapper') || (isViewingThisPlaylist ? document.querySelector(`.yt-playlist-stage .swipe-item-wrapper[data-playlist-id="${pId}"][data-test-id="${numericTestId}"]`) : null);
  lastRemovedPayload = { pId, testId: numericTestId, pName };

  if (wrapper && wrapper.offsetParent !== null) {
    animateAndRemoveWrapper(wrapper, async () => {
      wrapper.remove();
      await togglePlaylistMembership(pId, numericTestId, true, true);
      showSelectionToast(`Removed from "${pName}"`, window.triggerUndoPlaylistRemove);
    });
  } else {
    await togglePlaylistMembership(pId, numericTestId, true, true);
    showSelectionToast(`Removed from "${pName}"`, window.triggerUndoPlaylistRemove);
  }
};

// ⭐ 1-TAP STAR SET CONTROLLER (ZERO-BLINK IN-PLACE SYNC)
window.toggleStarSet = async function(event, testId) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  const btnEl = event?.currentTarget;
  if (btnEl) btnEl.blur();

  const starredList = getSystemPlaylist('Starred Sets');
  if (!starredList || !currentCandidate) return;
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try { navigator.vibrate(10); } catch (e) {}
  }

  const inList = userPlaylistItems.some(pi => String(pi.playlist_id) === String(starredList.id) && String(pi.test_id) === String(testId));

  if (inList) {
    await window.executeSwipeRemove(starredList.id, testId, 'Starred Sets', null);
  } else {
    await togglePlaylistMembership(starredList.id, testId, false, true);
    showSelectionToast(`Added to "Starred Sets"`);
  }
};

function getPlaylistAddBtnHtml(pId, pName) {
  return `<button type="button" class="btn-create-playlist-trigger" style="margin-top: 10px; grid-column: 1 / -1;" onclick="enableLibrarySelectionMode('${pId}', '${pName.replace(/'/g, "\\'")}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg><span>Add Sets to ${pName}</span></button>`;
}

function getPlaylistVisualTheme(pName) {
  const n = (pName || "").trim().toLowerCase();
  if (n === "today") return { theme: "theme-today", heroClass: "hero-today", category: "execution", icon: "🔥", label: "Today's Payload", tag: "PRIMARY EXECUTION", artBg: "linear-gradient(135deg, #1e3a8a, #2563eb)" };
  if (n === "tomorrow") return { theme: "theme-tomorrow", heroClass: "hero-tomorrow", category: "staging", icon: "⏳", label: "Tomorrow's Queue", tag: "NEXT DAY STAGING", artBg: "linear-gradient(135deg, #0c4a6e, #0284c7)" };
  if (n === "this week") return { theme: "theme-week", heroClass: "hero-week", category: "staging", icon: "📅", label: "This Week Backlog", tag: "ROLLOVER & WEEKLY", artBg: "linear-gradient(135deg, #78350f, #d97706)" };
  if (n === "starred sets") return { theme: "theme-starred", heroClass: "hero-starred", category: "curated", icon: "⭐", label: "Starred Sets", tag: "VIP BOOKMARKS", artBg: "linear-gradient(135deg, #92400e, #f59e0b)" };
  return { theme: "theme-custom", heroClass: "", category: "curated", icon: "📁", label: pName, tag: "CUSTOM COLLECTION", artBg: "linear-gradient(135deg, #4c1d95, #7c3aed)" };
}

function buildDashboardStageGridHtml(activePl) {
  if (!activePl) return "";
  const vis = getPlaylistVisualTheme(activePl.playlist_name);
  const isToday = vis.category === "execution";
  const isStaging = vis.category === "staging";
  const items = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(activePl.id));
  const ordered = orderStageItems(items, isToday, ytStageFilter, ytStageSort);

  let setsHtml = "";
  if (isToday && ytStageFilter === "all" && items.length > 0) {
    const pendingItems = ordered.filter(i => !isSetAttemptedToday(i.test_id));
    const doneItems = ordered.filter(i => isSetAttemptedToday(i.test_id));

    const pendingHtml = pendingItems.length > 0
      ? pendingItems.map(i => renderStageSetCardHtml(i, activePl.playlist_name, isStaging, true)).join("")
      : `<div class="yt-today-all-done-banner">🎉 All ${doneItems.length} ${doneItems.length === 1 ? "set" : "sets"} in Today's Payload completed!</div>`;

    const doneSectionHtml = doneItems.length > 0 ? `
      <div id="ytTodayDoneGroup" class="yt-completed-group ${isTodayCompletedCollapsed ? "is-collapsed" : ""}">
        <button type="button" class="yt-completed-divider" onclick="toggleTodayCompletedGroup()" aria-expanded="${!isTodayCompletedCollapsed}">
          <span class="yt-completed-divider-left">
            <span class="yt-completed-check-dot">${checkIconSvg}</span>
            <span class="yt-completed-divider-title">Completed Today</span>
            <span class="yt-completed-divider-count" id="ytTodayDoneCount">${doneItems.length}</span>
          </span>
          <svg class="yt-completed-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </button>
        <div class="yt-completed-grid">
          ${doneItems.map(i => renderStageSetCardHtml(i, activePl.playlist_name, isStaging, true)).join("")}
        </div>
      </div>
    ` : "";

    setsHtml = `${pendingHtml}${doneSectionHtml}`;
  } else {
    const emptyText = (isToday && ytStageFilter === "pending")
      ? "🎉 All sets in Today's Payload are completed!"
      : "No sets match this filter.";
    setsHtml = ordered.length > 0
      ? ordered.map(i => renderStageSetCardHtml(i, activePl.playlist_name, isStaging, isToday)).join("")
      : `<div style="text-align:center; padding:28px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;">${items.length > 0 ? emptyText : `No sets in "${vis.label}" yet. Tap <strong>+</strong> to stage sets from Library.`}</div>`;
  }

  return `${setsHtml}${getPlaylistAddBtnHtml(activePl.id, activePl.playlist_name)}`;
}

function updateDashboardStageInPlace() {
  const stageEl = document.querySelector("#viewDashboard .yt-playlist-stage");
  const gridEl = stageEl?.querySelector(".yt-stage-grid");
  const activePl = userPlaylists.find(p => String(p.id) === String(activeDashboardPlaylistId));
  if (!stageEl || !gridEl || !activePl) return false;

  syncStageFilterControlsUI(stageEl, ytStageFilter, ytStageSort);
  gridEl.innerHTML = buildDashboardStageGridHtml(activePl);
  if (ytStageSearchQuery) filterYtStageSets(ytStageSearchQuery);
  return true;
}

async function renderHomePlaylists() {
  if (isRenderingPlaylists) {
    pendingPlaylistRender = true;
    return;
  }
  isRenderingPlaylists = true;

  try {
    const deckContainer = document.querySelector("#viewDashboard .mission-deck-container");
    if (!deckContainer) return;
    if (!deckContainer.children.length) renderHomeDeckSkeleton();

    // 🚀 1. COMPILE PINNED BOOSTER STRIP HTML (ABOVE TODAY'S GRID)
    const isSun = isSunday();
    const todayStr = getLocalDateString();
    const boosterAttemptedToday = userAttemptHistory.some(a => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr);
    const boosterLimit = isSun ? 100 : 25;
    const boosterQuestions = await compileMasteryBoosterPool(boosterLimit);
    const qCount = boosterQuestions.length;
    const stripTitle = isSun ? "Sunday Crucible Exam" : "Bonus Mastery Booster";

    const sundayTargetQ = isSun ? (qCount > 0 ? Math.min(50, Math.ceil(qCount * 0.70)) : 0) : 100;
    const sunBestPre = isSun
      ? userAttemptHistory
          .filter(a => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr)
          .reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0)
      : 0;
    const isTileCompleted = isSun
      ? Boolean(dailyPerf?.is_century_hit || (sundayTargetQ > 0 && sunBestPre >= sundayTargetQ))
      : boosterAttemptedToday;

    const boosterRocketSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"></path><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"></path><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"></path><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"></path></svg>`;
    const boosterShieldSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>`;
    const sundayCrownSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"></path><path d="M5 21h14"></path></svg>`;

    let boosterStripHtml = "";
    if (isTileCompleted) {
      boosterStripHtml = `
        <div class="yt-booster-strip is-clean">
          <div class="yt-booster-strip-left">
            <span class="yt-booster-strip-icon">${isSun ? sundayCrownSvg : boosterShieldSvg}</span>
            <div class="yt-booster-strip-text">
              <div class="yt-booster-strip-title">${stripTitle} • Quota Met</div>
              <div class="yt-booster-strip-sub">${qCount} Qs completed • Practice & flashcards unlocked</div>
            </div>
          </div>
          <button type="button" class="btn-yt-booster-go" onclick="openMissionBriefingModal(-1)">Review →</button>
        </div>
      `;
    } else if (qCount > 0) {
      const mistakeCount = boosterQuestions.filter(q => q.isMistake).length;
      const recallCount = qCount - mistakeCount;
      const subText = (isSun && sunBestPre > 0)
        ? `Incomplete (${sunBestPre}/${sundayTargetQ} Qs solved)`
        : `${qCount} Due (${mistakeCount} Mistakes • ${recallCount} Recall)`;
      boosterStripHtml = `
        <div class="yt-booster-strip">
          <div class="yt-booster-strip-left">
            <span class="yt-booster-strip-icon">${isSun ? sundayCrownSvg : boosterRocketSvg}</span>
            <div class="yt-booster-strip-text">
              <div class="yt-booster-strip-title">${stripTitle}</div>
              <div class="yt-booster-strip-sub">${subText}</div>
            </div>
          </div>
          <button type="button" class="btn-yt-booster-go" onclick="openMissionBriefingModal(-1)">Start Booster →</button>
        </div>
      `;
    }

    // 🚀 2. CALCULATE TOMORROW LOAD & RESOLVE ACTIVE PLAYLIST
    let tomorrowLoad = 0;
    const tomorrowList = getSystemPlaylist("Tomorrow");
    if (tomorrowList) {
      userPlaylistItems.filter(pi => String(pi.playlist_id) === String(tomorrowList.id)).forEach(i => {
        const c = catalogMap.get(String(i.test_id));
        tomorrowLoad += c ? (c.total_questions || 10) : 10;
      });
    }

    const orderedPlaylists = [
      ...["Today", "Tomorrow", "This Week", "Starred Sets"].map(n => getSystemPlaylist(n)).filter(Boolean),
      ...userPlaylists.filter(p => !["Today", "Tomorrow", "This Week", "Starred Sets"].includes(p.playlist_name))
    ];

    if (!orderedPlaylists.some(p => String(p.id) === String(activeDashboardPlaylistId))) {
      activeDashboardPlaylistId = orderedPlaylists[0] ? String(orderedPlaylists[0].id) : null;
    }

    const visibleRailPlaylists = orderedPlaylists.filter(p => {
      const isSys = ["Today", "Tomorrow", "This Week", "Starred Sets"].includes(p.playlist_name);
      if (ytPlaylistFilter === "queues") return isSys;
      if (ytPlaylistFilter === "custom") return !isSys;
      return true;
    });

    // 🚀 3. RENDER YOUTUBE STACKED FOLDER RAIL
    const totalCrossStarred = (userStarredQuestions || []).length;
    const crossStarredSubjectsCount = new Set((userStarredQuestions || []).map(s => (s.subject || "General Studies").trim())).size;
    const crossStarredChunksCount = Math.max(1, Math.ceil(totalCrossStarred / 25));
    const crossStarredStripHtml = totalCrossStarred > 0 ? `
      <div class="yt-booster-strip is-starred-cross">
        <div class="yt-booster-strip-left">
          <span class="yt-booster-strip-icon">⭐</span>
          <div class="yt-booster-strip-text">
            <div class="yt-booster-strip-title">Cross-Subject Starred Questions (${totalCrossStarred} Qs)</div>
            <div class="yt-booster-strip-sub">${crossStarredSubjectsCount} ${crossStarredSubjectsCount === 1 ? "Subject" : "Subjects"} • ${crossStarredChunksCount} ${crossStarredChunksCount === 1 ? "Set" : "Sets"} • Exam, Quiz, Cards & Read</div>
          </div>
        </div>
        <button type="button" class="btn-yt-booster-go" onclick="openMissionBriefingModal(-7, false, 0)">Drill Starred →</button>
      </div>
    ` : "";

    const folderRowsHtml = visibleRailPlaylists.map(pl => {
      const items = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(pl.id));
      const isToday = pl.playlist_name === "Today";
      let totalQs = 0;
      let todayDoneCnt = 0;
      items.forEach(i => {
        const c = catalogMap.get(String(i.test_id));
        totalQs += c ? (c.total_questions || 10) : 10;
        if (isToday && isSetAttemptedToday(i.test_id)) todayDoneCnt++;
      });
      const vis = getPlaylistVisualTheme(pl.playlist_name);
      const isActive = String(pl.id) === String(activeDashboardPlaylistId);
      const isSys = Boolean(pl.is_system_playlist || ["Today", "Tomorrow", "This Week", "Starred Sets"].includes(pl.playlist_name));
      const dueRocketSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:-1.5px; margin-right:2px;"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"></path><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"></path><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"></path><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"></path></svg>`;
      const boosterBadge = (isToday && !isTileCompleted && qCount > 0) ? ` • <span class="yt-folder-alert">${dueRocketSvg}${qCount} Due</span>` : "";
      const starredQsTag = (pl.playlist_name === "Starred Sets" && totalCrossStarred > 0) ? ` • ⭐ ${totalCrossStarred} Qs` : "";
      const railSummary = (isToday && items.length > 0)
        ? `${todayDoneCnt}/${items.length} Done • ${totalQs} Qs`
        : `${items.length} Sets • ${totalQs} Qs`;

      return `
        <div class="yt-folder-row ${vis.theme} ${isActive ? "active-yt-playlist" : ""}" onclick="selectDashboardPlaylist('${pl.id}')">
          <div class="yt-thumb-stack">
            <div class="yt-stack-tab-1"></div>
            <div class="yt-stack-tab-2"></div>
            <div class="yt-thumb-cover">
              <span>${vis.icon}</span>
              <span class="yt-thumb-badge">${items.length} ${items.length === 1 ? "set" : "sets"}</span>
            </div>
          </div>
          <div class="yt-folder-info">
            <div class="yt-folder-name">${vis.label}</div>
            <div class="yt-folder-meta">${railSummary}${starredQsTag}${boosterBadge}</div>
          </div>
          <button type="button" class="btn-playlist-dots" onclick="event.stopPropagation(); openPlaylistActionMenu(event, '${pl.id}', '${pl.playlist_name.replace(/'/g, "\\'")}', ${isSys})" title="Playlist Options">${threeDotsSvg}</button>
        </div>
      `;
    }).join("");


    // 🚀 4. RENDER SELECTED PLAYLIST STAGE (3-CATEGORY YOUTUBE ARCHITECTURE)
    const activePl = orderedPlaylists.find(p => String(p.id) === String(activeDashboardPlaylistId)) || orderedPlaylists[0];
    let stageHtml = "";
    if (activePl) {
      const vis = getPlaylistVisualTheme(activePl.playlist_name);
      const isSys = Boolean(activePl.is_system_playlist || ["Today", "Tomorrow", "This Week", "Starred Sets"].includes(activePl.playlist_name));
      const isToday = vis.category === "execution";
      const isStaging = vis.category === "staging";
      const items = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(activePl.id));
      let stageQs = 0;
      let unattCnt = 0, revCnt = 0, mastCnt = 0;
      let doneTodayCnt = 0, pendingTodayCnt = 0;
      items.forEach(i => {
        const m = getSetScoreMeta(i.test_id);
        stageQs += m.qCount;
        if (isToday) {
          if (isSetAttemptedToday(i.test_id)) doneTodayCnt++;
          else pendingTodayCnt++;
        } else {
          if (!m.isAtt) unattCnt++;
          else if (m.status === "mastered") mastCnt++;
          else revCnt++;
        }
      });

      const pNameEsc = activePl.playlist_name.replace(/'/g, "\\'");
      const searchSvg = getSearchIconSvg(17);
      const stageTopBarHtml = buildStageTopBarHtml({
        isOpen: isYtStageSearchOpen,
        wrapId: "ytStageSearchWrap",
        inputId: "ytStageSearchInput",
        openBtnId: "btnYtStageSearchOpen",
        placeholder: `Search in ${vis.label}...`,
        query: ytStageSearchQuery,
        backOnclick: "closeMobilePlaylistStage()",
        backTitle: "Back to Playlists",
        oninputFn: "filterYtStageSets",
        closeOnclick: "toggleYtStageSearch(false)",
        openOnclick: "toggleYtStageSearch(true)",
        extraRightHtml: `<button type="button" class="btn-playlist-dots" onclick="openPlaylistActionMenu(event, '${activePl.id}', '${pNameEsc}', ${isSys})" title="Playlist Options">${threeDotsSvg}</button>`
      });

      const stageFilterBarHtml = buildStageFilterBarHtml({
        scope: "dashboard",
        sortKey: ytStageSort,
        filterKey: ytStageFilter,
        filterFnName: "setYtStageFilter",
        counts: isToday
          ? { all: items.length, pending: pendingTodayCnt, doneToday: doneTodayCnt }
          : { all: items.length, unattempted: unattCnt, revise: revCnt, mastered: mastCnt },
        isTodayChecklist: isToday,
        searchQuery: ytStageSearchQuery,
        deskInputId: "ytDeskStageSearchInput",
        filterSearchFnName: "filterYtStageSets",
        deskClearId: "btnYtDeskSearchClear",
        clearSearchFnName: "clearDeskYtStageSearch",
        searchSvg
      });

      let heroTelemetryHtml = "";
      if (isToday && items.length > 0) {
        const donePct = Math.round((doneTodayCnt / items.length) * 100);
        heroTelemetryHtml = `
          <div class="yt-hero-telemetry-row">
            <span class="yt-hero-status-pill ${doneTodayCnt === items.length ? "pill-ready" : ""}">${doneTodayCnt}/${items.length} Done Today (${donePct}%)</span>
            <div class="yt-hero-progress-track"><div class="yt-hero-progress-fill" style="width:${donePct}%;"></div></div>
          </div>
        `;
      }
      else if (activePl.playlist_name === "Tomorrow") {
        const isReady = stageQs >= 100;
        const badgeText = isReady ? `🎯 100-Q Target Locked` : `⏳ ${Math.max(0, 100 - stageQs)} Qs needed for 100-Q target`;
        heroTelemetryHtml = `
          <div class="yt-hero-telemetry-row">
            <span class="yt-hero-status-pill ${isReady ? "pill-ready" : "pill-warn"}">${badgeText}</span>
          </div>
        `;
      } else if (activePl.playlist_name === "This Week") {
        const rolloverCnt = items.filter(i => i.is_rollover).length;
        if (rolloverCnt > 0) {
          heroTelemetryHtml = `
            <div class="yt-hero-telemetry-row">
              <span class="yt-hero-status-pill pill-warn">⚠️ ${rolloverCnt} Rollover ${rolloverCnt === 1 ? "Set" : "Sets"}</span>
            </div>
          `;
        }
      }

      const primaryCtaLabel = isToday ? "▶ Continue Next" : "▶ Start Next";
      const stageHeaderHtml = `
        <div class="yt-watchlater-hero ${vis.heroClass}">
          <div class="yt-stage-hero-left">
            <div class="yt-hero-artwork" style="background:${vis.artBg};">${vis.icon}</div>
            <div class="yt-stage-title-stack">
              <span class="yt-stage-eyebrow">${vis.tag}</span>
              <h3 class="yt-stage-title">${vis.label}</h3>
              <span class="yt-stage-sub">${items.length} Sets • ${stageQs} Questions</span>
              ${heroTelemetryHtml}
            </div>
          </div>
          <div class="yt-stage-actions">
            <button type="button" class="btn-yt-play-all" onclick="startNextInPlaylist('${activePl.id}')">${items.length > 0 ? primaryCtaLabel : "+ Stage Sets"}</button>
            <button type="button" class="btn-yt-circle-add" onclick="enableLibrarySelectionMode('${activePl.id}', '${pNameEsc}')" title="Add Sets">+</button>
            <button type="button" class="btn-playlist-dots yt-hero-dots-desk" onclick="openPlaylistActionMenu(event, '${activePl.id}', '${pNameEsc}', ${isSys})" title="Playlist Options">${threeDotsSvg}</button>
          </div>
        </div>
        ${stageFilterBarHtml}
      `;

      stageHtml = `
        ${stageTopBarHtml}
        ${stageHeaderHtml}
        ${isToday ? boosterStripHtml : (activePl.playlist_name === "Starred Sets" ? crossStarredStripHtml : "")}
        <div class="yt-stage-grid sets-card-grid">
          ${buildDashboardStageGridHtml(activePl)}
        </div>
      `;
    }

    const prevRailScroll = deckContainer.querySelector(".yt-playlists-rail .yt-folder-list")?.scrollTop || 0;
    const isMobileStageNow = isMobilePlaylistStageOpen && window.innerWidth <= 768;
    const shouldSlideInStage = isMobileStageNow && animateNextMobileStageEntry;
    animateNextMobileStageEntry = false;
    deckContainer.classList.toggle("mobile-stage-open", isMobileStageNow);
    document.body.classList.toggle("mobile-playlist-active", isMobileStageNow);
    deckContainer.innerHTML = `
      <aside class="yt-playlists-rail">
        <div class="yt-rail-header">
          <h4 class="yt-rail-title">Playlists</h4>
          <button type="button" class="btn-yt-new-playlist" onclick="openCreatePlaylistModal(false)">+ New</button>
        </div>
        <div class="yt-filter-chips">
          <button type="button" class="yt-chip ${ytPlaylistFilter === "all" ? "active" : ""}" onclick="setYtPlaylistFilter('all')">All (${orderedPlaylists.length})</button>
          <button type="button" class="yt-chip ${ytPlaylistFilter === "queues" ? "active" : ""}" onclick="setYtPlaylistFilter('queues')">Queues</button>
          <button type="button" class="yt-chip ${ytPlaylistFilter === "custom" ? "active" : ""}" onclick="setYtPlaylistFilter('custom')">Custom</button>
        </div>
        <div class="yt-folder-list">${folderRowsHtml}</div>
      </aside>
      <section class="yt-playlist-stage ${shouldSlideInStage ? "stage-slide-in" : ""}" data-playlist-name="${escapeHtmlText(activePl ? activePl.playlist_name : "Playlist")}">
        ${stageHtml}
      </section>
    `;
    if (prevRailScroll > 0) {
      const newRailList = deckContainer.querySelector(".yt-playlists-rail .yt-folder-list");
      if (newRailList) newRailList.scrollTop = prevRailScroll;
    }

    if (ytStageSearchQuery) filterYtStageSets(ytStageSearchQuery);
    // 🎯 6. DECOUPLED CENTURY BAROMETER TELEMETRY (PURE UNIQUE ATTEMPTS & HONEST MASTERY)
    const actualAttemptedCount = dailyPerf?.total_questions_attempted || 0;
    const todayAttempts = userAttemptHistory.filter(a => getAttemptLocalDate(a.attempt_date) === todayStr && (Number(a.test_id) > 0 || Number(a.test_id) === -6 || (Number(a.test_id) === -1 && isSun)));

    // Unique test_id ke hisab se best mastered count calculate karein (Custom Mock -6 sum hoga)
    const uniqueMasteredSets = new Map();
    let customMockMasteredToday = 0;
    todayAttempts.forEach(a => { 
      const tid = Number(a.test_id);
      let qc = 10;
      if (tid > 0) {
        const c = catalogMap.get(String(tid));
        qc = c ? (c.total_questions || 10) : 10;
      } else {
        qc = (a.total_correct || 0) + (a.total_incorrect || 0) || 100;
      }

      let masteredThisRun = 0;
      if (parseFloat(a.score) >= (qc * 2)) masteredThisRun = qc; 
      else if (a.total_correct) masteredThisRun = a.total_correct;

      if (tid === -6) {
        customMockMasteredToday += masteredThisRun;
      } else {
        const prevMastered = uniqueMasteredSets.get(tid) || 0;
        if (masteredThisRun > prevMastered) {
          uniqueMasteredSets.set(tid, masteredThisRun);
        }
      }
    });

    const todayMasteredQ = Array.from(uniqueMasteredSets.values()).reduce((sum, q) => sum + q, 0) + customMockMasteredToday;
    const sundayCrucibleAtts = todayAttempts.filter(a => Number(a.test_id) === -1);
    const crucibleAttemptedQ = sundayCrucibleAtts.reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0);
    const crucibleCorrectQ = sundayCrucibleAtts.reduce((max, a) => Math.max(max, (a.total_correct || 0)), 0);
    const isSunHit = isSun && (dailyPerf.is_century_hit || (sundayTargetQ > 0 && crucibleAttemptedQ >= sundayTargetQ));
    const isOverdrive = !isSun && actualAttemptedCount >= 100;

    let attPct = 0;
    let masPct = 0;

    if (isSun) {
      if (qCount > 0) {
        attPct = Math.min(100, Math.round((crucibleAttemptedQ / qCount) * 100));
        masPct = Math.min(attPct, Math.round((crucibleCorrectQ / qCount) * 100));
      }
    } else if (actualAttemptedCount >= 100) {
      // 🚀 OVERDRIVE MODE: Scale represents total attempted questions (100% full bar)
      attPct = 100;
      masPct = actualAttemptedCount > 0 ? Math.min(100, Math.round((todayMasteredQ / actualAttemptedCount) * 100)) : 0;
    } else {
      // 🚀 TARGET MODE: Scale represents fixed 100-question baseline target
      attPct = Math.min(100, Math.round((actualAttemptedCount / 100) * 100));
      masPct = Math.min(attPct, Math.round((todayMasteredQ / 100) * 100));
    }

    const attFill = document.getElementById("centuryAttemptedFill"), 
          masFill = document.getElementById("centuryMasteredFill"), 
          meterText = document.getElementById("centuryLoadText"),
          subText = document.getElementById("centurySubtitleText");
    const trackElement = attFill?.parentElement || document.querySelector(".multi-tier-track");

    // (A) Dual-Scale Fills (Green = Correct, Red = Errors)
    if (attFill) attFill.style.width = attPct + "%"; 
    if (masFill) masFill.style.width = masPct + "%";


    // (B) Dynamic Subtitle Scale Indicator
    if (subText) {
      if (isSun) {
        subText.innerText = qCount > 0
          ? `Pool: ${qCount} Qs • Streak Target: ${sundayTargetQ} Qs`
          : "Weekly Review & Mastery Crucible";
      } else if (actualAttemptedCount >= 100) {
        subText.innerText = `Scale: Total Attempted (${actualAttemptedCount} Qs) • Overdrive Active`;
      } else {
        subText.innerText = "100-Question Target & Precision Barometer";
      }
    }

    // (C) Dynamic Legend Telemetry
    const legendEl = document.querySelector(".century-tier-legend");
    if (legendEl) {
      const todayErrors = Math.max(0, actualAttemptedCount - todayMasteredQ);
      if (isSun) {
        const sunErrors = Math.max(0, crucibleAttemptedQ - crucibleCorrectQ);
        const sunRemaining = Math.max(0, qCount - crucibleAttemptedQ);
        legendEl.innerHTML = `
          <span class="tier-legend-item"><span class="tier-dot tier-dot-mastered"></span> Correct (${crucibleCorrectQ})</span>
          <span class="tier-legend-item"><span class="tier-dot tier-dot-error"></span> Errors (${sunErrors})</span>
          <span class="tier-legend-item"><span class="tier-dot tier-dot-remaining"></span> Left (${sunRemaining})</span>
          ${isSunHit ? `<span class="tier-legend-item" style="color:var(--warning-dark); font-family:var(--font-mono); font-weight:800;">👑 Target Met</span>` : ''}
        `;
      } else if (actualAttemptedCount >= 100) {
        legendEl.innerHTML = `
          <span class="tier-legend-item"><span class="tier-dot tier-dot-mastered"></span> Correct (${todayMasteredQ})</span>
          <span class="tier-legend-item"><span class="tier-dot tier-dot-error"></span> Errors (${todayErrors})</span>
          <span class="tier-legend-item" style="color:var(--warning-dark); font-family:var(--font-mono); font-weight:800;">⚡ Overdrive (${actualAttemptedCount} Qs Scale)</span>
        `;
      } else {
        const remCount = Math.max(0, 100 - actualAttemptedCount);
        legendEl.innerHTML = `
          <span class="tier-legend-item"><span class="tier-dot tier-dot-mastered"></span> Correct (${todayMasteredQ})</span>
          <span class="tier-legend-item"><span class="tier-dot tier-dot-error"></span> Errors (${todayErrors})</span>
          <span class="tier-legend-item"><span class="tier-dot tier-dot-remaining"></span> Deficit (${remCount})</span>
        `;
      }
    }

    // (D) 🚀 Zebra Crossing Laser Beam + Sunday Target Milestone Marker
    if (trackElement) {
      trackElement.style.position = "relative";
      trackElement.classList.toggle("hyperdrive-active-track", isOverdrive);
      const existingBeam = trackElement.querySelector(".hyperdrive-physical-beam");
      if (isOverdrive) {
        if (!existingBeam) {
          const beamLayer = document.createElement("div");
          beamLayer.className = "hyperdrive-physical-beam";
          beamLayer.innerHTML = `<div class="hyperdrive-flare-head"></div>`;
          trackElement.appendChild(beamLayer);
        }
      } else if (existingBeam) {
        existingBeam.remove();
      }

      // 👑 Sunday Streak Target Vertical Marker Line on Full-Pool Track
      let targetMarker = trackElement.querySelector(".sunday-target-marker");
      const markerPct = (isSun && qCount > 0) ? Math.min(100, Math.round((sundayTargetQ / qCount) * 100)) : 0;
      if (isSun && markerPct > 0 && markerPct < 100) {
        if (!targetMarker) {
          targetMarker = document.createElement("div");
          targetMarker.className = "sunday-target-marker";
          trackElement.appendChild(targetMarker);
        }
        targetMarker.title = `Streak Target: ${sundayTargetQ} Qs`;
        targetMarker.style.cssText = `position:absolute; top:-2px; bottom:-2px; left:${markerPct}%; width:2px; background:${isSunHit ? '#15803d' : '#b45309'}; box-shadow:0 0 0 1px rgba(255,255,255,0.85); z-index:4; pointer-events:none; border-radius:2px; transform:translateX(-50%);`;
      } else if (targetMarker) {
        targetMarker.remove();
      }
    }

    // (E) 🛰️ Dedicated Slot mein Beacon update karein
    const beaconSlot = document.getElementById("milestoneBeaconSlot");
    if (beaconSlot) {
      const beaconScore = isSun ? (isSunHit ? Math.max(100, actualAttemptedCount) : 0) : actualAttemptedCount;
      beaconSlot.innerHTML = getMilestoneBeaconHtml(beaconScore);
    }

    // 🎯 cMeter mein 4-Tier Crisp Telemetry Pills rahengi
    if (meterText) {
      meterText.innerHTML = isSun
        ? getMilestoneTelemetryHtml(crucibleAttemptedQ, crucibleCorrectQ, true, isSunHit, qCount)
        : getMilestoneTelemetryHtml(actualAttemptedCount, todayMasteredQ, false, false, 0);
    }

    if (currentCandidate?.roll_number) {
      appStorage.set("tomorrow_load_" + currentCandidate.roll_number, tomorrowLoad);
    }
  } finally {
    isRenderingPlaylists = false;
    if (pendingPlaylistRender) {
      pendingPlaylistRender = false;
      renderHomePlaylists();
    }
  }
}

// ==========================================================================
// 🚀 REFINED SELECTION MODE: FAST DOMAIN SCROLLER & FLOATING DOCK ENGINE
// ==========================================================================
let toastTimer = null;
let lastRemovedPayload = null;
window.showSelectionToast = function(msg, undoCallback = null) {
  const toast = document.getElementById("selectionToast");
  if (!toast) return;

  let contentWrap = toast.querySelector(".selection-toast-content");
  if (!contentWrap) {
    contentWrap = document.createElement("div");
    contentWrap.className = "selection-toast-content";
    toast.appendChild(contentWrap);
  }

  let msgEl = document.getElementById("selectionToastText") || contentWrap.querySelector(".toast-message");
  if (!msgEl) {
    msgEl = document.createElement("span");
    msgEl.id = "selectionToastText";
    msgEl.className = "toast-message";
    contentWrap.appendChild(msgEl);
  }
  msgEl.innerText = msg;

  let undoBtn = document.getElementById("btnToastUndo") || contentWrap.querySelector(".btn-toast-undo");
  if (!undoBtn) {
    undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.id = "btnToastUndo";
    undoBtn.className = "btn-toast-undo";
    undoBtn.innerText = "UNDO";
    contentWrap.appendChild(undoBtn);
  }

  if (undoCallback && typeof undoCallback === "function") {
    undoBtn.style.setProperty("display", "inline-flex", "important");
    undoBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      undoCallback();
      toast.classList.remove("show");
      setTimeout(() => { toast.style.display = "none"; }, 250);
    };
  } else {
    undoBtn.style.setProperty("display", "none", "important");
    undoBtn.onclick = null;
  }

  toast.style.setProperty("display", "flex", "important");
  void toast.offsetWidth;
  toast.classList.add("show");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => {
      if (!toast.classList.contains("show")) toast.style.setProperty("display", "none", "important");
    }, 250);
  }, 5000);
};

function autoExpandPlaylistCard(pName) {
  if (!pName) return false;
  const nameClean = pName.trim().toLowerCase();
  const matched = userPlaylists.find(p => (p.playlist_name || "").trim().toLowerCase() === nameClean);
  if (!matched) return false;
  if (window.innerWidth <= 768) {
    openMobilePlaylistStage(matched.id, true);
  } else {
    activeDashboardPlaylistId = String(matched.id);
    renderHomePlaylists();
  }
  return true;
}

window.setYtPlaylistFilter = function(filterKey) {
  ytPlaylistFilter = filterKey || "all";
  renderHomePlaylists();
};

window.setYtStageFilter = function(filterKey) {
  const next = filterKey || "all";
  if (ytStageFilter === next) return;
  ytStageFilter = next;
  if (!updateDashboardStageInPlace()) renderHomePlaylists();
};


window.toggleTodayCompletedGroup = function() {
  isTodayCompletedCollapsed = !isTodayCompletedCollapsed;
  appStorage.set("today_completed_collapsed", isTodayCompletedCollapsed ? "true" : "false");
  const group = document.getElementById("ytTodayDoneGroup");
  if (group) {
    group.classList.toggle("is-collapsed", isTodayCompletedCollapsed);
    const btn = group.querySelector(".yt-completed-divider");
    if (btn) btn.setAttribute("aria-expanded", String(!isTodayCompletedCollapsed));
  }
};


window.toggleYtStageSearch = (openState) => toggleStageSearchByScope("dashboard", openState);
window.clearDeskYtStageSearch = () => clearDeskStageSearchByScope("dashboard");
window.filterYtStageSets = (rawQuery) => filterStageSetsByScope("dashboard", rawQuery);

window.selectDashboardPlaylist = function(pId) {
  const isSame = String(activeDashboardPlaylistId) === String(pId);
  if (isSame && window.innerWidth > 768) return;
  if (!isSame) {
    ytStageFilter = "all";
    ytStageSort = "default";
    ytStageSearchQuery = "";
    isYtStageSearchOpen = false;
  }
  activeDashboardPlaylistId = String(pId);
  if (window.innerWidth <= 768) {
    openMobilePlaylistStage(pId, true);
  } else {
    renderHomePlaylists();
  }
};


window.openMobilePlaylistStage = function(pId, pushHistory = true) {
  if (String(activeDashboardPlaylistId) !== String(pId)) {
    ytStageFilter = "all";
    ytStageSort = "default";
    ytStageSearchQuery = "";
    isYtStageSearchOpen = false;
  }
  activeDashboardPlaylistId = String(pId);
  isMobilePlaylistStageOpen = true;
  animateNextMobileStageEntry = true;
  document.body.classList.add("mobile-playlist-active");
  renderHomePlaylists();

  const deck = document.querySelector("#viewDashboard .mission-deck-container");
  if (deck) deck.classList.add("mobile-stage-open");
  window.scrollTo({ top: 0, behavior: "instant" });
  if (pushHistory) {
    history.pushState({ page: "playlist-detail", view: "viewDashboard", playlistId: String(pId) }, "", "#playlist_" + encodeURIComponent(String(pId)));
  }
};

window.closeMobilePlaylistStage = function(fromPopState = false) {
  if (!fromPopState && history.state?.page === "playlist-detail") {
    return history.back();
  }
  isMobilePlaylistStageOpen = false;
  ytStageSearchQuery = "";
  isYtStageSearchOpen = false;
  document.body.classList.remove("mobile-playlist-active");
  const deck = document.querySelector("#viewDashboard .mission-deck-container");
  if (deck) deck.classList.remove("mobile-stage-open");
  renderHomePlaylists();
};

window.startNextInPlaylist = function(pId) {
  const pl = userPlaylists.find(p => String(p.id) === String(pId));
  if (!pl) return;
  const items = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(pId));
  if (!items.length) {
    return enableLibrarySelectionMode(pl.id, pl.playlist_name);
  }
  const isTodayPl = pl.playlist_name === "Today";
  const filteredPool = orderStageItems(items, isTodayPl, ytStageFilter, ytStageSort);
  const pool = filteredPool.length ? filteredPool : orderStageItems(items, isTodayPl, "all", ytStageSort);
  const nextItem = isTodayPl
    ? (pool.find(it => !isSetAttemptedToday(it.test_id)) || pool[0])
    : (ytStageSort === "default" ? (pool.find(it => !getSetScoreMeta(it.test_id).isAtt) || pool[0]) : pool[0]);
  openMissionBriefingModal(nextItem.test_id);
};


window.moveSetToToday = async function(event, fromPlaylistId, testId) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  if (!currentCandidate) return;
  const roll = currentCandidate.roll_number;
  const todayList = getSystemPlaylist("Today");
  if (!todayList || String(todayList.id) === String(fromPlaylistId)) return;
  const numTestId = Number(testId) || testId;
  const alreadyInToday = userPlaylistItems.some(pi => String(pi.playlist_id) === String(todayList.id) && String(pi.test_id) === String(numTestId));
  const backupItems = userPlaylistItems.map(pi => ({ ...pi }));

  userPlaylistItems = userPlaylistItems.filter(pi => !(String(pi.playlist_id) === String(fromPlaylistId) && String(pi.test_id) === String(numTestId)));
  if (!alreadyInToday) {
    userPlaylistItems.push({ playlist_id: todayList.id, test_id: numTestId, student_roll: roll, is_rollover: false });
  }
  appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);

  syncPlaylistTelemetryInPlace(fromPlaylistId, true, numTestId);
  syncPlaylistTelemetryInPlace(todayList.id, false, numTestId);

  showSelectionToast(`Moved to "Today's Payload"`, async () => {
    userPlaylistItems = backupItems;
    appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);
    renderHomePlaylists();
    await supabaseClient.from("playlist_items").upsert({ playlist_id: fromPlaylistId, test_id: numTestId, student_roll: roll });
    if (!alreadyInToday) {
      await supabaseClient.from("playlist_items").delete().match({ playlist_id: todayList.id, test_id: numTestId, student_roll: roll });
    }
    showSelectionToast("Move undone");
  });

  try {
    await supabaseClient.from("playlist_items").delete().match({ playlist_id: fromPlaylistId, test_id: numTestId, student_roll: roll });
    if (!alreadyInToday) {
      await supabaseClient.from("playlist_items").insert({ playlist_id: todayList.id, test_id: numTestId, student_roll: roll });
    }
  } catch (err) {
    console.error("Move to Today sync failed:", err);
  }
};

function renderStageSetCardHtml(item, pName, isStagingQueue = false, isTodayChecklist = false) {
  return buildCatalogSetCardHtml(item.test_id, {
    fallbackSubject: "GEN",
    isRollover: Boolean(item.is_rollover),
    playlistContext: { id: item.playlist_id, name: pName },
    isStagingQueue,
    isTodayChecklist
  });
}


window.openPlaylistBottomSheet = function(testId) {
  selectedTestForPlaylist = testId;
  const bs = document.getElementById("playlistBottomSheet"), overlay = document.getElementById("playlistBottomSheetOverlay"), opts = document.getElementById("bottomSheetOptionsContainer");
  if (!bs || !opts) return;
  let html = "";
  userPlaylists.forEach(p => {
    const inList = userPlaylistItems.some(pi => String(pi.playlist_id) === String(p.id) && String(pi.test_id) === String(testId));
    const icon = p.playlist_name === 'Today' ? '🔥' : 
                 (p.playlist_name === 'Tomorrow' ? '⏳' : 
                 (p.playlist_name === 'This Week' ? '📅' : 
                 (p.playlist_name === 'Starred Sets' ? '⭐' : '📁')));
                 
    const bookmarkSvg = inList
      ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="var(--tcs-blue-accent)" stroke="var(--tcs-blue-accent)" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path><polyline points="9 10 12 13 16 8" stroke="#ffffff" stroke-width="2" fill="none"></polyline></svg>`
      : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;
    html += `
      <div class="playlist-select-row" onclick="togglePlaylistMembership('${p.id}', ${testId}, ${inList})">
        <div class="playlist-select-left"><span class="playlist-select-icon">${icon}</span><span class="playlist-select-title">${p.playlist_name}</span></div>
        <div style="display:flex; align-items:center; gap:8px;">${inList ? '<span style="color:var(--success-dark); font-weight:800; font-size:11.5px; letter-spacing:0.3px;">SAVED</span>' : ''}<span class="playlist-select-checkbox">${bookmarkSvg}</span></div>
      </div>
    `;
  });
  opts.innerHTML = html;
  showBottomSheetDrawer(overlay, bs);
};


function openBottomSheetDrawer(overlayId, sheetId, closeFn) {
  let overlay = document.getElementById(overlayId);
  let sheet = document.getElementById(sheetId);

  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = overlayId;
    overlay.className = "drawer-overlay";
    overlay.onclick = closeFn;
    document.body.appendChild(overlay);
  }

  if (!sheet) {
    sheet = document.createElement("div");
    sheet.id = sheetId;
    sheet.className = "playlist-bottom-sheet";
    document.body.appendChild(sheet);
  }

  return { overlay, sheet };
}

function showBottomSheetDrawer(overlay, sheet) {
  if (!overlay || !sheet) return;
  overlay.style.display = "block";
  overlay.style.pointerEvents = "auto";
  overlay.classList.add("open");
  sheet.style.visibility = "visible";
  requestAnimationFrame(() => {
    sheet.style.bottom = "0";
  });
}

function closeBottomSheetDrawer(overlayId, sheetId) {
  const overlay = document.getElementById(overlayId);
  const sheet = document.getElementById(sheetId);
  if (sheet) {
    sheet.style.bottom = "-100%";
    setTimeout(() => {
      if (sheet.style.bottom === "-100%") sheet.style.visibility = "hidden";
    }, 300);
  }
  if (overlay) {
    overlay.classList.remove("open");
    overlay.style.pointerEvents = "none";
    setTimeout(() => {
      if (!overlay.classList.contains("open")) overlay.style.display = "none";
    }, 250);
  }
}

window.closePlaylistBottomSheet = () => closeBottomSheetDrawer("playlistBottomSheetOverlay", "playlistBottomSheet");

function syncStarButtonsVisual(testId, isStarred, animatePop = false) {
  document.querySelectorAll(`.btn-star-set[data-test-id="${testId}"]`).forEach(btn => {
    btn.classList.toggle("starred", isStarred);
    btn.title = isStarred ? "Unstar set" : "Star set";
    if (animatePop) {
      btn.classList.remove("star-just-toggled");
      void btn.offsetWidth;
      btn.classList.add("star-just-toggled");
      setTimeout(() => btn.classList.remove("star-just-toggled"), 460);
    }
  });
}

function syncPlaylistTelemetryInPlace(pId, wasRemoved, testId = null) {
  const pl = userPlaylists.find(p => String(p.id) === String(pId));
  if (!pl) return false;

  const isTodayPl = pl.playlist_name === "Today";
  const items = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(pId));
  let totalQs = 0;
  let unattCnt = 0, revCnt = 0, mastCnt = 0;
  let doneTodayCnt = 0, pendingTodayCnt = 0;
  items.forEach(i => {
    const m = getSetScoreMeta(i.test_id);
    totalQs += m.qCount;
    if (isTodayPl) {
      if (isSetAttemptedToday(i.test_id)) doneTodayCnt++;
      else pendingTodayCnt++;
    } else {
      if (!m.isAtt) unattCnt++;
      else if (m.status === "mastered") mastCnt++;
      else revCnt++;
    }
  });

  // 1. Update Left Rail Folder Row in-place (No DOM destruction)
  const railRow = document.querySelector(`.yt-playlists-rail .yt-folder-row[onclick*="'${pId}'"]`);
  if (railRow) {
    const badge = railRow.querySelector(".yt-thumb-badge");
    if (badge) badge.innerText = `${items.length} ${items.length === 1 ? "set" : "sets"}`;
    const metaEl = railRow.querySelector(".yt-folder-meta");
    if (metaEl) {
      const totalCrossStarred = (userStarredQuestions || []).length;
      const starredQsTag = (pl.playlist_name === "Starred Sets" && totalCrossStarred > 0) ? ` • ⭐ ${totalCrossStarred} Qs` : "";
      const railSummary = (isTodayPl && items.length > 0)
        ? `${doneTodayCnt}/${items.length} Done • ${totalQs} Qs`
        : `${items.length} Sets • ${totalQs} Qs`;
      metaEl.innerText = `${railSummary}${starredQsTag}`;
    }
  }


  // 2. If this playlist is NOT currently open on stage, no stage rebuild needed
  const isStageOpenForThis = String(activeDashboardPlaylistId) === String(pId);
  if (!isStageOpenForThis) return true;

  // 3. If it IS currently open on stage and an item was removed, remove card (if still in DOM) & update counts in-place
  if (wasRemoved) {
    if (testId !== null) {
      const leftoverCard = document.querySelector(`.yt-playlist-stage .swipe-item-wrapper[data-playlist-id="${pId}"][data-test-id="${testId}"]`);
      if (leftoverCard) {
        animateAndRemoveWrapper(leftoverCard, () => leftoverCard.remove());
      }
    }

    const stageSub = document.querySelector(".yt-playlist-stage .yt-stage-sub");
    if (stageSub) stageSub.innerText = `${items.length} Sets • ${totalQs} Questions`;

    if (isTodayPl) {
      const telemetryRow = document.querySelector(".yt-playlist-stage .yt-hero-telemetry-row");
      if (telemetryRow) {
        if (items.length === 0) {
          telemetryRow.remove();
        } else {
          const donePct = Math.round((doneTodayCnt / items.length) * 100);
          const pill = telemetryRow.querySelector(".yt-hero-status-pill");
          const fill = telemetryRow.querySelector(".yt-hero-progress-fill");
          if (pill) {
            pill.innerText = `${doneTodayCnt}/${items.length} Done Today (${donePct}%)`;
            pill.classList.toggle("pill-ready", doneTodayCnt === items.length);
          }
          if (fill) fill.style.width = `${donePct}%`;
        }
      }

      const doneGroup = document.getElementById("ytTodayDoneGroup");
      if (doneGroup) {
        if (doneTodayCnt === 0) {
          doneGroup.remove();
        } else {
          const cntEl = doneGroup.querySelector("#ytTodayDoneCount");
          if (cntEl) cntEl.innerText = String(doneTodayCnt);
        }
      }
      const stageGridEl = document.querySelector(".yt-playlist-stage .yt-stage-grid");
      if (stageGridEl && ytStageFilter === "all" && pendingTodayCnt === 0 && doneTodayCnt > 0 && !stageGridEl.querySelector(".yt-today-all-done-banner")) {
        const banner = document.createElement("div");
        banner.className = "yt-today-all-done-banner";
        banner.innerText = `🎉 All ${doneTodayCnt} ${doneTodayCnt === 1 ? "set" : "sets"} in Today's Payload completed!`;
        stageGridEl.insertBefore(banner, doneGroup || stageGridEl.firstChild);
      }
    }

    const chips = document.querySelectorAll(".yt-playlist-stage .yt-stage-filter-bar .yt-chip:not(.btn-yt-sort-pill)");
    if (isTodayPl && chips.length >= 3) {
      chips[0].innerText = `All (${items.length})`;
      chips[1].innerText = `Pending (${pendingTodayCnt})`;
      chips[2].innerText = `Done Today (${doneTodayCnt})`;
    } else if (!isTodayPl && chips.length >= 4) {
      chips[0].innerText = `All (${items.length})`;
      chips[1].innerText = `Unattempted (${unattCnt})`;
      chips[2].innerText = `Revise (${revCnt})`;
      chips[3].innerText = `Mastered (${mastCnt})`;
    }

    const stageGrid = document.querySelector(".yt-playlist-stage .yt-stage-grid");
    if (stageGrid && items.length === 0 && !stageGrid.querySelector(".yt-empty-stage-msg")) {
      const vis = getPlaylistVisualTheme(pl.playlist_name);
      const emptyDiv = document.createElement("div");
      emptyDiv.className = "yt-empty-stage-msg";
      emptyDiv.style.cssText = "text-align:center; padding:28px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;";
      emptyDiv.innerHTML = `No sets in "${vis.label}" yet. Tap <strong>+</strong> to stage sets from Library.`;
      stageGrid.insertBefore(emptyDiv, stageGrid.querySelector(".btn-create-playlist-trigger") || null);
    }
    return true;
  }

  return false;
}

window.togglePlaylistMembership = async function(pId, testId, inList, skipFullRerender = false) {
  if (!currentCandidate) return;
  const roll = currentCandidate.roll_number;

  // 1. Instant 0ms Local Memory Toggle (String-safe comparison)
  if (inList) {
    userPlaylistItems = userPlaylistItems.filter(
      pi => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId))
    );
  } else {
    userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
  }

  appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);

  // 2. Star Icon State Sync
  const starredList = getSystemPlaylist('Starred Sets');
  if (starredList && String(starredList.id) === String(pId)) {
    syncStarButtonsVisual(testId, !inList, true);
  }

  // 3. Bottom Sheet Sync
  const overlay = document.getElementById("playlistBottomSheetOverlay");
  if (overlay && overlay.classList.contains("open")) {
    openPlaylistBottomSheet(testId);
    const plObj = userPlaylists.find(p => String(p.id) === String(pId));
    const plName = plObj ? plObj.playlist_name : "Playlist";
    if (inList) {
      lastRemovedPayload = { pId, testId: Number(testId) || testId, pName: plName };
      showSelectionToast(`Removed from "${plName}"`, window.triggerUndoPlaylistRemove);
    } else {
      showSelectionToast(`Added to "${plName}"`);
    }
  }

  const handledInPlace = syncPlaylistTelemetryInPlace(pId, inList, testId);
  if (!handledInPlace && !skipFullRerender) {
    renderHomePlaylists();
  }

  // 4. Background Cloud Sync with Revert Handling
  try {
    if (inList) {
      const { error: delErr } = await supabaseClient
        .from("playlist_items")
        .delete()
        .eq("playlist_id", pId)
        .eq("test_id", testId)
        .eq("student_roll", roll);
      if (delErr) throw delErr;
    } else {
      const { error: insErr } = await supabaseClient
        .from("playlist_items")
        .insert({ playlist_id: pId, test_id: testId, student_roll: roll });
      if (insErr) throw insErr;
    }
  } catch (err) { 
    console.error("Cloud playlist sync failed, reverting:", err); 
    
    if (inList) { 
      userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll }); 
    } else { 
      userPlaylistItems = userPlaylistItems.filter(
        pi => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId))
      ); 
    } 

    appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);

    if (starredList && String(starredList.id) === String(pId)) {
      syncStarButtonsVisual(testId, inList, false);
    }

    if (overlay && overlay.classList.contains("open")) {
      openPlaylistBottomSheet(testId);
    }
    if (!syncPlaylistTelemetryInPlace(pId, !inList, testId)) {
      renderHomePlaylists();
    }
    showSelectionToast("Network sync failed. Changes reverted."); 
  }
};

// ==========================================================================
// 9. TELEMETRY, MISTAKE BANK & DEDUPLICATED NATURAL DICTIONARY SORT
// ==========================================================================
async function fetchWeakQuestions() {
  if (!currentCandidate?.roll_number) return;
  const roll = currentCandidate.roll_number;
  try {
    // 1. Lightweight paginated stats fetch (skips heavy question_data JSONB)
    const weakQs = [];
    let from = 0;
    const step = 1000;
    while (true) {
      const { data: chunk, error } = await supabaseClient
        .from("student_question_stats")
        .select("id, question_id, subject, times_wrong, times_correct, mastery_streak, next_review_at, last_attempt_date")
        .eq("student_roll", roll)
        .range(from, from + step - 1);
      if (error || !Array.isArray(chunk)) break;
      weakQs.push(...chunk);
      if (chunk.length < step) break;
      from += step;
    }

    // 2. Hydrate live question text ONLY for active unmastered mistakes (streak < 4)
    const activeUnmasteredIds = Array.from(new Set(
      weakQs
        .filter(q => (q.times_wrong || 0) > 0 && (q.mastery_streak || 0) < 4 && q.question_id)
        .map(q => String(q.question_id))
    ));

    const missingIds = activeUnmasteredIds.filter(id => !_questionHydrationCache.has(id));
    let allChunksOk = true;

    if (missingIds.length > 0) {
      const CHUNK = 150;
      const chunkPromises = [];
      for (let i = 0; i < missingIds.length; i += CHUNK) {
        const slice = missingIds.slice(i, i + CHUNK);
        chunkPromises.push(
          supabaseClient
            .from("questions")
            .select("id, content, options, correct_answer, explanation")
            .in("id", slice)
        );
      }
      const results = await Promise.all(chunkPromises);
      results.forEach(({ data, error }) => {
        if (error || !Array.isArray(data)) {
          allChunksOk = false;
        } else {
          data.forEach(f => _questionHydrationCache.set(String(f.id), f));
        }
      });
    }

    const orphanStatIds = [];
    userWeakQuestions = weakQs.reduce((acc, wq) => {
      const isActiveMistake = (wq.times_wrong || 0) > 0 && (wq.mastery_streak || 0) < 4;
      if (!isActiveMistake) {
        acc.push(wq);
        return acc;
      }
      const liveQ = _questionHydrationCache.get(String(wq.question_id));
      if (liveQ) {
        acc.push({ ...wq, question_data: liveQ });
      } else if (allChunksOk && wq.id) {
        orphanStatIds.push(wq.id);
      }
      return acc;
    }, []);

    if (orphanStatIds.length > 0) {
      supabaseClient.from("student_question_stats").delete().in("id", orphanStatIds).then(() => {});
    }
    cachedBoosterPool = null;
  } catch (err) {
    console.error("Mistake Bank Load Error:", err);
  }
}

// 🚀 CENTRALIZED LEITNER MISTAKE TELEMETRY COMPILER
function getSubjectMistakeTelemetry(subName) {
  const activeClean = (subName || activeSubject || "").trim().toLowerCase();
  const now = new Date();

  const allMistakes = (userWeakQuestions || []).filter(q => 
    (q.subject || "").trim().toLowerCase() === activeClean &&
    (q.times_wrong || 0) > 0 && 
    (q.mastery_streak || 0) < 4
  );

  const dueMistakes = allMistakes.filter(q => !q.next_review_at || new Date(q.next_review_at) <= now);
  
  // 🎯 FIX: (q.times_wrong || 0) > 0 check add kiya taaki analytics aur vault tally karein
  const clearedCount = (userWeakQuestions || []).filter(q => 
    (q.subject || "").trim().toLowerCase() === activeClean &&
    (q.times_wrong || 0) > 0 &&
    (q.mastery_streak || 0) >= 4
  ).length;

  const loopCount = allMistakes.filter(q => (q.mastery_streak || 0) > 0).length;
  const freshCount = allMistakes.filter(q => (q.mastery_streak || 0) === 0).length;
  const dueCount = dueMistakes.length;
  const inReviewCount = allMistakes.length;
  const durationMins = Math.max(3, Math.ceil((dueCount || inReviewCount) * 0.6));

  return { allMistakes, dueMistakes, dueCount, inReviewCount, loopCount, freshCount, clearedCount, durationMins };
}


async function fetchTestCatalog() {
  const hub = document.getElementById("subjectHubContainer"); 
  if (!hub) return;

  const isLibVisible = document.getElementById("viewLibrary")?.style.display === "flex";
  if (catalogData.length > 0) {
    if (isLibVisible) renderSubjectHubGrid();
  } else {
    const isCompact = getSubjectHubViewMode() === "compact";
    hub.classList.toggle("is-compact-view", isCompact);
    hub.innerHTML = renderMatrixCompilingState(isCompact);
  }
  
  let allCat = [];
  let from = 0;
  const step = 1000;
  while (true) {
    const { data: catChunk, error: catErr } = await supabaseClient
      .from("view_test_catalog")
      .select("*")
      .range(from, from + step - 1);

    if (catErr) {
      console.error("Catalog fetch error:", catErr);
      break;
    }
    if (!catChunk || catChunk.length === 0) break;
    allCat = allCat.concat(catChunk);
    if (catChunk.length < step) break;
    from += step;
  }

  if (allCat.length === 0) {
    hub.innerHTML = "<p style='padding:20px; color:var(--danger);'>Catalog failed to load.</p>";
    return;
  }

  const unique = [], seen = new Set();
  allCat.forEach(r => { 
    const id = String(r.test_id); 
    if (!seen.has(id)) { 
      seen.add(id); 
      r.subject = (r.subject || "General Studies").trim(); 
      r.topic = (r.topic || "Core Practice").trim(); 
      unique.push(r); 
    } 
  });
  catalogData = unique;
  appStorage.setJSON("cache_catalog_data", catalogData);
  await syncAttemptHistory(false);
  rebuildDataIndexes();

  if (catalogData.length > 0) {
    if (userPlaylistItems.length > 0 && currentCandidate?.roll_number) {
      const validItems = userPlaylistItems.filter(pi => catalogMap.has(String(pi.test_id)));
      if (validItems.length !== userPlaylistItems.length) {
        const orphanTestIds = [...new Set(userPlaylistItems.filter(pi => !catalogMap.has(String(pi.test_id))).map(pi => pi.test_id))];
        userPlaylistItems = validItems;
        appStorage.setJSON("cache_playlist_items_" + currentCandidate.roll_number, userPlaylistItems);
        supabaseClient.from("playlist_items").delete().eq("student_roll", currentCandidate.roll_number).in("test_id", orphanTestIds).then(() => {});
      }
    }

    const validTopicKeys = new Set(catalogData.map(r => makeSubtopicPinKey(r.subject, r.topic)));
    const prunedSets = pinnedState.sets.filter(tid => catalogMap.has(String(tid)));
    const prunedTopics = pinnedState.subtopics.filter(k => validTopicKeys.has(k));
    if (prunedSets.length !== pinnedState.sets.length || prunedTopics.length !== pinnedState.subtopics.length) {
      pinnedState.sets = prunedSets;
      pinnedState.subtopics = prunedTopics;
      saveCandidatePinnedState();
    }
  }

  renderPinnedSubtopicsShelf();
  renderSubjectHubGrid();
}

function getSortedCatalogSubjects() {
  if (!sortedCatalogSubjects.length && catalogData.length) rebuildDataIndexes();
  return [...sortedCatalogSubjects];
}


async function hydrateStarredQuestionIds(questionIds) {
  const missingIds = Array.from(new Set((questionIds || []).map(id => String(id)))).filter(id => !_questionHydrationCache.has(id));
  if (!missingIds.length) return;

  const { data: freshRows, error } = await supabaseClient
    .from("questions")
    .select("id, content, options, correct_answer, explanation")
    .in("id", missingIds);
  if (error) throw error;
  (freshRows || []).forEach(row => _questionHydrationCache.set(String(row.id), row));

  const deadIds = missingIds.filter(id => !_questionHydrationCache.has(id));
  if (deadIds.length > 0 && currentCandidate?.roll_number) {
    const deadSet = new Set(deadIds);
    deadIds.forEach(id => userStarredQuestionIdSet.delete(id));
    userStarredQuestions = (userStarredQuestions || []).filter(s => !deadSet.has(String(s.question_id)));
    appStorage.setJSON("cache_starred_questions_" + currentCandidate.roll_number, userStarredQuestions);
    refreshLibraryExplorerIfVisible();
    supabaseClient.from("starred_questions").delete().eq("student_roll", currentCandidate.roll_number).in("question_id", deadIds).then(() => {});
  }
}

// 🚀 PRODUCTION-GRADE LEITNER SRS GATEKEEPER
const REVIEW_INTERVALS_DAYS = [1, 3, 6, 15];

async function syncMistakeBank(payloads) {
  if (!payloads?.length || !currentCandidate?.roll_number) return;
  try {
    const roll = currentCandidate.roll_number;
    const dedupedPayloads = new Map();
    payloads.forEach(p => {
      const qId = p.question_id ? String(p.question_id) : String(Math.abs((p.question_data?.content || "").length * 999));
      dedupedPayloads.set(qId, p);
    });
    const qIds = Array.from(dedupedPayloads.keys());

    const { data: existingRows } = await supabaseClient
      .from("student_question_stats")
      .select("id, question_id, times_wrong, times_correct, mastery_streak, next_review_at")
      .eq("student_roll", roll)
      .in("question_id", qIds);

    const exMap = new Map((existingRows || []).map(r => [String(r.question_id), r]));
    const updateRows = [];
    const inserts = [];
    const now = new Date();
    const nowIso = now.toISOString();

    for (const [qId, p] of dedupedPayloads.entries()) {
      const ex = exMap.get(qId);

      if (ex) {
        // 🎯 1. TIME GATEKEEPER: Check if card was due today
        const isDue = !ex.next_review_at || new Date(ex.next_review_at) <= now;
        let nStreak = ex.mastery_streak || 0;
        let nRevIso = ex.next_review_at;

        if (p.isCorrect) {
          if (isDue) {
            nStreak = Math.min(4, nStreak + 1);
            let nRev = new Date();
            if (nStreak < 4) {
              nRev.setDate(nRev.getDate() + REVIEW_INTERVALS_DAYS[nStreak - 1]);
              nRev.setHours(0, 0, 0, 0);
              nRevIso = nRev.toISOString();
            } else {
              nRev.setFullYear(nRev.getFullYear() + 100);
              nRevIso = nRev.toISOString();
            }
          }
        } else {
          nStreak = 0;
          let nRev = new Date();
          nRev.setDate(nRev.getDate() + 1);
          nRev.setHours(0, 0, 0, 0);
          nRevIso = nRev.toISOString();
        }

        updateRows.push({
          id: ex.id,
          student_roll: roll,
          question_id: qId,
          subject: p.subject,
          times_wrong: p.isCorrect ? ex.times_wrong : (ex.times_wrong || 0) + 1,
          times_correct: p.isCorrect ? (ex.times_correct || 0) + 1 : ex.times_correct,
          mastery_streak: nStreak,
          next_review_at: nRevIso,
          last_attempt_date: nowIso,
          question_data: p.question_data
        });

      } else if (!p.isCorrect) {
        // 🎯 2. ZERO-POLLUTION GUARD: Sahi sawal pehli baar me mistake bank me nahi ghusega
        let nRev = new Date();
        nRev.setDate(nRev.getDate() + 1);
        nRev.setHours(0, 0, 0, 0);

        inserts.push({
          student_roll: p.student_roll || roll,
          subject: p.subject,
          question_id: qId,
          question_data: p.question_data,
          times_wrong: 1,
          times_correct: 0,
          mastery_streak: 0,
          next_review_at: nRev.toISOString(),
          last_attempt_date: nowIso
        });
      }
    }

    const writeOps = [];
    if (inserts.length > 0) {
      writeOps.push(supabaseClient.from("student_question_stats").insert(inserts));
    }
    if (updateRows.length > 0) {
      writeOps.push(
        supabaseClient
          .from("student_question_stats")
          .upsert(updateRows, { onConflict: "id" })
          .then(async ({ error }) => {
            if (!error) return;
            await Promise.allSettled(
              updateRows.map(({ id, ...fields }) =>
                supabaseClient.from("student_question_stats").update(fields).eq("id", id)
              )
            );
          })
      );
    }
    if (writeOps.length > 0) await Promise.allSettled(writeOps);

    cachedBoosterPool = null;
    await fetchWeakQuestions();
  } catch (e) {
    console.error("Mistake Bank Sync Error:", e);
  }
}

// ==========================================================================
// 10. PERFORMANCE ANALYTICS (LAZY-LOADED MODULE BRIDGE)
// ==========================================================================
let _analyticsModulePromise = null;

function loadAnalyticsModule() {
  if (!_analyticsModulePromise) {
    _analyticsModulePromise = import("./js/analytics.js").then((mod) => {
      mod.initAnalyticsCarousels();
      return mod;
    });
  }
  return _analyticsModulePromise;
}

async function fetchStudentAnalytics(isSilent = false) {
  const mod = await loadAnalyticsModule();
  return mod.fetchStudentAnalytics(isSilent);
}
window.fetchStudentAnalytics = fetchStudentAnalytics;


function isQuestionStarred(qId) {
  if (!qId) return false;
  return userStarredQuestionIdSet.has(String(qId));
}

function resolveQuestionOriginMeta(q, idx = 0) {
  const resolvedTestId = q.testId || activeTest?.id || (currentPracticeContext?.type === "test" ? currentPracticeContext.id : "");
  const catEntry = resolvedTestId && Number(resolvedTestId) > 0 ? catalogMap.get(String(resolvedTestId)) : null;
  const resolvedSubject = (q.subject || activeTest?.subject || catEntry?.subject || activeSubject || "General Studies").trim();
  const resolvedTopic = (
    q.topic ||
    activeTest?.topic ||
    catEntry?.topic ||
    ((currentPracticeContext?.type === "booster" || Number(resolvedTestId) === -1)
      ? "Mastery Booster"
      : ((currentPracticeContext?.type === "mistake_bank" || Number(resolvedTestId) === -3)
          ? "Mistake Vault"
          : "General Topic"))
  ).trim();
  const resolvedTestTitle = (q.testTitle || activeTest?.title || catEntry?.test_title || document.getElementById("practiceSetTitle")?.innerText || "Practice Set").trim();

  return {
    subject: resolvedSubject,
    topic: resolvedTopic,
    test_id: String(resolvedTestId || ""),
    test_title: resolvedTestTitle,
    question_number: Number(q.origQNum || q.qNum) || (idx + 1)
  };
}

async function fetchUserStarredQuestions() {
  if (!currentCandidate?.roll_number) return [];
  const roll = currentCandidate.roll_number;
  userStarredQuestions = appStorage.getJSON("cache_starred_questions_" + roll, userStarredQuestions);
  userStarredQuestionIdSet = new Set((userStarredQuestions || []).map(s => String(s.question_id)));

  try {
    const { data, error } = await supabaseClient
      .from("starred_questions")
      .select("*")
      .eq("student_roll", roll)
      .order("created_at", { ascending: true });
    if (!error && Array.isArray(data)) {
      userStarredQuestions = data;
      userStarredQuestionIdSet = new Set(data.map(s => String(s.question_id)));
      appStorage.setJSON("cache_starred_questions_" + roll, userStarredQuestions);
      refreshLibraryExplorerIfVisible();
    }
  } catch (err) {
    console.warn("Starred questions sync skipped:", err.message);
  }
  return userStarredQuestions;
}

function getStarredTelemetry(subName, topicFilter = "all") {
  const subClean = (subName || activeSubject || "").trim().toLowerCase();
  const allSubjectStarred = (userStarredQuestions || []).filter(
    s => (s.subject || "").trim().toLowerCase() === subClean
  );

  const topicMap = new Map();
  allSubjectStarred.forEach(s => {
    const tName = (s.topic || "General Topic").trim();
    topicMap.set(tName, (topicMap.get(tName) || 0) + 1);
  });

  const topicCounts = Array.from(topicMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" }))
    .map(([topic, count]) => ({ topic, count }));

  const filterClean = (topicFilter || "all").trim().toLowerCase();
  const filteredStarred = filterClean === "all"
    ? allSubjectStarred
    : allSubjectStarred.filter(s => (s.topic || "").trim().toLowerCase() === filterClean);

  return {
    allSubjectStarred,
    filteredStarred,
    totalCount: allSubjectStarred.length,
    filteredCount: filteredStarred.length,
    topicCounts
  };
}

function copyTextToClipboardSafe(text, successMsg) {
  const str = String(text || "");
  if (!str) return;
  const fallbackCopy = () => {
    const ta = document.createElement("textarea");
    ta.value = str;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed; top:-9999px; left:-9999px; opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    ta.remove();
    showSelectionToast(successMsg);
  };

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(str)
      .then(() => showSelectionToast(successMsg))
      .catch(() => fallbackCopy());
  } else {
    fallbackCopy();
  }
}

// ==========================================================================
// 12. PWA NATIVE DOUBLE-BACK EXIT ENGINE (ZERO-GLITCH)
// ==========================================================================
let lastExitSwipeTime = 0;

function handleNativeExitTrigger() {
  const now = Date.now();

  // 🚀 2 सेकंड के भीतर दोबारा बैक स्वाइप हुआ -> सीधे क्लोज़
  if (now - lastExitSwipeTime < 2000) {
    isExitingApp = true;
    history.back(); // Android OS को ऐप बंद करने देता है
    return;
  }

  lastExitSwipeTime = now;

  // हिस्ट्री स्टेट को री-आर्म करें ताकि दूसरा स्वाइप काम करे
  history.pushState({ page: 'dashboard', view: 'viewDashboard' }, '', '#viewDashboard');

  // नेटिव स्टाइल टोस्ट दिखाएं
  showSelectionToast("Press back again to exit");
}
