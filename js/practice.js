import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { isOptionMatching, shuffleArray, escapeHtmlText } from "./utils.js";
import {
  starIconSvg,
  checkIconSvg,
  crossIconSvg,
  flagIconSvg,
  noteIconSvg,
  DRILL_FILTER_SVGS,
  getModeSvg,
  MODE_ICONS
} from "./icons.js";
import { state, actions } from "./state.js";
import { getQuestionNote } from "./notes.js";
import { isQuestionFlagged } from "./profile-audit.js";
import { fetchTestQuestionsPayload, launchAssessment } from "./exam.js";
import {
  SOLUTIONS_FILTER_META,
  getCurrentSolutionsFilter,
  setCurrentSolutionsFilter,
  centerFilterChipHorizontally,
  animateFilterCardsSlide,
  getSolutionsSubsetQuestions,
  reindexPracticeQuestions,
  renderSolutionsUI
} from "./solutions.js";

// ==========================================================================
// 11. MULTI-MODE PRACTICE ENGINE (READ / QUIZ / 3D FLASHCARDS / STARRING)
// ==========================================================================
let activePracticeMode = "read";
let localReadState = { filter: "all" };
let pendingSubsetExitMode = null;
let activeReadWeakSnapshot = null;
let _practiceLaunchSeq = 0;

let flashcardOriginalCount = 0;
let flashcardMasteredCount = 0;
let flashcardMissedIdSet = new Set();
let flashcardCleanMasteredIdSet = new Set();
let isFlashcardFlipped = false;
let isFlashcardListenerActive = false;
let isSwipingCard = false;

let modeSwitcherOrigin = "practice"; // "practice" | "solutions"
let modeSwitcherScope = "full"; // "subset" | "full"

const WEAK_PRIORITY_RANK = { wrong: 0, skipped: 1, marked_right: 2 };

// Clean state accessors for Router / Gestures / Logout in script.js
export function getActivePracticeMode() {
  return activePracticeMode;
}

export function getLocalReadFilter() {
  return localReadState.filter;
}

export function clearActiveReadWeakSnapshot() {
  activeReadWeakSnapshot = null;
}

export function clearPracticeSubsetExitState() {
  state.activePracticeSubset = null;
  pendingSubsetExitMode = null;
}

export function tryHandlePracticeSubsetPopState() {
  if (state.activePracticeSubset && (!state.activePracticeSubset.directLaunch || pendingSubsetExitMode)) {
    const targetMode = pendingSubsetExitMode || "read";
    pendingSubsetExitMode = null;
    exitPracticeSubsetDrill(targetMode, true);
    return true;
  }
  state.activePracticeSubset = null;
  pendingSubsetExitMode = null;
  return false;
}

function getActiveReadWeakSnapshot() {
  if (state.currentPracticeContext?.type !== "test" || !(Number(state.currentPracticeContext.id) > 0)) return null;
  return activeReadWeakSnapshot;
}

function getReadLastWeakStatus(qId) {
  const snap = getActiveReadWeakSnapshot();
  if (!snap || !qId) return null;
  const idStr = String(qId);
  if (snap.wrongSet.has(idStr)) return "wrong";
  if (snap.skippedSet.has(idStr)) return "skipped";
  if (snap.markedSet.has(idStr)) return "marked_right";
  return null;
}

function isReadLastWeakMarked(qId) {
  const snap = getActiveReadWeakSnapshot();
  if (!snap || !qId) return false;
  return snap.markedSet.has(String(qId));
}

export function getActiveReadFilterTabs() {
  const hasWeak = (state.practiceQuestions || []).some((q) => Boolean(getReadLastWeakStatus(q.id)));
  return hasWeak ? ["all", "starred", "last_weak"] : ["all", "starred"];
}

export function scrollToTopOfPractice() {
  const btn = document.getElementById("btnScrollTopPractice");
  if (btn) btn.blur();

  const container = document.getElementById("practiceContainer");
  if (container) {
    container.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

export function initPracticeScrollTracker() {
  const container = document.getElementById("practiceContainer");
  const btn = document.getElementById("btnScrollTopPractice");
  if (!container || !btn || container.dataset.scrollTrackerBound) return;
  container.dataset.scrollTrackerBound = "1";

  container.addEventListener(
    "scroll",
    () => {
      if (activePracticeMode === "flashcards") {
        btn.classList.remove("visible");
        return;
      }
      if (container.scrollTop > 200) {
        btn.classList.add("visible");
      } else {
        btn.classList.remove("visible");
      }
    },
    { passive: true }
  );
}

export async function launchPracticeMode(testId, mode, focusQuestionId = null, initialScope = "all") {
  const launchSeq = ++_practiceLaunchSeq;
  state.pendingVerifyQuestionId = focusQuestionId ? String(focusQuestionId) : null;
  actions.recordSetHistory(testId, mode);
  state.currentPracticeContext = { type: "test", id: testId };

  actions.switchView("viewPractice", true);
  document.getElementById("readFixedFilterBar")?.classList.remove("show-dock");

  const container = document.getElementById("practiceContainer");
  const tEl = document.getElementById("practiceSetTitle");
  const subEl = document.getElementById("practiceMetaSub");

  if (tEl) {
    tEl.innerText = "Connecting to Exam Node...";
    tEl.title = "Connecting...";
  }
  if (subEl) {
    subEl.innerText = "Compiling question matrix...";
  }

  if (container) {
    container.innerHTML = `
      <div class="practice-loader-card">
        <div class="quantum-loader-sphere">
          <div class="quantum-ring ring-1"></div>
          <div class="quantum-ring ring-2"></div>
          <div class="quantum-core"></div>
        </div>
        <div class="loader-status-text">INITIALIZING PRACTICE ENGINE</div>
        <div class="loader-status-sub">Compiling question matrix & active telemetry...</div>
        <div class="loader-progress-track">
          <div class="loader-progress-shimmer"></div>
        </div>
      </div>
    `;
  }

  activeReadWeakSnapshot = null;
  try {
    const [payload, weakSnap] = await Promise.all([
      fetchTestQuestionsPayload(testId),
      actions.fetchLatestWeakSnapshot(testId)
    ]);
    if (launchSeq !== _practiceLaunchSeq || document.getElementById("viewPractice")?.style.display !== "flex") return;
    state.practiceQuestions = payload.questions;
    activeReadWeakSnapshot = weakSnap;
    const setTitle = payload.testInfo.title || "Practice Set";
    if (tEl) {
      tEl.innerText = setTitle;
      tEl.title = setTitle;
    }
    const baseMeta = `${payload.subject} • ${state.practiceQuestions.length} Questions`;
    if (subEl) {
      subEl.innerText = baseMeta;
    }

    const normMode = mode === "flashcard" || mode === "flashcards" ? "flashcards" : mode;
    if (initialScope === "starred" || initialScope === "last_weak") {
      if (normMode === "read") {
        setPracticeMode("read", { readFilter: initialScope });
      } else {
        state.practiceFullQuestions = state.practiceQuestions.map((q, i) => ({
          ...q,
          origQNum: q.origQNum || q.qNum || i + 1
        }));
        state.practiceBaseMetaSub = baseMeta;
        startReadSubsetDrill(initialScope, normMode, { fromBriefing: true });
      }
    } else {
      setPracticeMode(normMode);
    }
  } catch (err) {
    if (launchSeq !== _practiceLaunchSeq || document.getElementById("viewPractice")?.style.display !== "flex") return;
    if (container) {
      container.innerHTML = `
        <div style="text-align:center; padding:60px 20px; color:var(--danger);">
          <div style="font-size:36px; margin-bottom:12px;">⚠️</div>
          <h4 style="font-size:16px; font-weight:800; margin-bottom:6px;">Runtime Synchronization Failed</h4>
          <p style="font-size:12.5px; color:var(--text-muted);">${err.message}</p>
        </div>
      `;
    }
  }
}

function getPracticeSubsetFilterMeta(filterKey) {
  if (SOLUTIONS_FILTER_META[filterKey]) return SOLUTIONS_FILTER_META[filterKey];
  if (filterKey === "last_weak") return { label: "Last Weak", icon: DRILL_FILTER_SVGS.target, tone: "is-weak" };
  if (filterKey === "remaining") return { label: "To Fix", icon: DRILL_FILTER_SVGS.target, tone: "is-weak" };
  return { label: "Starred", icon: DRILL_FILTER_SVGS.starred, tone: "is-starred" };
}

function buildOrigQAnchorHtml(q) {
  if (!state.activePracticeSubset || !q?.origQNum || Number(q.origQNum) === Number(q.qNum)) return "";
  return `<span class="orig-q-anchor" title="Original Question #${q.origQNum} in this set">#${q.origQNum}</span>`;
}

function buildPrevWeakTagHtml(qId) {
  if (state.activePracticeSubset?.filter !== "last_weak") return "";
  const st = getReadLastWeakStatus(qId);
  if (!st) return "";
  const cfg =
    st === "wrong"
      ? { label: "Prev: Wrong", cls: "is-wrong" }
      : st === "skipped"
        ? { label: "Prev: Skipped", cls: "is-skipped" }
        : { label: "Prev: Marked", cls: "is-marked" };
  return `<span class="prev-weak-tag ${cfg.cls}" title="Your status on this question in the last exam attempt">${cfg.label}</span>`;
}

function buildPracticeSubsetBannerHtml(extraClass = "") {
  if (!state.activePracticeSubset) return "";
  const meta = getPracticeSubsetFilterMeta(state.activePracticeSubset.filter);
  const subsetCount = state.practiceQuestions.length;
  const totalCount = state.activePracticeSubset.totalCount || state.practiceFullQuestions.length || subsetCount;
  const returnLabel = state.activePracticeSubset.returnView === "viewSolutions" ? "Solutions" : "Read";
  const backArrowSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`;
  return `
    <div class="practice-subset-banner ${meta.tone} ${extraClass}">
      <div class="subset-banner-left">
        <span class="subset-banner-icon">${meta.icon}</span>
        <span class="subset-banner-label">${meta.label}</span>
        <span class="subset-banner-count">${subsetCount}/${totalCount}</span>
      </div>
      <div class="subset-banner-actions">
        <button type="button" class="btn-subset-exit is-back" onclick="exitPracticeSubsetDrill('read')" title="Return to ${returnLabel} (${meta.label})">${backArrowSvg}<span>${returnLabel}</span></button>
        <span class="subset-banner-sep" aria-hidden="true"></span>
        <button type="button" class="btn-subset-exit is-full" onclick="exitPracticeSubsetDrill('current')" title="Switch to all ${totalCount} questions">All ${totalCount}</button>
      </div>
    </div>
  `;
}

export function startReadSubsetDrill(filterType, targetMode, opts = {}) {
  const source = state.practiceFullQuestions.length ? state.practiceFullQuestions : state.practiceQuestions || [];
  let subset = source.filter((q) =>
    filterType === "starred" ? actions.isQuestionStarred(q.id) : Boolean(getReadLastWeakStatus(q.id))
  );

  if (!subset.length) {
    actions.showSelectionToast(filterType === "starred" ? "No starred questions to drill" : "No weak questions to drill");
    if (opts.fromBriefing) setPracticeMode(targetMode);
    return;
  }

  if (!state.isShuffleEnabled && filterType === "last_weak") {
    subset.sort((a, b) => {
      const rA = WEAK_PRIORITY_RANK[getReadLastWeakStatus(a.id)] ?? 3;
      const rB = WEAK_PRIORITY_RANK[getReadLastWeakStatus(b.id)] ?? 3;
      return rA !== rB ? rA - rB : (a.origQNum || a.qNum || 0) - (b.origQNum || b.qNum || 0);
    });
  }
  subset = reindexPracticeQuestions(subset, state.isShuffleEnabled);

  const meta = getPracticeSubsetFilterMeta(filterType);
  state.practiceQuestions = subset;
  state.activePracticeSubset = {
    filter: filterType,
    label: meta.label,
    totalCount: source.length,
    directLaunch: Boolean(opts.fromBriefing)
  };

  const subEl = document.getElementById("practiceMetaSub");
  if (subEl) {
    const prefix = (state.practiceBaseMetaSub || subEl.innerText || "Practice").split("•")[0].trim();
    subEl.innerText = `${prefix} • ${meta.label} (${subset.length} of ${source.length})`;
  }

  if (!opts.fromBriefing && history.state?.page !== "practice-subset") {
    history.pushState({ page: "practice-subset", view: "viewPractice", filter: filterType }, "", "#practice_subset");
  }
  setPracticeMode(targetMode, { preserveSubset: true });
}

export function startQuizRemainingDrill(targetMode = "quiz") {
  if (!state.practiceQuestions?.length) return;
  const remainingEntries = [];
  state.practiceQuestions.forEach((q, idx) => {
    const ans = state.localQuizState.answers[idx];
    if (!ans || !ans.isCorrect) {
      remainingEntries.push({ q, isWrong: Boolean(ans) });
    }
  });

  if (!remainingEntries.length) {
    return actions.showSelectionToast("All questions already answered correctly!");
  }

  let nextList = state.isShuffleEnabled
    ? shuffleArray(remainingEntries).map((e) => e.q)
    : remainingEntries
        .sort((a, b) => (a.isWrong === b.isWrong ? 0 : a.isWrong ? -1 : 1))
        .map((e) => e.q);

  nextList = reindexPracticeQuestions(nextList, false);

  const totalCount =
    state.activePracticeSubset?.totalCount || state.practiceFullQuestions.length || state.practiceQuestions.length;
  const returnReadFilter =
    state.activePracticeSubset?.returnReadFilter ||
    (state.activePracticeSubset?.filter === "starred" || state.activePracticeSubset?.filter === "last_weak"
      ? state.activePracticeSubset.filter
      : "all");

  state.practiceQuestions = nextList;
  state.activePracticeSubset = {
    filter: "remaining",
    label: "To Fix",
    totalCount,
    returnReadFilter,
    returnView: state.activePracticeSubset?.returnView || null,
    returnSolutionsFilter: state.activePracticeSubset?.returnSolutionsFilter || null
  };

  const subEl = document.getElementById("practiceMetaSub");
  if (subEl) {
    const prefix = (state.practiceBaseMetaSub || subEl.innerText || "Practice").split("•")[0].trim();
    subEl.innerText = `${prefix} • To Fix (${nextList.length} of ${totalCount})`;
  }
  if (history.state?.page !== "practice-subset") {
    history.pushState({ page: "practice-subset", view: "viewPractice", filter: "remaining" }, "", "#practice_subset");
  }
  setPracticeMode(targetMode, { preserveSubset: true });
}

export function exitPracticeSubsetDrill(targetMode = "read", fromPopState = false) {
  if (targetMode === "current") targetMode = activePracticeMode;
  if (!fromPopState && history.state?.page === "practice-subset") {
    pendingSubsetExitMode = targetMode;
    history.back();
    return;
  }
  pendingSubsetExitMode = null;
  const prevSubset = state.activePracticeSubset;
  const returnFilter =
    targetMode === "read_full"
      ? "all"
      : prevSubset?.returnReadFilter ||
        (prevSubset?.filter === "starred" || prevSubset?.filter === "last_weak" ? prevSubset.filter : "all");
  const restored = (state.practiceFullQuestions.length ? state.practiceFullQuestions : state.practiceQuestions || []).map(
    (q, idx) => ({
      ...q,
      qNum: q.origQNum || idx + 1
    })
  );

  state.practiceQuestions = restored;
  state.activePracticeSubset = null;

  const subEl = document.getElementById("practiceMetaSub");
  if (subEl && state.practiceBaseMetaSub) {
    subEl.innerText = state.practiceBaseMetaSub;
  }

  if (prevSubset?.returnView === "viewSolutions" && targetMode === "read") {
    setCurrentSolutionsFilter(prevSubset.returnSolutionsFilter || "all");
    actions.switchView("viewSolutions", false);
    history.replaceState({ view: "viewSolutions" }, "", "#viewSolutions");
    renderSolutionsUI();
    return;
  }

  if (targetMode === "read" || targetMode === "read_full") {
    if (prevSubset?.returnView === "viewSolutions") {
      history.pushState({ page: "sub-view", view: "viewPractice" }, "", "#viewPractice");
    }
    setPracticeMode("read", { preserveSubset: true, readFilter: returnFilter });
  } else {
    if (prevSubset?.returnView === "viewSolutions") {
      history.pushState({ page: "sub-view", view: "viewPractice" }, "", "#viewPractice");
    }
    if (state.isShuffleEnabled) {
      state.practiceQuestions = shuffleArray(state.practiceQuestions).map((q, idx) => ({ ...q, qNum: idx + 1 }));
    }
    setPracticeMode(targetMode, { preserveSubset: true });
  }
}

function renderReadUI() {
  const container = document.getElementById("practiceContainer");
  if (!container) return;
  container.innerHTML = "";

  const totalQ = state.practiceQuestions.length;
  let stCount = 0,
    weakCount = 0;
  state.practiceQuestions.forEach((q) => {
    if (actions.isQuestionStarred(q.id)) stCount++;
    if (getReadLastWeakStatus(q.id)) weakCount++;
  });

  if (localReadState.filter === "last_weak" && weakCount === 0) {
    localReadState.filter = "all";
  }

  let filterToolbar = document.getElementById("readFixedFilterBar");
  if (!filterToolbar) {
    filterToolbar = document.createElement("div");
    filterToolbar.id = "readFixedFilterBar";
    filterToolbar.className = "read-filter-strip";
    container.parentNode.insertBefore(filterToolbar, container);
  }
  filterToolbar.classList.add("show-dock");

  filterToolbar.innerHTML = `
    <button type="button" class="read-filter-btn btn-all ${localReadState.filter === "all" ? "active" : ""}" onclick="filterReadMode('all')">
      <span>All</span>
      <span class="filter-badge" id="readTotalBadge">${totalQ}</span>
    </button>
    <button type="button" class="read-filter-btn btn-starred ${localReadState.filter === "starred" ? "active" : ""}" onclick="filterReadMode('starred')">
      <span>Starred</span>
      <span class="filter-badge" id="readStarredBadge">${stCount}</span>
    </button>
    ${
      weakCount > 0
        ? `
      <button type="button" class="read-filter-btn btn-last-weak ${localReadState.filter === "last_weak" ? "active" : ""}" onclick="filterReadMode('last_weak')" title="Wrong, Skipped & Marked questions from your last exam attempt">
        <span>Last Weak</span>
        <span class="filter-badge" id="readWeakBadge">${weakCount}</span>
      </button>
    `
        : ""
    }
  `;

  let renderedCount = 0;
  const frag = document.createDocumentFragment();
  state.practiceQuestions.forEach((q, idx) => {
    if (localReadState.filter === "starred" && !actions.isQuestionStarred(q.id)) return;
    if (localReadState.filter === "last_weak" && !getReadLastWeakStatus(q.id)) return;
    renderedCount++;
    frag.appendChild(buildQuestionCardDOM(q, idx, "read", localReadState));
  });

  container.appendChild(frag);
  syncPracticeModeSwitcherBadge();

  if (renderedCount === 0 && localReadState.filter === "starred") {
    const emptyNotice = document.createElement("div");
    emptyNotice.style.cssText =
      "text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13.5px; font-weight:700;";
    emptyNotice.innerHTML = `
      <div style="font-size:32px; margin-bottom:10px;">⭐</div>
      <strong style="color:var(--warning-dark); font-size:15px; display:block;">No Starred Questions!</strong>
      <p style="margin-top:4px; font-weight:500; font-size:12.5px;">Click ☆ on any question above to star it for quick revision.</p>
    `;
    container.appendChild(emptyNotice);
  }

  if (state.pendingVerifyQuestionId) {
    const targetQid = String(state.pendingVerifyQuestionId);
    state.pendingVerifyQuestionId = null;
    const flagBtn = Array.from(container.querySelectorAll(".btn-flag-q")).find(
      (btn) => btn.getAttribute("data-flag-qid") === targetQid
    );
    const targetCard = flagBtn?.closest(".solution-card");
    if (targetCard) {
      container.classList.add("is-verify-scrolling");
      requestAnimationFrame(() => {
        void container.offsetHeight;
        const containerRect = container.getBoundingClientRect();
        const cardRect = targetCard.getBoundingClientRect();
        const targetTop =
          container.scrollTop +
          (cardRect.top - containerRect.top) -
          Math.max(12, (container.clientHeight - cardRect.height) / 2);

        container.scrollTop = Math.max(0, targetTop);
        targetCard.classList.add("verify-target-highlight");

        requestAnimationFrame(() => {
          const cRect2 = container.getBoundingClientRect();
          const tRect2 = targetCard.getBoundingClientRect();
          const drift = tRect2.top - cRect2.top;
          if (drift < 0 || drift > container.clientHeight - 80) {
            const fixedTop =
              container.scrollTop + drift - Math.max(12, (container.clientHeight - tRect2.height) / 2);
            container.scrollTop = Math.max(0, fixedTop);
          }
          container.classList.remove("is-verify-scrolling");
        });

        setTimeout(() => targetCard.classList.remove("verify-target-highlight"), 2400);
      });
    }
  }
}

export function filterReadMode(t) {
  const tabs = getActiveReadFilterTabs();
  const delta = tabs.indexOf(t) - tabs.indexOf(localReadState.filter);
  localReadState.filter = t;
  renderReadUI();
  animateFilterCardsSlide(document.getElementById("practiceContainer"), delta);
  centerFilterChipHorizontally(document.querySelector("#readFixedFilterBar .read-filter-btn.active"));
}

function renderQuizUI() {
  const container = document.getElementById("practiceContainer");
  if (!container) return;
  const isMB = state.currentPracticeContext?.type === "mistake_bank";
  const quizState = state.localQuizState;
  const existingBanner = quizState.isFinished ? container.querySelector(".quiz-score-banner") : null;

  if (!existingBanner) {
    container.innerHTML = "";
    if (state.activePracticeSubset) {
      container.insertAdjacentHTML("beforeend", buildPracticeSubsetBannerHtml());
    }
  }

  if (quizState.isFinished) {
    const totalQ = state.practiceQuestions.length;
    const maxMarks = totalQ * 2;
    const attCount = Object.keys(quizState.answers).length;
    const unattCount = totalQ - attCount;
    let corrCount = 0,
      wrCount = 0;
    Object.values(quizState.answers).forEach((a) => {
      if (a.isCorrect) corrCount++;
      else wrCount++;
    });
    const score = corrCount * 2.0 - wrCount * 0.5;
    const acc = attCount > 0 ? Math.round((corrCount / attCount) * 100) : 0;
    const attRate = totalQ > 0 ? Math.round((attCount / totalQ) * 100) : 0;
    const stCount = state.practiceQuestions.filter((q) => actions.isQuestionStarred(q.id)).length;

    let priorityCount = 0;
    state.practiceQuestions.forEach((q, idx) => {
      const isAns = quizState.answers[idx] !== undefined;
      const isWr = isAns && !quizState.answers[idx].isCorrect;
      const isSt = actions.isQuestionStarred(q.id);
      const isUnatt = !isAns;
      if (isWr || isSt || isUnatt) priorityCount++;
    });

    const masteredStarCnt = state.practiceQuestions.filter(
      (q, i) => quizState.answers[i]?.isCorrect && actions.isQuestionStarred(q.id)
    ).length;
    const filterStripHtml = `
      <button type="button" data-filter="all" class="quiz-chip-btn ${quizState.filter === "all" ? "active" : ""}" onclick="filterQuizReview('all')">All (${totalQ})</button>
      <button type="button" data-filter="priority" class="quiz-chip-btn chip-priority ${quizState.filter === "priority" ? "active" : ""}" onclick="filterQuizReview('priority')" title="Mistakes, Starred & Unattempted questions">Priority (${priorityCount})</button>
      <button type="button" data-filter="wrong" class="quiz-chip-btn chip-wrong ${quizState.filter === "wrong" ? "active" : ""}" onclick="filterQuizReview('wrong')">Mistakes (${wrCount})</button>
      <button type="button" data-filter="skipped" class="quiz-chip-btn chip-skipped ${quizState.filter === "skipped" ? "active" : ""}" onclick="filterQuizReview('skipped')">Skipped (${unattCount})</button>
      <button type="button" data-filter="starred" class="quiz-chip-btn chip-starred ${quizState.filter === "starred" ? "active" : ""}" onclick="filterQuizReview('starred')">Starred (${stCount})</button>
      ${
        masteredStarCnt > 0
          ? `<button type="button" class="quiz-chip-btn chip-unstar-mastered" onclick="triggerQuizUnstarMastered()" title="Remove starred status from questions answered correctly in this session">✨ Unstar Mastered (${masteredStarCnt})</button>`
          : ""
      }
    `;

    if (existingBanner) {
      const strip = existingBanner.querySelector(".quiz-filter-strip");
      if (strip) {
        const prevLeft = strip.scrollLeft;
        strip.innerHTML = filterStripHtml;
        strip.scrollLeft = prevLeft;
      }
    } else {
      const banner = document.createElement("div");
      banner.className = "quiz-score-banner";
      banner.innerHTML = `
        <div class="quiz-score-header">
          <h4 class="quiz-score-header-title">📊 Session Scorecard</h4>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="quiz-score-badge">${attCount} / ${totalQ} SOLVED</span>
            <button type="button" class="btn-retake-glyph" onclick="triggerQuizRetake()" title="Retake Quiz from Question 1">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="1 4 1 10 7 10"></polyline>
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
              </svg>
            </button>
          </div>
        </div>
        <div class="quiz-score-grid">
          ${
            isMB
              ? `
            <div class="quiz-score-item stat-item-score">
              <span class="label">Attempted</span>
              <span class="value" style="color:var(--tcs-blue-accent);">${attCount} <small style="font-size:10px; opacity:0.7;">/${totalQ}</small></span>
            </div>
            <div class="quiz-score-item stat-item-accuracy">
              <span class="label">Accuracy</span>
              <span class="value" style="color:var(--c-review);">${acc}%</span>
            </div>
            <div class="quiz-score-item stat-item-promoted">
              <span class="label">Promoted</span>
              <span class="value" style="color:var(--success-dark);">${corrCount} ✅</span>
            </div>
            <div class="quiz-score-item stat-item-demoted">
              <span class="label">Demoted</span>
              <span class="value" style="color:var(--danger-dark);">${wrCount} ⚠️</span>
            </div>
            <div class="quiz-score-item stat-item-unattempted">
              <span class="label">Skipped</span>
              <span class="value" style="color:var(--text-muted);">${unattCount}</span>
            </div>
            <div class="quiz-score-item stat-item-rate">
              <span class="label">Cleared</span>
              <span class="value" style="color:var(--success);">${totalQ > 0 ? Math.round((corrCount / totalQ) * 100) : 0}%</span>
            </div>
          `
              : `
            <div class="quiz-score-item stat-item-score">
              <span class="label">Score</span>
              <span class="value" style="color:var(--tcs-blue-accent);">${score.toFixed(2)} <small style="font-size:10px; opacity:0.7;">/${maxMarks}</small></span>
            </div>
            <div class="quiz-score-item stat-item-accuracy">
              <span class="label">Accuracy</span>
              <span class="value" style="color:var(--c-review);">${acc}%</span>
            </div>
            <div class="quiz-score-item stat-item-rate">
              <span class="label">Attempted</span>
              <span class="value" style="color:var(--warning-dark);">${attRate}%</span>
            </div>
            <div class="quiz-score-item stat-item-correct">
              <span class="label">Correct</span>
              <span class="value" style="color:var(--success-dark);">+${corrCount}</span>
            </div>
            <div class="quiz-score-item stat-item-incorrect">
              <span class="label">Wrong</span>
              <span class="value" style="color:var(--danger-dark);">-${wrCount}</span>
            </div>
            <div class="quiz-score-item stat-item-unattempted">
              <span class="label">Skipped</span>
              <span class="value" style="color:var(--text-muted);">${unattCount}</span>
            </div>
          `
          }
        </div>
        ${
          wrCount + unattCount > 0 && wrCount + unattCount < totalQ
            ? `
          <div class="quiz-remaining-bar">
            <div class="quiz-remaining-info">
              <span class="quiz-remaining-icon" aria-hidden="true">${DRILL_FILTER_SVGS.target}</span>
              <span class="quiz-remaining-text"><strong>${wrCount + unattCount} to Fix</strong></span>
              <span class="quiz-remaining-meta">${[wrCount ? `<span class="rd-w">${wrCount}W</span>` : "", unattCount ? `<span class="rd-s">${unattCount}S</span>` : ""].filter(Boolean).join(`<span class="rd-dot"> · </span>`)}</span>
            </div>
            <div class="quiz-remaining-actions">
              <button type="button" class="btn-read-drill drill-quiz" onclick="startQuizRemainingDrill('quiz')" title="Retry only these ${wrCount + unattCount} questions in Quiz">${getModeSvg("quiz", 12)}<span>Quiz</span></button>
              <button type="button" class="btn-read-drill drill-fc" onclick="startQuizRemainingDrill('flashcards')" title="Review only these ${wrCount + unattCount} questions as Flashcards">${getModeSvg("flashcards", 12)}<span>Cards</span></button>
            </div>
          </div>
        `
            : ""
        }
        <div class="quiz-filter-strip">${filterStripHtml}</div>
      `;
      container.appendChild(banner);
    }
  }

  const quizFrag = document.createDocumentFragment();
  state.practiceQuestions.forEach((q, idx) => {
    const isAns = quizState.answers[idx] !== undefined;
    const isWr = isAns && !quizState.answers[idx].isCorrect;
    const isSt = actions.isQuestionStarred(q.id);
    const isUnatt = !isAns;

    if (quizState.isFinished) {
      if (quizState.filter === "wrong" && !isWr) return;
      if (quizState.filter === "skipped" && isAns) return;
      if (quizState.filter === "starred" && !isSt) return;
      if (quizState.filter === "priority" && !(isWr || isSt || isUnatt)) return;
    }

    quizFrag.appendChild(buildQuestionCardDOM(q, idx, "quiz", quizState));
  });

  if (quizState.isFinished) {
    let streamEl = container.querySelector(".quiz-cards-stream");
    if (!streamEl) {
      streamEl = document.createElement("div");
      streamEl.className = "quiz-cards-stream";
      container.appendChild(streamEl);
    }
    streamEl.innerHTML = "";
    streamEl.appendChild(quizFrag);
  } else {
    container.appendChild(quizFrag);
  }

  if (!quizState.isFinished) {
    const f = document.createElement("div");
    f.className = "quiz-footer-actions";
    f.innerHTML = `
      <button type="button" class="btn-finish-quiz" onclick="finishQuizSession(this)" title="Submit and review performance">
        <svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
          <line x1="4" y1="22" x2="4" y2="15"></line>
        </svg>
        <span>Finish & Review</span>
      </button>
    `;
    container.appendChild(f);
  }
}

// 🚀 UNIFIED PERSISTENT QUESTION STAR CONTROLLER (ALL 4 MODES + DOUBLE-TAP BURST)
export async function toggleQuestionStar(mode, idx, showBurst = false) {
  let q = null;
  if (mode === "flashcards") q = state.flashcardDeck[idx];
  else if (mode === "review") q = state.testQuestions[idx];
  else q = state.practiceQuestions[idx];

  if (!q || !q.id) return;
  const qIdStr = String(q.id);
  const wasStarred = state.userStarredQuestionIdSet.has(qIdStr);
  const nowStarred = !wasStarred;

  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate(12);
    } catch (e) {}
  }

  // 1. Instant 0ms Local State & Storage Update
  if (nowStarred) {
    state.userStarredQuestionIdSet.add(qIdStr);
    const meta = actions.resolveQuestionOriginMeta(q, idx);
    const record = {
      student_roll: state.currentCandidate?.roll_number || "",
      question_id: qIdStr,
      subject: meta.subject,
      topic: meta.topic,
      test_id: meta.test_id,
      test_title: meta.test_title,
      created_at: new Date().toISOString()
    };
    state.userStarredQuestions = [
      ...(state.userStarredQuestions || []).filter((s) => String(s.question_id) !== qIdStr),
      record
    ];
  } else {
    state.userStarredQuestionIdSet.delete(qIdStr);
    state.userStarredQuestions = (state.userStarredQuestions || []).filter((s) => String(s.question_id) !== qIdStr);
  }

  if (state.currentCandidate?.roll_number) {
    appStorage.setJSON("cache_starred_questions_" + state.currentCandidate.roll_number, state.userStarredQuestions);
  }

  // 2. Sync All Star Buttons & Burst Animation
  document.querySelectorAll(`.btn-star-q[data-star-qid="${qIdStr}"]`).forEach((btn) => {
    btn.classList.toggle("starred", nowStarred);
    btn.title = nowStarred ? "Unstar Question" : "Star for Revision";
    btn.classList.remove("star-just-toggled");
    void btn.offsetWidth;
    btn.classList.add("star-just-toggled");
    setTimeout(() => btn.classList.remove("star-just-toggled"), 460);
    btn.blur();
  });

  const card = document.getElementById(`${mode}Card_${idx}`);
  if (card) {
    card.classList.toggle("card-starred", nowStarred);
    if (showBurst) {
      card.querySelector(".star-doubletap-burst")?.remove();
      const burst = document.createElement("div");
      burst.className = `star-doubletap-burst ${nowStarred ? "is-starred" : "is-unstarred"}`;
      burst.innerHTML = starIconSvg;
      card.appendChild(burst);
      setTimeout(() => burst.remove(), 580);
    }
  }

  // 3. Mode-Specific Counter & Live Filter Updates
  const currentSetStarCount = (state.practiceQuestions || []).filter((item) => actions.isQuestionStarred(item.id)).length;
  if (mode === "read") {
    const starBadge = document.getElementById("readStarredBadge");
    if (starBadge) starBadge.innerText = `${currentSetStarCount}`;
    if (localReadState.filter === "starred") {
      if (currentSetStarCount === 0) {
        renderReadUI();
      } else {
        if (card) card.style.display = nowStarred ? "block" : "none";
      }
    }
    syncPracticeModeSwitcherBadge();
  } else if (mode === "quiz" && state.localQuizState.isFinished) {
    let priorityCount = 0;
    let masteredStarCnt = 0;
    state.practiceQuestions.forEach((item, i) => {
      const isAns = state.localQuizState.answers[i] !== undefined;
      const isWr = isAns && !state.localQuizState.answers[i].isCorrect;
      const isSt = actions.isQuestionStarred(item.id);
      if (isWr || isSt || !isAns) priorityCount++;
      if (state.localQuizState.answers[i]?.isCorrect && isSt) masteredStarCnt++;
    });
    const prioBtn = document.querySelector(".quiz-chip-btn.chip-priority");
    if (prioBtn) prioBtn.textContent = `Priority (${priorityCount})`;
    const starBtn = document.querySelector(".quiz-chip-btn.chip-starred");
    if (starBtn) starBtn.textContent = `Starred (${currentSetStarCount})`;

    const strip = document.querySelector(".quiz-score-banner .quiz-filter-strip");
    let unstarBtn = strip?.querySelector(".chip-unstar-mastered");
    if (masteredStarCnt > 0) {
      if (!unstarBtn && strip) {
        unstarBtn = document.createElement("button");
        unstarBtn.type = "button";
        unstarBtn.className = "quiz-chip-btn chip-unstar-mastered";
        unstarBtn.title = "Remove starred status from questions answered correctly in this session";
        unstarBtn.setAttribute("onclick", "triggerQuizUnstarMastered()");
        strip.appendChild(unstarBtn);
      }
      if (unstarBtn) unstarBtn.textContent = `✨ Unstar Mastered (${masteredStarCnt})`;
    } else if (unstarBtn) {
      unstarBtn.remove();
    }

    if (state.localQuizState.filter === "starred" && card) {
      card.style.display = nowStarred ? "block" : "none";
    }
  }

  actions.refreshLibraryExplorerIfVisible();

  // 4. Background Supabase Persistence
  if (!state.currentCandidate?.roll_number) {
    actions.showSelectionToast("⚠️ Candidate session not ready");
    return;
  }
  const roll = state.currentCandidate.roll_number;
  try {
    if (nowStarred) {
      const latest = state.userStarredQuestions.find((s) => String(s.question_id) === qIdStr);
      if (latest) {
        const { error } = await supabaseClient
          .from("starred_questions")
          .upsert({ ...latest, student_roll: roll }, { onConflict: "student_roll,question_id" });
        if (error) throw error;
      }
    } else {
      const { error } = await supabaseClient
        .from("starred_questions")
        .delete()
        .eq("student_roll", roll)
        .eq("question_id", qIdStr);
      if (error) throw error;
    }
  } catch (err) {
    console.error("Starred question cloud sync failed:", err);
    actions.showSelectionToast("⚠️ Sync failed: " + (err.message || "Check Supabase RLS"));
  }
}

export async function unstarMasteredQuestionsBatch(questionIds, onAfterUpdate = null) {
  const targetIds = Array.from(
    new Set((questionIds || []).map((id) => String(id)).filter((id) => state.userStarredQuestionIdSet.has(id)))
  );
  if (!targetIds.length || !state.currentCandidate?.roll_number) return;

  const roll = state.currentCandidate.roll_number;
  const targetSet = new Set(targetIds);
  const backupRecords = (state.userStarredQuestions || [])
    .filter((s) => targetSet.has(String(s.question_id)))
    .map((s) => ({ ...s }));

  targetIds.forEach((id) => state.userStarredQuestionIdSet.delete(id));
  state.userStarredQuestions = (state.userStarredQuestions || []).filter((s) => !targetSet.has(String(s.question_id)));
  appStorage.setJSON("cache_starred_questions_" + roll, state.userStarredQuestions);

  targetIds.forEach((qIdStr) => {
    document.querySelectorAll(`.btn-star-q[data-star-qid="${qIdStr}"]`).forEach((btn) => {
      btn.classList.remove("starred");
      btn.title = "Star for Revision";
    });
  });

  actions.refreshLibraryExplorerIfVisible();
  if (document.getElementById("viewDashboard")?.style.display === "flex") actions.renderHomePlaylists();
  if (typeof onAfterUpdate === "function") onAfterUpdate(false);

  const undoFn = async () => {
    backupRecords.forEach((rec) => state.userStarredQuestionIdSet.add(String(rec.question_id)));
    state.userStarredQuestions = [
      ...(state.userStarredQuestions || []).filter((s) => !targetSet.has(String(s.question_id))),
      ...backupRecords
    ];
    appStorage.setJSON("cache_starred_questions_" + roll, state.userStarredQuestions);
    targetIds.forEach((qIdStr) => {
      document.querySelectorAll(`.btn-star-q[data-star-qid="${qIdStr}"]`).forEach((btn) => {
        btn.classList.add("starred");
        btn.title = "Unstar Question";
      });
    });
    actions.refreshLibraryExplorerIfVisible();
    if (document.getElementById("viewDashboard")?.style.display === "flex") actions.renderHomePlaylists();
    if (typeof onAfterUpdate === "function") onAfterUpdate(true);
    await supabaseClient
      .from("starred_questions")
      .upsert(
        backupRecords.map((r) => ({ ...r, student_roll: roll })),
        { onConflict: "student_roll,question_id" }
      );
    actions.showSelectionToast(`Restored ${backupRecords.length} starred question${backupRecords.length === 1 ? "" : "s"}`);
  };

  actions.showSelectionToast(
    `⭐ Unstarred ${targetIds.length} mastered question${targetIds.length === 1 ? "" : "s"}`,
    undoFn
  );

  try {
    await supabaseClient.from("starred_questions").delete().eq("student_roll", roll).in("question_id", targetIds);
  } catch (err) {
    console.error("Batch unstar sync error:", err);
  }
}

export function triggerQuizUnstarMastered() {
  const ids = state.practiceQuestions
    .filter((q, idx) => state.localQuizState.answers[idx]?.isCorrect && actions.isQuestionStarred(q.id))
    .map((q) => String(q.id));
  unstarMasteredQuestionsBatch(ids, () => renderQuizUI());
}

export function triggerExamUnstarMastered() {
  const ids = window._pendingExamMasteredStarIds || [];
  if (!ids.length) return;
  window._pendingExamMasteredStarIds = [];
  unstarMasteredQuestionsBatch(ids, (isUndo) => {
    const bar = document.getElementById("examUnstarMasteredBar");
    if (!bar) return;
    if (isUndo) {
      window._pendingExamMasteredStarIds = ids;
      bar.style.background = "var(--warning-bg-subtle)";
      bar.style.borderColor = "var(--warning-border)";
      bar.innerHTML = `<span style="font-size:11.5px; font-weight:700; color:var(--text-main);">⭐ <strong>${ids.length}</strong> starred ${ids.length === 1 ? "question" : "questions"} solved right</span><button type="button" id="btnExamUnstarMastered" onclick="triggerExamUnstarMastered()" style="height:28px; padding:0 11px; border-radius:6px; border:1px solid var(--success-border); background:var(--success-bg-subtle); color:var(--success-dark); font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap;">Unstar Mastered</button>`;
    } else {
      bar.style.background = "var(--success-bg-subtle)";
      bar.style.borderColor = "var(--success-border)";
      bar.innerHTML = `<span style="font-size:11.5px; font-weight:800; color:var(--success-dark);">✓ ${ids.length} mastered ${ids.length === 1 ? "question" : "questions"} unstarred</span>`;
    }
  });
}

export function finishQuizSession(btnElement) {
  if (state.localQuizState.isFinished) return;

  const btn = btnElement || document.querySelector(".btn-finish-quiz");
  if (btn) {
    btn.classList.add("is-submitting");
    btn.innerHTML = `
      <span class="btn-micro-spinner"></span>
      <span>Compiling Score...</span>
    `;
  }

  setTimeout(() => {
    state.localQuizState.isFinished = true;
    state.localQuizState.filter = "all";
    renderQuizUI();
    scrollToTopOfPractice();
  }, 320);
}

export function triggerQuizRetake() {
  if (!state.practiceQuestions || !state.practiceQuestions.length) return;

  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate(15);
    } catch (e) {}
  }

  const btn = document.querySelector(".btn-retake-glyph");
  if (btn) btn.classList.add("spinning");

  const container = document.getElementById("practiceContainer");
  if (container) container.classList.add("shutter-out");

  setTimeout(() => {
    state.localQuizState = { answers: {}, isFinished: false, filter: "all" };

    if (state.isShuffleEnabled) {
      state.practiceQuestions = shuffleArray(state.practiceQuestions);
    }
    state.practiceQuestions.forEach((q, idx) => {
      q.qNum = idx + 1;
    });

    renderQuizUI();
    scrollToTopOfPractice();

    requestAnimationFrame(() => {
      if (container) container.classList.remove("shutter-out");
    });
  }, 160);
}

export function filterQuizReview(t) {
  const tabs = ["all", "priority", "wrong", "skipped", "starred"];
  const delta = tabs.indexOf(t) - tabs.indexOf(state.localQuizState.filter);
  state.localQuizState.filter = t;
  renderQuizUI();
  const streamEl =
    document.querySelector("#practiceContainer .quiz-cards-stream") || document.getElementById("practiceContainer");
  animateFilterCardsSlide(streamEl, delta);
  centerFilterChipHorizontally(document.querySelector("#practiceContainer .quiz-chip-btn.active"));
}

function renderFlashcardCardDOM() {
  const container = document.getElementById("practiceContainer");
  if (!container) return;
  container.innerHTML = "";

  if (!state.flashcardDeck.length) {
    const totalDeckSize = (state.practiceQuestions || []).length;
    const firstTryCount = flashcardCleanMasteredIdSet.size;
    const missedCount = (state.practiceQuestions || []).filter(
      (q) => q?.id && flashcardMissedIdSet.has(String(q.id))
    ).length;
    const isRetryPass = flashcardOriginalCount < totalDeckSize;
    const canRetryMissed = missedCount > 0 && (missedCount < flashcardOriginalCount || isRetryPass);

    const cleanStarIds = Array.from(flashcardCleanMasteredIdSet).filter((id) => actions.isQuestionStarred(id));
    const unstarBtnLabel =
      firstTryCount === flashcardOriginalCount
        ? `Unstar (${cleanStarIds.length})`
        : `Unstar 1st-Try (${cleanStarIds.length})`;
    const unstarBarHtml =
      cleanStarIds.length > 0
        ? `<div class="fc-unstar-strip">
             <span class="fc-unstar-text">⭐ <strong>${cleanStarIds.length}</strong> starred recalled on 1st try</span>
             <button type="button" class="btn-fc-unstar" onclick="triggerFlashcardUnstarMastered()" title="Unstar questions recalled on 1st try without hitting Forgot/Hard">${unstarBtnLabel}</button>
           </div>`
        : "";

    const restartLabel = isRetryPass ? `↺ All ${totalDeckSize}` : "↺ Restart";
    const primaryActionHtml = canRetryMissed
      ? `<button type="button" class="btn-primary fc-done-btn" onclick="retryMissedFlashcards()">
           <span>Retry ${missedCount} Missed</span>
         </button>`
      : `<button type="button" class="btn-primary fc-done-btn" onclick="switchFlashcardDoneToQuiz()">
           ${getModeSvg("quiz", 14)}<span>Test in Quiz</span>
         </button>`;

    container.innerHTML = `
      ${buildPracticeSubsetBannerHtml("is-fc-width")}
      <div class="practice-loader-card fc-complete-card">
        <div class="fc-complete-trophy">🏆</div>
        <h3 class="fc-complete-title">Deck Conquered!</h3>
        <div class="fc-complete-stats">
          <span class="fc-stat-pill is-pass">1st Try <strong>${firstTryCount}/${flashcardOriginalCount}</strong></span>
          ${missedCount > 0 ? `<span class="fc-stat-pill is-miss">Missed <strong>${missedCount}</strong></span>` : `<span class="fc-stat-pill is-clean">100% Recall</span>`}
        </div>
        ${unstarBarHtml}
        <div class="fc-complete-actions">
          <button type="button" class="btn-secondary fc-done-btn" onclick="resetFlashcardDeck()">
            <span>${restartLabel}</span>
          </button>
          ${primaryActionHtml}
        </div>
      </div>
    `;
    return;
  }

  const q = state.flashcardDeck[0];
  const fcNote = getQuestionNote(q.id);
  const cOpt = (q.options || []).find((o) => isOptionMatching(o.id, q.correctAnswer));
  const cText = cOpt ? actions.getLocalizedText({ en: cOpt.en || cOpt.text, hi: cOpt.hi }) : "";
  const remainingInDeck = state.flashcardDeck.length;
  const progressPct = Math.round((flashcardMasteredCount / flashcardOriginalCount) * 100);

  const layer1Html = remainingInDeck > 1 ? `<div class="flashcard-stack-layer"></div>` : "";
  const layer2Html = remainingInDeck > 2 ? `<div class="flashcard-stack-layer layer-2"></div>` : "";

  const telemetryHtml = `
    <div class="fc-telemetry-strip">
      <span>REMAINING: <strong>${remainingInDeck}</strong></span>
      <span>MASTERED: <strong style="color:var(--success);">${progressPct}%</strong></span>
    </div>
    <div class="fc-progress-bar" style="max-width:580px; margin:0 auto 16px auto;">
      <div class="fc-progress-fill" style="width: ${progressPct}%;"></div>
    </div>
  `;

  const stageHtml = `
    <div class="flashcard-deck-stage">
      ${layer2Html}
      ${layer1Html}
      <div class="flashcard-3d-card" id="flashcardBox" onclick="toggleFlashcard3DFlip()">
        <div class="flashcard-face flashcard-front">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px 8px;">
            <div style="display:inline-flex; align-items:center; gap:6px; min-width:0;">
              <span class="briefing-badge">Q${q.qNum}.</span>
              ${buildOrigQAnchorHtml(q)}
              ${buildPrevWeakTagHtml(q.id)}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <button type="button" class="btn-note-q ${fcNote ? "has-note" : ""}" data-note-qid="${q.id}" onclick="event.stopPropagation(); openQuestionNoteSheet('flashcards', 0)" title="${fcNote ? "Edit Memory Trick / Note" : "Add Memory Trick / Note"}">${noteIconSvg}</button>
              <button type="button" class="btn-flag-q ${isQuestionFlagged(q.id) ? "flagged" : ""}" data-flag-qid="${q.id}" onclick="event.stopPropagation(); openQuestionFlagSheet('flashcards', 0)" title="Flag Question for Backend Fix">${flagIconSvg}</button>
              <button type="button" class="btn-star-q ${actions.isQuestionStarred(q.id) ? "starred" : ""}" data-star-qid="${q.id}" onclick="event.stopPropagation(); toggleQuestionStar('flashcards', 0)" title="${actions.isQuestionStarred(q.id) ? "Unstar Question" : "Star for Revision"}">${starIconSvg}</button>
              <span style="font-size:11px; font-weight:700; color:var(--text-muted);">Tap to Reveal ↺</span>
            </div>
          </div>

          <div class="flashcard-content-scroll">
            <h3 style="font-size:17.5px; line-height:1.6; color:var(--text-main); font-weight:600; text-align:center;">
              ${escapeHtmlText(actions.getLocalizedText(q.content))}
            </h3>
          </div>
          <div style="text-align:center; font-size:11px; font-weight:700; color:var(--text-muted); font-family:var(--font-mono);">
            SPACEBAR OR TAP TO FLIP
          </div>
        </div>

        <div class="flashcard-face flashcard-back">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="briefing-badge" style="background:var(--success-bg-subtle); color:var(--success-dark); border-color:var(--success-border);">ANSWER</span>
            <span style="font-size:11px; font-weight:700; color:var(--text-muted);">Tap to Flip ↻</span>
          </div>
          <div class="flashcard-content-scroll" data-fc-scroll-qid="${q.id}" style="text-align:center;">
            <div class="flashcard-punchline">${escapeHtmlText(cText)}</div>
            ${
              fcNote
                ? `
              <div class="sol-personal-note fc-note-strip" data-note-qid="${q.id}" onclick="event.stopPropagation(); openQuestionNoteSheet('flashcards', 0)" title="Tap to edit note">
                <div class="sol-note-head">
                  <span class="sol-note-label">💡 Memory Trick</span>
                  <span class="sol-note-edit-hint">Edit</span>
                </div>
                <div class="sol-note-text">${escapeHtmlText(fcNote)}</div>
              </div>
            `
                : ""
            }
            <div class="flashcard-context"><strong>Takeaway Context:</strong><br/>${escapeHtmlText(actions.formatExplanation(q.explanation))}</div>
          </div>

          <div style="text-align:center; font-size:11px; font-weight:700; color:var(--text-muted); font-family:var(--font-mono);">
            RATE RETENTION TO ADVANCE
          </div>
        </div>
      </div>
    </div>
  `;

  const dockHtml = `
    <div class="flashcard-controls-dock">
      <button type="button" class="btn-fc-hard" onclick="handleFlashcardGrading(false)">
        <span>⚠️ Forgot / Hard</span>
        <span class="fc-badge-key">1</span>
      </button>
      <button type="button" class="btn-fc-mastered" onclick="handleFlashcardGrading(true)">
        <span>✔ Mastered</span>
        <span class="fc-badge-key">2</span>
      </button>
    </div>
  `;

  container.innerHTML = buildPracticeSubsetBannerHtml("is-fc-width") + telemetryHtml + stageHtml + dockHtml;
  setupFlashcardTouchGestures();
}

export function toggleFlashcard3DFlip() {
  if (isSwipingCard) return;
  const card = document.getElementById("flashcardBox");
  if (!card) return;
  isFlashcardFlipped = !isFlashcardFlipped;
  card.classList.toggle("is-flipped", isFlashcardFlipped);
}

export async function handleFlashcardGrading(isMastered) {
  if (!state.flashcardDeck.length) return;
  const currentQ = state.flashcardDeck.shift();
  const qId = currentQ?.id ? String(currentQ.id) : "";

  if (isMastered) {
    flashcardMasteredCount++;
    if (qId && !flashcardMissedIdSet.has(qId)) {
      flashcardCleanMasteredIdSet.add(qId);
    }
  } else {
    if (qId) flashcardMissedIdSet.add(qId);
    const reinsertIndex = Math.min(state.flashcardDeck.length, 3);
    state.flashcardDeck.splice(reinsertIndex, 0, currentQ);
  }

  isFlashcardFlipped = false;
  renderFlashcardCardDOM();
}

export function triggerFlashcardUnstarMastered() {
  const ids = Array.from(flashcardCleanMasteredIdSet).filter((id) => actions.isQuestionStarred(id));
  if (!ids.length) return;
  unstarMasteredQuestionsBatch(ids, () => renderFlashcardCardDOM());
}

function setupFlashcardKeyboardShortcuts() {
  if (isFlashcardListenerActive) return;
  isFlashcardListenerActive = true;

  window.addEventListener("keydown", (e) => {
    if (e.target && e.target.closest("input, textarea, select")) return;
    const isPracticeView = document.getElementById("viewPractice")?.style.display === "flex";
    const isFcMode = activePracticeMode === "flashcards";
    if (!isPracticeView || !isFcMode || !state.flashcardDeck.length) return;

    if (e.code === "Space") {
      e.preventDefault();
      toggleFlashcard3DFlip();
    } else if (e.key === "1" || e.code === "ArrowLeft") {
      e.preventDefault();
      handleFlashcardGrading(false);
    } else if (e.key === "2" || e.code === "ArrowRight") {
      e.preventDefault();
      handleFlashcardGrading(true);
    }
  });
}

function setupFlashcardTouchGestures() {
  const card = document.getElementById("flashcardBox");
  if (!card || window.innerWidth > 768) return;

  let startX = 0,
    startY = 0,
    startTime = 0;
  card.addEventListener(
    "touchstart",
    (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = Date.now();
    },
    { passive: true }
  );

  card.addEventListener(
    "touchmove",
    (e) => {
      const diffX = e.touches[0].clientX - startX;
      const diffY = e.touches[0].clientY - startY;
      if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 20) {
        card.classList.toggle("swipe-right", diffX > 0);
        card.classList.toggle("swipe-left", diffX < 0);
      }
    },
    { passive: true }
  );

  card.addEventListener(
    "touchend",
    (e) => {
      const diffX = e.changedTouches[0].clientX - startX;
      const diffY = e.changedTouches[0].clientY - startY;
      const elapsed = Date.now() - startTime;
      card.classList.remove("swipe-left", "swipe-right");

      const isHorizontalMotion = Math.abs(diffX) > Math.abs(diffY) * 1.15;

      if (Math.abs(diffX) > 45 && isHorizontalMotion && elapsed < 550) {
        isSwipingCard = true;
        setTimeout(() => {
          isSwipingCard = false;
        }, 320);

        if (diffX > 0) {
          handleFlashcardGrading(true);
        } else {
          handleFlashcardGrading(false);
        }
      }
    },
    { passive: true }
  );
}

export function syncCanonicalModeIcons() {
  const mappings = [
    ["#missionBriefingModal .mode-icon-exam", "exam", 19],
    ["#missionBriefingModal .mode-icon-quiz", "quiz", 19],
    ["#missionBriefingModal .mode-icon-flashcard", "flashcards", 19],
    ["#missionBriefingModal .mode-icon-read", "read", 19],
    ["#practiceModeSwitcherSheet .box-read", "read", 18],
    ["#practiceModeSwitcherSheet .box-quiz", "quiz", 18],
    ["#practiceModeSwitcherSheet .box-fc", "flashcards", 18],
    ["#practiceModeSwitcherSheet .box-exam", "exam", 18]
  ];
  mappings.forEach(([sel, key, sz]) => {
    const el = document.querySelector(sel);
    if (el) el.innerHTML = getModeSvg(key, sz);
  });
}

function updatePracticeModeHeader(titleText, modeKey) {
  activePracticeMode = modeKey;
  const iconWrap = document.getElementById("practiceModeIconWrap");
  if (iconWrap) {
    iconWrap.innerHTML = MODE_ICONS[modeKey] || "";
  }
  const btn = document.getElementById("btnPracticeModeSwitcher");
  if (btn) {
    btn.setAttribute("data-mode", modeKey);
    btn.title = `Current Mode: ${titleText} (Tap to Switch)`;
  }

  const scrollDock = document.querySelector(".practice-scroll-dock");
  if (scrollDock) {
    scrollDock.style.display = modeKey === "flashcards" ? "none" : "block";
  }
}

export function setPracticeMode(modeKey, opts = {}) {
  let targetMode = (modeKey || "read").toLowerCase();
  if (targetMode === "flashcard") targetMode = "flashcards";
  activePracticeMode = targetMode;

  if (!opts.preserveSubset) {
    state.practiceFullQuestions = (state.practiceQuestions || []).map((q, i) => ({
      ...q,
      origQNum: q.origQNum || q.qNum || i + 1
    }));
    state.practiceQuestions = state.practiceFullQuestions.map((q) => ({ ...q }));
    state.activePracticeSubset = null;
    state.practiceBaseMetaSub = document.getElementById("practiceMetaSub")?.innerText || "";
  }

  const readBar = document.getElementById("readFixedFilterBar");
  if (readBar) {
    if (targetMode === "read") {
      readBar.classList.add("show-dock");
    } else {
      readBar.classList.remove("show-dock");
    }
  }
  const modeTitles = {
    read: "Read Mode",
    quiz: "Instant Quiz",
    flashcards: "Flashcards"
  };

  updatePracticeModeHeader(modeTitles[targetMode] || "Practice", targetMode);
  const hasVerifyTarget = Boolean(targetMode === "read" && state.pendingVerifyQuestionId);

  if (targetMode === "read") {
    localReadState = { filter: opts.readFilter || "all" };
    renderReadUI();
  } else if (targetMode === "quiz") {
    state.localQuizState = { answers: {}, isFinished: false, filter: "all" };
    renderQuizUI();
  } else if (targetMode === "flashcards") {
    state.flashcardDeck =
      state.practiceQuestions && state.practiceQuestions.length ? [...state.practiceQuestions] : [];
    flashcardOriginalCount = state.flashcardDeck.length;
    flashcardMasteredCount = 0;
    flashcardMissedIdSet.clear();
    flashcardCleanMasteredIdSet.clear();
    isFlashcardFlipped = false;
    setupFlashcardKeyboardShortcuts();
    renderFlashcardCardDOM();
  }
  syncPracticeModeSwitcherBadge();
  if (!hasVerifyTarget) {
    scrollToTopOfPractice();
  }
}

export function resetFlashcardDeck() {
  state.flashcardDeck = [...state.practiceQuestions];
  flashcardOriginalCount = state.practiceQuestions.length;
  flashcardMasteredCount = 0;
  flashcardMissedIdSet.clear();
  flashcardCleanMasteredIdSet.clear();
  isFlashcardFlipped = false;
  renderFlashcardCardDOM();
}

export function retryMissedFlashcards() {
  const missedList = (state.practiceQuestions || []).filter(
    (q) => q?.id && flashcardMissedIdSet.has(String(q.id))
  );
  if (!missedList.length) return resetFlashcardDeck();
  state.flashcardDeck = state.isShuffleEnabled ? shuffleArray(missedList) : [...missedList];
  flashcardOriginalCount = state.flashcardDeck.length;
  flashcardMasteredCount = 0;
  flashcardMissedIdSet.clear();
  flashcardCleanMasteredIdSet.clear();
  isFlashcardFlipped = false;
  renderFlashcardCardDOM();
}

export function switchFlashcardDoneToQuiz() {
  if (!state.practiceQuestions?.length) return;
  if (state.isShuffleEnabled) {
    state.practiceQuestions = reindexPracticeQuestions(state.practiceQuestions, true);
  }
  if (state.currentPracticeContext?.type === "test" && state.currentPracticeContext.id > 0 && !state.activePracticeSubset) {
    actions.recordSetHistory(state.currentPracticeContext.id, "quiz");
  }
  setPracticeMode("quiz", { preserveSubset: true });
}


function getPracticeSwitcherContext() {
  const ctxType = state.currentPracticeContext?.type;
  const isSingleVerify = ctxType === "verify_flag" || ctxType === "verify_note";
  const fullCount = state.practiceFullQuestions.length || (state.practiceQuestions || []).length;

  if (state.activePracticeSubset) {
    const meta = getPracticeSubsetFilterMeta(state.activePracticeSubset.filter);
    const totalCount = state.activePracticeSubset.totalCount || fullCount;
    return {
      isSingleVerify,
      hasSubset: true,
      isInSubsetNow: true,
      filter: state.activePracticeSubset.filter,
      label: meta.label,
      icon: meta.icon,
      tone: meta.tone,
      subsetCount: (state.practiceQuestions || []).length,
      totalCount,
      returnView: state.activePracticeSubset.returnView || null
    };
  }

  if (
    activePracticeMode === "read" &&
    !isSingleVerify &&
    (localReadState.filter === "starred" || localReadState.filter === "last_weak")
  ) {
    const source = state.practiceFullQuestions.length ? state.practiceFullQuestions : state.practiceQuestions || [];
    let subsetCount = 0;
    source.forEach((q) => {
      if (localReadState.filter === "starred" && actions.isQuestionStarred(q.id)) subsetCount++;
      else if (localReadState.filter === "last_weak" && getReadLastWeakStatus(q.id)) subsetCount++;
    });
    const isRedundantStarredBank =
      localReadState.filter === "starred" && ctxType === "starred_bank" && subsetCount === source.length;

    if (subsetCount > 0 && !isRedundantStarredBank) {
      const meta = getPracticeSubsetFilterMeta(localReadState.filter);
      return {
        isSingleVerify,
        hasSubset: true,
        isInSubsetNow: false,
        filter: localReadState.filter,
        label: meta.label,
        icon: meta.icon,
        tone: meta.tone,
        subsetCount,
        totalCount: source.length,
        returnView: null
      };
    }
  }

  return {
    isSingleVerify,
    hasSubset: false,
    isInSubsetNow: false,
    filter: "all",
    label: "Full Set",
    icon: "",
    tone: "",
    subsetCount: fullCount,
    totalCount: fullCount,
    returnView: null
  };
}

function syncPracticeModeSwitcherBadge() {
  const btn = document.getElementById("btnPracticeModeSwitcher");
  const badge = document.getElementById("practiceModeScopeCount");
  if (!btn || !badge) return;

  const ctx = getPracticeSwitcherContext();
  if (ctx.hasSubset && ctx.subsetCount > 0) {
    badge.textContent = String(ctx.subsetCount);
    badge.classList.add("is-visible");
    btn.setAttribute("data-scope-tone", ctx.tone);
    btn.title = `Switch Mode • ${ctx.label} (${ctx.subsetCount} of ${ctx.totalCount})`;
  } else {
    badge.textContent = "";
    badge.classList.remove("is-visible");
    btn.removeAttribute("data-scope-tone");
  }
}

function syncModeSwitcherSheetUI() {
  const sheet = document.getElementById("practiceModeSwitcherSheet");
  if (!sheet) return;

  const headingEl = sheet.querySelector(".sheet-heading");
  const headRow = sheet.querySelector(".sheet-header-row");
  const readBtn = document.getElementById("modeBtn_read");
  const quizBtn = document.getElementById("modeBtn_quiz");
  const fcBtn = document.getElementById("modeBtn_flashcards");
  const examBtn = document.getElementById("modeBtn_exam");
  const examDiv = sheet.querySelector(".mode-switch-divider");

  let scopeBar = document.getElementById("modeSwitcherScopeBar");
  if (!scopeBar && headRow) {
    scopeBar = document.createElement("div");
    scopeBar.id = "modeSwitcherScopeBar";
    scopeBar.className = "mode-switcher-scope-bar";
    headRow.insertAdjacentElement("afterend", scopeBar);
  }

  let subNote = document.getElementById("modeSwitcherSubsetNote");
  if (!subNote && headRow) {
    subNote = document.createElement("div");
    subNote.id = "modeSwitcherSubsetNote";
    subNote.className = "mode-switcher-subset-note";
    (scopeBar || headRow).insertAdjacentElement("afterend", subNote);
  }

  if (modeSwitcherOrigin === "solutions") {
    const activeSolFilter = getCurrentSolutionsFilter();
    const solMeta = SOLUTIONS_FILTER_META[activeSolFilter];
    const solBtn = document.getElementById("btnSolutionsModeSwitcher");
    const visCnt = Number(solBtn?.dataset.visibleCount) || getSolutionsSubsetQuestions(activeSolFilter).length;
    const totCnt = Number(solBtn?.dataset.totalCount) || (state.testQuestions || []).length;
    const bdHtml = solBtn?.dataset.breakdownHtml || "";

    if (headingEl) headingEl.textContent = "DRILL FILTERED QUESTIONS";
    if (scopeBar) scopeBar.style.display = "none";
    if (subNote && solMeta) {
      subNote.innerHTML = `<span>${solMeta.icon}</span><span><strong>${visCnt} ${solMeta.label}</strong> (of ${totCnt})${bdHtml ? ` · ${bdHtml}` : ""} · Practice only — Exam record untouched.</span>`;
      subNote.style.display = "flex";
    }
    if (readBtn) readBtn.style.display = "none";
    if (quizBtn) {
      quizBtn.style.display = "flex";
      quizBtn.classList.remove("active-mode");
    }
    if (fcBtn) {
      fcBtn.style.display = "flex";
      fcBtn.classList.remove("active-mode");
    }
    if (examDiv) examDiv.style.display = "none";
    if (examBtn) examBtn.style.display = "none";
    return;
  }

  const ctx = getPracticeSwitcherContext();
  if (headingEl) headingEl.textContent = "SWITCH MODE";
  if (subNote) subNote.style.display = "none";

  if (scopeBar) {
    if (ctx.hasSubset) {
      if (!scopeBar.querySelector(".mode-switcher-scope-track")) {
        scopeBar.innerHTML = `
          <div class="mode-switcher-scope-track" role="group" aria-label="Question Scope">
            <span class="scope-sliding-thumb" aria-hidden="true"></span>
            <button type="button" id="btnScopeSubset" class="btn-scope-opt" onclick="setModeSwitcherScope('subset')">
              <span class="scope-opt-icon"></span>
              <span class="scope-opt-label"></span>
              <span class="scope-opt-count"></span>
            </button>
            <button type="button" id="btnScopeFull" class="btn-scope-opt" onclick="setModeSwitcherScope('full')">
              <span class="scope-opt-icon">${DRILL_FILTER_SVGS.layers}</span>
              <span class="scope-opt-label">Full Set</span>
              <span class="scope-opt-count"></span>
            </button>
          </div>
          <div class="scope-micro-hint" id="modeSwitcherScopeHint">
            <span class="scope-hint-dot" aria-hidden="true"></span>
            <span class="scope-hint-text"></span>
          </div>
        `;
      }

      const track = scopeBar.querySelector(".mode-switcher-scope-track");
      const subBtn = scopeBar.querySelector("#btnScopeSubset");
      const fullBtn = scopeBar.querySelector("#btnScopeFull");
      const hintEl = scopeBar.querySelector("#modeSwitcherScopeHint");
      const isSubsetSelected = modeSwitcherScope === "subset";

      if (track) {
        track.style.setProperty("--scope-cols", "2");
        track.style.setProperty("--scope-idx", isSubsetSelected ? "0" : "1");
        track.setAttribute("data-active", isSubsetSelected ? "subset" : "full");
        track.setAttribute("data-tone", ctx.tone || "");
      }

      if (subBtn) {
        subBtn.className = `btn-scope-opt ${ctx.tone || ""} ${isSubsetSelected ? "active" : ""}`.trim();
        subBtn.setAttribute("aria-pressed", String(isSubsetSelected));
        const iconSlot = subBtn.querySelector(".scope-opt-icon");
        const labelSlot = subBtn.querySelector(".scope-opt-label");
        const countSlot = subBtn.querySelector(".scope-opt-count");
        if (iconSlot) iconSlot.innerHTML = ctx.icon || "";
        if (labelSlot) labelSlot.textContent = ctx.label;
        if (countSlot) countSlot.textContent = String(ctx.subsetCount);
      }

      if (fullBtn) {
        fullBtn.className = `btn-scope-opt is-full-opt ${!isSubsetSelected ? "active" : ""}`.trim();
        fullBtn.setAttribute("aria-pressed", String(!isSubsetSelected));
        const countSlot = fullBtn.querySelector(".scope-opt-count");
        if (countSlot) countSlot.textContent = String(ctx.totalCount);
      }

      if (hintEl) {
        hintEl.setAttribute("data-scope", isSubsetSelected ? "subset" : "full");
        hintEl.setAttribute("data-tone", ctx.tone || "");
        const hintText = hintEl.querySelector(".scope-hint-text");
        if (hintText) {
          hintText.textContent = isSubsetSelected
            ? `DRILLING ${ctx.subsetCount} ${ctx.label.toUpperCase()}${!ctx.isSingleVerify ? " • EXAM LOCKED" : ""}`
            : `ALL ${ctx.totalCount} QUESTIONS${!ctx.isSingleVerify ? " • EXAM UNLOCKED" : ""}`;
        }
      }

      scopeBar.style.display = "flex";
    } else {
      scopeBar.style.display = "none";
    }
  }

  const isSubsetActive = ctx.hasSubset && modeSwitcherScope === "subset";
  const showExam = !ctx.isSingleVerify && !isSubsetActive;

  if (readBtn) {
    readBtn.style.display = "flex";
    const rTitle = readBtn.querySelector(".mode-card-title");
    const rSub = readBtn.querySelector(".mode-card-sub");
    if (isSubsetActive && ctx.isInSubsetNow && ctx.returnView === "viewSolutions") {
      if (rTitle) rTitle.textContent = "Back to Solutions";
      if (rSub) rSub.textContent = "Return to filtered exam review";
    } else {
      if (rTitle) rTitle.textContent = "Read Mode";
      if (rSub) rSub.textContent = "Instant Guide & Direct Key Context";
    }
  }
  if (quizBtn) quizBtn.style.display = "flex";
  if (fcBtn) fcBtn.style.display = "flex";
  if (examDiv) examDiv.style.display = showExam ? "flex" : "none";
  if (examBtn) examBtn.style.display = showExam ? "flex" : "none";

  const scopeChangedFromCurrent = ctx.hasSubset && modeSwitcherScope === "full";

  ["read", "quiz", "flashcards"].forEach((m) => {
    const btn = document.getElementById(`modeBtn_${m}`);
    if (btn) btn.classList.toggle("active-mode", !scopeChangedFromCurrent && m === activePracticeMode);
  });
}

export function setModeSwitcherScope(scopeKey) {
  modeSwitcherScope = scopeKey === "full" ? "full" : "subset";
  syncModeSwitcherSheetUI();
}

function openModeSwitcherSheet(origin) {
  const sheet = document.getElementById("practiceModeSwitcherSheet");
  const overlay = document.getElementById("practiceModeSwitcherOverlay");
  const shuffleToggle = document.getElementById("togglePracticeSwitchShuffle");
  if (!sheet || !overlay) return;

  modeSwitcherOrigin = origin;
  modeSwitcherScope =
    origin === "solutions" ? "subset" : getPracticeSwitcherContext().hasSubset ? "subset" : "full";
  if (shuffleToggle) shuffleToggle.checked = state.isShuffleEnabled;
  syncModeSwitcherSheetUI();

  overlay.style.display = "block";
  overlay.style.pointerEvents = "auto";
  sheet.style.display = "block";
}

export const openSolutionsModeSwitcher = () => openModeSwitcherSheet("solutions");
export const openPracticeModeSwitcher = () => openModeSwitcherSheet("practice");

export function closePracticeModeSwitcher() {
  const sheet = document.getElementById("practiceModeSwitcherSheet");
  const overlay = document.getElementById("practiceModeSwitcherOverlay");
  if (sheet) sheet.style.display = "none";
  if (overlay) {
    overlay.style.display = "none";
    overlay.style.pointerEvents = "none";
  }
}

export function switchActivePracticeMode(targetMode) {
  const origin = modeSwitcherOrigin;
  const chosenScope = modeSwitcherScope;
  closePracticeModeSwitcher();

  const shuffleToggle = document.getElementById("togglePracticeSwitchShuffle");
  if (shuffleToggle) actions.toggleShuffleSetting(shuffleToggle.checked);

  if (origin === "solutions") {
    if (targetMode === "quiz" || targetMode === "flashcards") {
      startSolutionsSubsetDrill(getCurrentSolutionsFilter(), targetMode);
    }
    return;
  }

  if (targetMode === "exam") {
    actions.showAppNoticeModal(
      "Official Examination",
      "Launch TCS iON Exam Console?",
      "Once you enter Exam Mode, official testing rules apply: active countdown timer, negative marking (+2.00 / -0.50), and no switching back without aborting.",
      "🎯",
      "Yes, Launch Exam",
      () => executeExamLaunchFromPractice(),
      "Stay in Practice"
    );
    return;
  }

  if (!state.practiceQuestions || !state.practiceQuestions.length) return;
  const ctx = getPracticeSwitcherContext();

  if (ctx.hasSubset && !ctx.isInSubsetNow && chosenScope === "subset") {
    if (targetMode === "read") return;
    startReadSubsetDrill(ctx.filter, targetMode);
    return;
  }

  if (ctx.hasSubset && !ctx.isInSubsetNow && chosenScope === "full" && targetMode === "read") {
    filterReadMode("all");
    return;
  }

  if (ctx.isInSubsetNow) {
    if (chosenScope === "subset") {
      if (targetMode === "read") {
        exitPracticeSubsetDrill("read");
        return;
      }
      if (targetMode === activePracticeMode) return;
      state.practiceQuestions = reindexPracticeQuestions(state.practiceQuestions, state.isShuffleEnabled);
      setPracticeMode(targetMode, { preserveSubset: true });
      return;
    } else {
      exitPracticeSubsetDrill(targetMode === "read" ? "read_full" : targetMode);
      return;
    }
  }

  if (targetMode === activePracticeMode) return;

  state.practiceQuestions = reindexPracticeQuestions(state.practiceQuestions, state.isShuffleEnabled);

  if (state.currentPracticeContext?.type === "test" && state.currentPracticeContext.id > 0) {
    actions.recordSetHistory(state.currentPracticeContext.id, targetMode);
  }
  setPracticeMode(targetMode, { preserveSubset: true });
}

// 🚀 UNIVERSAL QUESTION CARD BUILDER (ZERO-REDUNDANCY & REVIEW-SAFE)
export function buildQuestionCardDOM(q, idx, mode, stateObj) {
  const isSt = actions.isQuestionStarred(q.id);
  let badgeHtml = "";
  let oHtml = "";
  let showExp = false;

  const isReview = mode === "review";
  const isQuiz = mode === "quiz";
  const isRead = mode === "read";

  let sAns = null;
  if (isQuiz || isReview) {
    sAns = stateObj.answers && stateObj.answers[idx] !== undefined ? stateObj.answers[idx] : null;
  }

  if (isReview) {
    const uAns = sAns ? sAns.selected : null;
    const isUserCorrect = uAns && isOptionMatching(uAns, q.correctAnswer);
    const sText = uAns ? (isUserCorrect ? "Right" : "Wrong") : "Skipped";
    const sClass = uAns ? (isUserCorrect ? "sol-status-correct" : "sol-status-incorrect") : "sol-status-unattempted";
    const isMarkedReview = sAns && (sAns.status === 3 || sAns.status === 4);
    const markedDot = isMarkedReview
      ? `<span class="sol-marked-dot" title="Marked for Review" aria-label="Marked for Review"></span>`
      : "";
    badgeHtml = `<span class="sol-status-badge ${sClass}">${sText}</span>${markedDot}`;
    showExp = true;
  } else if (isQuiz) {
    if (sAns) {
      badgeHtml = `<span id="quizBadge_${idx}" class="sol-status-badge ${sAns.isCorrect ? "sol-status-correct" : "sol-status-incorrect"}">${sAns.isCorrect ? "Right" : "Wrong"}</span>`;
      showExp = true;
    } else if (stateObj.isFinished) {
      badgeHtml = `<span id="quizBadge_${idx}" class="sol-status-badge sol-status-unattempted">Skipped</span>`;
      showExp = true;
    } else {
      badgeHtml = `<span id="quizBadge_${idx}" class="sol-status-badge" style="display:none;"></span>`;
    }
    badgeHtml += buildPrevWeakTagHtml(q.id);
  } else if (isRead && stateObj?.filter === "last_weak") {
    const lastStatus = getReadLastWeakStatus(q.id);
    const markedDot = isReadLastWeakMarked(q.id)
      ? `<span class="sol-marked-dot" title="Marked for Review in last exam attempt" aria-label="Marked for Review"></span>`
      : "";
    if (lastStatus === "wrong") {
      badgeHtml = `<span class="sol-status-badge sol-status-incorrect" title="Wrong in your last exam attempt">Wrong</span>${markedDot}`;
    } else if (lastStatus === "skipped") {
      badgeHtml = `<span class="sol-status-badge sol-status-unattempted" title="Skipped in your last exam attempt">Skipped</span>${markedDot}`;
    } else if (lastStatus === "marked_right") {
      badgeHtml = `<span class="sol-status-badge sol-status-correct" title="Right, but Marked for Review in your last exam attempt">Right</span>${markedDot}`;
    }
  }

  oHtml = (q.options || [])
    .map((opt) => {
      const oid = String(opt.id);
      let oCls = isRead || isReview ? "sol-option" : "option-row";
      let feedbackSymbol = "";
      let bubbleHtml = "";

      const isActualCorrect = isOptionMatching(oid, q.correctAnswer);
      const uAnsStr = sAns ? sAns.selected : null;

      if (isRead) {
        if (isActualCorrect) {
          oCls += " sol-opt-correct";
          feedbackSymbol = `<span class="opt-feedback-indicator badge-correct" title="Correct Answer">${checkIconSvg}</span>`;
        }
      } else if (isReview) {
        let bubbleCls = "sol-radio-bubble bubble-neutral";
        let bubbleIcon = "";
        if (isActualCorrect) {
          oCls += " sol-opt-correct";
          bubbleCls = "sol-radio-bubble bubble-correct";
          bubbleIcon = checkIconSvg;
        } else if (uAnsStr && isOptionMatching(oid, uAnsStr)) {
          oCls += " sol-opt-wrong";
          bubbleCls = "sol-radio-bubble bubble-wrong";
          bubbleIcon = crossIconSvg;
        }
        bubbleHtml = `<span class="${bubbleCls}">${bubbleIcon}</span>`;
      } else if (isQuiz) {
        if (sAns) {
          if (isActualCorrect) {
            oCls += " sol-opt-correct";
            feedbackSymbol = `<span class="opt-feedback-indicator badge-correct">${checkIconSvg}</span>`;
          } else if (isOptionMatching(oid, uAnsStr) && !sAns.isCorrect) {
            oCls += " sol-opt-wrong";
            feedbackSymbol = `<span class="opt-feedback-indicator badge-wrong">${crossIconSvg}</span>`;
          }
        } else if (stateObj.isFinished && isActualCorrect) {
          oCls += " sol-opt-correct";
          feedbackSymbol = `<span class="opt-feedback-indicator badge-correct">${checkIconSvg}</span>`;
        }
        oCls += ` quiz-opt-${idx}`;
      }

      const isClickable = isQuiz && !sAns && !stateObj.isFinished;
      const styleStr = isClickable ? "cursor:pointer;" : "pointer-events:none;";
      const dataAttr = isQuiz ? `data-opt-id="${opt.id}"` : "";

      return `
      <div class="${oCls}" ${dataAttr} style="${styleStr}">
        ${isReview ? bubbleHtml : `<span class="opt-index-badge">${opt.id}</span>`}
        <span class="${isReview ? "sol-option-text" : "opt-text-label"}">${escapeHtmlText(actions.getLocalizedText({ en: opt.en || opt.text, hi: opt.hi }))}</span>
        ${feedbackSymbol}
      </div>
    `;
    })
    .join("");

  const card = document.createElement("div");
  card.className = `solution-card ${isSt ? "card-starred" : ""}`;
  card.id = `${mode}Card_${idx}`;
  card.style.marginBottom = isRead ? "16px" : "20px";

  const existingNote = getQuestionNote(q.id);
  const noteBtnHtml = `
    <button type="button" class="btn-note-q ${existingNote ? "has-note" : ""}" data-note-qid="${q.id}" onclick="openQuestionNoteSheet('${mode}', ${idx})" title="${existingNote ? "Edit Memory Trick / Note" : "Add Memory Trick / Note"}">
      ${noteIconSvg}
    </button>
  `;
  const isFlagged = isQuestionFlagged(q.id);
  const flagBtnHtml = `
    <button type="button" class="btn-flag-q ${isFlagged ? "flagged" : ""}" data-flag-qid="${q.id}" onclick="openQuestionFlagSheet('${mode}', ${idx})" title="${isFlagged ? "Flagged (Tap to Edit or Remove)" : "Flag Question for Backend Fix"}">
      ${flagIconSvg}
    </button>
  `;
  const starBtnHtml = `
    <button type="button" class="btn-star-q ${isSt ? "starred" : ""}" data-star-qid="${q.id}" onclick="toggleQuestionStar('${mode}', ${idx})" title="${isSt ? "Remove Star" : "Star for Revision"}">
      ${starIconSvg}
    </button>
  `;
  const canShowNoteNow = Boolean(existingNote && (isRead || showExp));
  const qHeadingText = window.innerWidth <= 768 ? `Q${q.qNum}.` : `Question ${q.qNum}`;
  card.innerHTML = `
    <div class="sol-q-header">
      <div class="sol-q-title-wrap">
        <span class="sol-q-title">${qHeadingText}</span>
        ${isQuiz ? buildOrigQAnchorHtml(q) : ""}
        ${badgeHtml}
      </div>
      <div class="sol-q-actions">
        ${noteBtnHtml}
        ${flagBtnHtml}
        ${starBtnHtml}
      </div>
    </div>
    <div class="sol-content">${escapeHtmlText(actions.getLocalizedText(q.content))}</div>
    <div id="${mode}Opts_${idx}">${oHtml}</div>
    <div id="${mode}Note_${idx}" class="sol-personal-note" data-note-qid="${q.id}" data-note-mode="${mode}" data-note-idx="${idx}" onclick="openQuestionNoteSheet('${mode}', ${idx})" style="display:${canShowNoteNow ? "block" : "none"};" title="Tap to edit note">
      <div class="sol-note-head">
        <span class="sol-note-label">💡 Memory Trick</span>
        <span class="sol-note-edit-hint">Edit</span>
      </div>
      <div class="sol-note-text">${escapeHtmlText(existingNote)}</div>
    </div>
    <div id="${mode}Exp_${idx}" class="sol-explanation" style="display:${isRead || showExp ? "block" : "none"};"><strong>Explanation:</strong><br/>${escapeHtmlText(actions.formatExplanation(q.explanation))}</div>
  `;

  if (isQuiz && !sAns && !stateObj.isFinished) {
    card.querySelectorAll(`.quiz-opt-${idx}`).forEach((row) => {
      row.onclick = async () => {
        const selId = row.getAttribute("data-opt-id");
        const isC = isOptionMatching(selId, q.correctAnswer);
        stateObj.answers[idx] = { selected: selId, isCorrect: isC };

        const badge = document.getElementById(`quizBadge_${idx}`);
        if (badge) {
          badge.style.display = "inline-flex";
          badge.className = `sol-status-badge ${isC ? "sol-status-correct" : "sol-status-incorrect"}`;
          badge.innerText = isC ? "Right" : "Wrong";
        }

        card.querySelectorAll(`.quiz-opt-${idx}`).forEach((el) => {
          el.style.pointerEvents = "none";
          const optVal = el.getAttribute("data-opt-id");
          if (isOptionMatching(optVal, q.correctAnswer)) {
            el.classList.remove("sol-opt-wrong");
            el.classList.add("sol-opt-correct");
            if (!el.querySelector(".opt-feedback-indicator")) {
              const ind = document.createElement("span");
              ind.className = "opt-feedback-indicator badge-correct";
              ind.innerHTML = checkIconSvg;
              el.appendChild(ind);
            }
          } else if (isOptionMatching(optVal, selId) && !isC) {
            el.classList.add("sol-opt-wrong");
            if (!el.querySelector(".opt-feedback-indicator")) {
              const ind = document.createElement("span");
              ind.className = "opt-feedback-indicator badge-wrong";
              ind.innerHTML = crossIconSvg;
              el.appendChild(ind);
            }
          }
        });

        const noteEl = document.getElementById(`quizNote_${idx}`);
        if (noteEl && getQuestionNote(q.id)) noteEl.style.display = "block";

        const exp = document.getElementById(`quizExp_${idx}`);
        if (exp) exp.style.display = "block";
      };
    });
  }

  return card;
}

function executeExamLaunchFromPractice() {
  if (!state.currentPracticeContext) return;

  const ctxId = Number(state.currentPracticeContext.id);
  if ((state.currentPracticeContext.type === "test" || state.currentPracticeContext.type === "solutions_drill") && ctxId > 0) {
    launchAssessment(ctxId);
  } else if (
    state.currentPracticeContext.type === "booster" ||
    (state.currentPracticeContext.type === "solutions_drill" && ctxId === -1)
  ) {
    actions.launchBoosterMode("exam");
  } else if (
    state.currentPracticeContext.type === "mistake_bank" ||
    (state.currentPracticeContext.type === "solutions_drill" && ctxId === -3)
  ) {
    actions.launchSubjectMistakeMode("exam");
  } else if (
    state.currentPracticeContext.type === "starred_bank" ||
    (state.currentPracticeContext.type === "solutions_drill" && (ctxId === -4 || ctxId === -5 || ctxId === -7))
  ) {
    const isTopic =
      state.currentPracticeContext.type === "solutions_drill"
        ? ctxId === -5
        : Boolean(state.currentPracticeContext.isTopicScoped);
    const isCross =
      state.currentPracticeContext.type === "solutions_drill"
        ? ctxId === -7
        : Boolean(state.currentPracticeContext.isCrossSubject);
    actions.launchStarredBankMode("exam", isTopic, isCross);
  } else if (state.currentPracticeContext.type === "solutions_drill" && ctxId === -6) {
    actions.openCustomMockModal();
  }
}

// Global inline-handler bindings
window.scrollToTopOfPractice = scrollToTopOfPractice;
window.launchPracticeMode = launchPracticeMode;
window.startReadSubsetDrill = startReadSubsetDrill;
window.startQuizRemainingDrill = startQuizRemainingDrill;
window.exitPracticeSubsetDrill = exitPracticeSubsetDrill;
window.filterReadMode = filterReadMode;
window.toggleQuestionStar = toggleQuestionStar;
window.unstarMasteredQuestionsBatch = unstarMasteredQuestionsBatch;
window.triggerQuizUnstarMastered = triggerQuizUnstarMastered;
window.triggerExamUnstarMastered = triggerExamUnstarMastered;
window.finishQuizSession = finishQuizSession;
window.triggerQuizRetake = triggerQuizRetake;
window.filterQuizReview = filterQuizReview;
window.toggleFlashcard3DFlip = toggleFlashcard3DFlip;
window.handleFlashcardGrading = handleFlashcardGrading;
window.triggerFlashcardUnstarMastered = triggerFlashcardUnstarMastered;
window.setPracticeMode = setPracticeMode;
window.resetFlashcardDeck = resetFlashcardDeck;
window.retryMissedFlashcards = retryMissedFlashcards;
window.switchFlashcardDoneToQuiz = switchFlashcardDoneToQuiz;
window.setModeSwitcherScope = setModeSwitcherScope;
window.openSolutionsModeSwitcher = openSolutionsModeSwitcher;
window.openPracticeModeSwitcher = openPracticeModeSwitcher;
window.closePracticeModeSwitcher = closePracticeModeSwitcher;
window.switchActivePracticeMode = switchActivePracticeMode;
