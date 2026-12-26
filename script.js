// ==========================================================================
// 1. CONFIGURATION & SUPABASE INITIALIZATION
// ==========================================================================
import { supabaseClient, MAIN_TABS } from "./js/config.js";
import { appStorage } from "./js/storage.js";
import {
  getLocalDateString,
  getAttemptLocalDate,
  resolveBilingualField,
  flipReorderElements
} from "./js/utils.js";
import {
  flagIconSvg,
  noteIconSvg,
  getPinOutlineSvg,
  getPinnedRedSvg
} from "./js/icons.js";
import { bindState, registerActions } from "./js/state.js";
import {
  isQuestionFlagged,
  openQuestionFlagSheet,
  closeQuestionFlagSheet,
  isAuditWorkspaceSearchOpen,
  toggleAuditWsSearch,
  renderAuditQueueWorkspace,
  renderProfileFlaggedQueue
} from "./js/profile-audit.js";

import {
  isNotesWorkspaceSearchOpen,
  getQuestionNote,
  toggleNotesWsSearch,
  renderMyNotesWorkspace,
  openQuestionNoteSheet,
  closeQuestionNoteSheet,
  closeNoteActionMenu
} from "./js/notes.js";
import {
  setSprintTimerSetting,
  mountExamSession,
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
import { closeMissionBriefingModal } from "./js/briefing.js";
import {
  sortStageSetEntries,
  closeStageSortSheet,
  closeThreeDotsMenu
} from "./js/stage-ui.js";
import {
  getHubSubjectSearchQuery,
  isLibraryExplorerVisible,
  refreshLibraryExplorerIfVisible,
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
import {
  closeCreatePlaylistModal,
  closePlaylistActionMenu,
  closeEditPlaylistModal,
  closeDeletePlaylistModal,
  fetchPlaylistsAndCheckRollover,
  executeSwipeRemove,
  openPlaylistBottomSheet,
  closePlaylistBottomSheet
} from "./js/playlists.js";
import {
  recordSetHistory,
  renderPinnedSubtopicsShelf,
  renderRecentHistoryShelf,
  mountDashboard,
  compileMasteryBoosterPool,
  launchBoosterMode,
  updateDashboardStageInPlace,
  renderHomePlaylists,
  autoExpandPlaylistCard,
  toggleYtStageSearch,
  closeMobilePlaylistStage
} from "./js/dashboard.js";

let currentCandidate = null, catalogData = [], activeSubject = null, userAttemptHistory = [], userWeakQuestions = [], currentLang = "en";
let userPlaylists = [], userPlaylistItems = [], dailyPerf = { total_questions_attempted: 0, is_century_hit: false, streak_count: 0, id: null };

function getSystemPlaylist(name) {
  return (userPlaylists || []).find(p => p.playlist_name === name);
}
let librarySelectionMode = false, targetPlaylistForSelection = null;
let activeTest = null, testQuestions = [], practiceQuestions = [], currentIndex = 0, userResponses = {}, isExamFinished = false;

// 🚀 SESSION & STAGE STATE
let isAuthSessionInitializing = false;
let activeDashboardPlaylistId = null;
let isMobilePlaylistStageOpen = false;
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
    ytStageFilter: { get: () => ytStageFilter, set: (v) => { ytStageFilter = v; }, enumerable: true, configurable: true },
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
    userPlaylists: { get: () => userPlaylists, set: (v) => { userPlaylists = v; }, enumerable: true, configurable: true },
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
    closePlaylistActionMenu,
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
    openPlaylistBottomSheet,
    executeSwipeRemove,
    openAnchoredPopupMenu,
    closeAnchoredPopupMenu,
    closeAllOverlaysAndPopups,
    renderViewDOM,
    recordSetHistory,
    isQuestionStarred,
    normalizeWeakSnapshot,
    fetchLatestWeakSnapshot,
    formatExplanation,
    toggleShuffleSetting: (val) => window.toggleShuffleSetting(val),
    launchBoosterMode,
    launchSubjectMistakeMode,
    launchStarredBankMode,
    openCustomMockModal,
    loadCandidatePinnedState,
    rebuildDataIndexes,
    fetchWeakQuestions,
    fetchTestCatalog,
    fetchUserStarredQuestions,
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
  ["viewLogin", "viewDashboard", "viewLibrary", "viewExam", "viewSolutions", "viewAnalytics", "viewPractice", "viewProfile", "viewNotes", "viewAuditQueue"].forEach(id => {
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

  if (currentActiveView === 'viewAuditQueue' && isAuditWorkspaceSearchOpen()) {
    toggleAuditWsSearch(false);
    history.pushState({ page: 'audit-workspace', view: 'viewAuditQueue' }, '', '#viewAuditQueue');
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
      } else if (e.state.view === 'viewAuditQueue') {
        renderAuditQueueWorkspace();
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
    renderViewDOM(e.state.view);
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
    } else if (e.state.view === 'viewAuditQueue') {
      renderAuditQueueWorkspace();
    }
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
  const SHEET_SELECTOR = ".mission-briefing-sheet, #practiceModeSwitcherSheet, .playlist-bottom-sheet, .custom-mock-sheet, .tcs-side-panel";
  const HANDLE_SELECTOR = ".bottom-sheet-drag-handle, .sheet-grab-bar, #paletteGrabHandle, .briefing-header, .bottom-sheet-header, .sheet-header-row, .custom-mock-header";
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

// ==========================================================================
// 🚀 REFINED SELECTION MODE: FAST DOMAIN SCROLLER & FLOATING DOCK ENGINE
// ==========================================================================
let toastTimer = null;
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
