import { isOptionMatching, shuffleArray } from "./utils.js";
import { DRILL_FILTER_SVGS } from "./icons.js";
import { state, actions } from "./state.js";
import { closeExamModal } from "./exam.js";

// ==========================================================================
// 🚀 EXAM SOLUTIONS VIEW WITH 5-WAY SMART FILTER & SUBSET DRILL ENGINE
// ==========================================================================
let currentSolutionsFilter = "all";

export function getCurrentSolutionsFilter() {
  return currentSolutionsFilter;
}

export function setCurrentSolutionsFilter(filterType) {
  currentSolutionsFilter = filterType || "all";
}

export const SOLUTIONS_FILTER_META = {
  priority: { label: "Priority", icon: DRILL_FILTER_SVGS.target, tone: "is-weak" },
  wrong: { label: "Mistakes", icon: DRILL_FILTER_SVGS.wrong, tone: "is-weak" },
  skipped: { label: "Skipped", icon: DRILL_FILTER_SVGS.skipped, tone: "is-skipped" },
  marked: { label: "Marked", icon: DRILL_FILTER_SVGS.marked, tone: "is-marked" }
};

export function centerFilterChipHorizontally(chipEl) {
  if (!chipEl) return;
  const strip = chipEl.closest(".quiz-filter-strip, .solutions-filter-strip, .read-filter-strip");
  if (!strip) return;

  requestAnimationFrame(() => {
    const stripRect = strip.getBoundingClientRect();
    const chipRect = chipEl.getBoundingClientRect();
    const chipCenterInStrip = chipRect.left - stripRect.left + strip.scrollLeft + chipRect.width / 2;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const targetLeft = Math.min(maxScroll, Math.max(0, chipCenterInStrip - strip.clientWidth / 2));

    strip.scrollTo({ left: targetLeft, behavior: "smooth" });
  });
}

export function animateFilterCardsSlide(targetEl, delta) {
  if (!targetEl || !delta) return;
  const animClass = delta > 0 ? "tab-slide-left" : "tab-slide-right";
  targetEl.classList.remove("tab-slide-left", "tab-slide-right");
  void targetEl.offsetWidth;
  targetEl.classList.add(animClass);
}

function buildWeakBreakdownHtml(w = 0, s = 0, m = 0) {
  const parts = [];
  if (w) parts.push(`<span class="rd-w">${w}W</span>`);
  if (s) parts.push(`<span class="rd-s">${s}S</span>`);
  if (m) parts.push(`<span class="rd-m">${m}M</span>`);
  return parts.join(`<span class="rd-dot">·</span>`);
}

export function getSolutionsSubsetQuestions(filterType) {
  const list = [];
  (state.testQuestions || []).forEach((q, idx) => {
    const resp = state.userResponses?.[idx];
    const uAns = resp ? resp.selected : null;
    const isMarked = Boolean(resp && (resp.status === 3 || resp.status === 4));
    const isWrong = Boolean(uAns && !isOptionMatching(uAns, q.correctAnswer));
    const isSkipped = Boolean(!uAns);

    const match =
      (filterType === "priority" && (isWrong || isSkipped || isMarked)) ||
      (filterType === "wrong" && isWrong) ||
      (filterType === "skipped" && isSkipped) ||
      (filterType === "marked" && isMarked);

    if (match) {
      list.push({
        ...q,
        origQNum: q.origQNum || q.qNum || idx + 1,
        qNum: list.length + 1
      });
    }
  });
  return list;
}

export function reindexPracticeQuestions(list, applyShuffle = false) {
  const ordered = applyShuffle ? shuffleArray(list || []) : [...(list || [])];
  return ordered.map((q, idx) => ({
    ...q,
    origQNum: q.origQNum || q.qNum || idx + 1,
    qNum: idx + 1
  }));
}

export function openSolutionsView() {
  closeExamModal();
  const examTitleEl = document.getElementById("solExamTitle");
  if (examTitleEl) examTitleEl.innerText = state.activeTest?.title || "Assessment";

  actions.switchView("viewSolutions", false);
  history.replaceState({ view: "viewSolutions" }, "", "#viewSolutions");

  currentSolutionsFilter = "all";
  renderSolutionsUI();
}

export function filterSolutionsView(filterType) {
  const tabs = ["all", "priority", "wrong", "skipped", "marked"];
  const delta = tabs.indexOf(filterType) - tabs.indexOf(currentSolutionsFilter);
  currentSolutionsFilter = filterType;
  renderSolutionsUI();
  animateFilterCardsSlide(document.getElementById("solutionsContainer"), delta);
  centerFilterChipHorizontally(document.querySelector("#solutionsFixedFilterBar .sol-filter-btn.active"));
}

export function startSolutionsSubsetDrill(filterType, targetMode) {
  const meta = SOLUTIONS_FILTER_META[filterType];
  if (!meta) return;

  let subset = getSolutionsSubsetQuestions(filterType);
  if (!subset.length) {
    return actions.showSelectionToast(`No ${meta.label.toLowerCase()} questions to drill`);
  }

  subset = reindexPracticeQuestions(subset, state.isShuffleEnabled);

  const fullCount = (state.testQuestions || []).length;
  const subTitle = state.activeTest?.title || "Exam Solutions";
  const subLabel = state.activeTest?.subject || state.activeSubject || "Assessment";

  state.currentPracticeContext = {
    type: "solutions_drill",
    sourceFilter: filterType,
    id: state.activeTest?.id || null
  };
  state.practiceFullQuestions = (state.testQuestions || []).map((q, idx) => ({
    ...q,
    origQNum: q.origQNum || q.qNum || idx + 1
  }));
  state.practiceQuestions = subset;
  state.practiceBaseMetaSub = `${subLabel} • ${fullCount} Questions`;
  state.activePracticeSubset = {
    filter: filterType,
    label: meta.label,
    totalCount: fullCount,
    returnView: "viewSolutions",
    returnSolutionsFilter: filterType
  };

  const tEl = document.getElementById("practiceSetTitle");
  const subEl = document.getElementById("practiceMetaSub");
  if (tEl) {
    tEl.innerText = subTitle;
    tEl.title = subTitle;
  }
  if (subEl) {
    subEl.innerText = `${subLabel} • ${meta.label} (${subset.length} of ${fullCount})`;
  }

  actions.switchView("viewPractice", true);
  history.replaceState({ page: "practice-subset", view: "viewPractice", filter: filterType }, "", "#practice_subset");
  actions.setPracticeMode(targetMode, { preserveSubset: true });
}

export function renderSolutionsUI() {
  const container = document.getElementById("solutionsContainer");
  if (!container) return;
  container.innerHTML = "";

  const totalCount = state.testQuestions.length;
  let wrongCount = 0;
  let skippedCount = 0;
  let markedCount = 0;
  let priorityCount = 0;

  state.testQuestions.forEach((q, idx) => {
    const resp = state.userResponses[idx];
    const uAns = resp ? resp.selected : null;
    const isMarked = Boolean(resp && (resp.status === 3 || resp.status === 4));
    const isWrong = Boolean(uAns && !isOptionMatching(uAns, q.correctAnswer));
    const isSkipped = Boolean(!uAns);

    if (isWrong) wrongCount++;
    if (isSkipped) skippedCount++;
    if (isMarked) markedCount++;
    if (isWrong || isSkipped || isMarked) priorityCount++;
  });

  let filterToolbar = document.getElementById("solutionsFixedFilterBar");
  if (!filterToolbar) {
    filterToolbar = document.createElement("div");
    filterToolbar.id = "solutionsFixedFilterBar";
    filterToolbar.className = "solutions-filter-strip";
    container.parentNode.insertBefore(filterToolbar, container);
  }

  filterToolbar.innerHTML = `
    <button type="button" class="sol-filter-btn btn-all ${currentSolutionsFilter === "all" ? "active" : ""}" onclick="filterSolutionsView('all')">
      <span>All</span>
      <span class="filter-badge">${totalCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-priority ${currentSolutionsFilter === "priority" ? "active" : ""}" onclick="filterSolutionsView('priority')" title="Mistakes, Skipped & Marked for Review">
      <span>Priority</span>
      <span class="filter-badge">${priorityCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-wrong ${currentSolutionsFilter === "wrong" ? "active" : ""}" onclick="filterSolutionsView('wrong')" title="Incorrect Answers Only">
      <span>Mistakes</span>
      <span class="filter-badge">${wrongCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-skipped ${currentSolutionsFilter === "skipped" ? "active" : ""}" onclick="filterSolutionsView('skipped')" title="Unattempted / Skipped Questions">
      <span>Skipped</span>
      <span class="filter-badge">${skippedCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-marked ${currentSolutionsFilter === "marked" ? "active" : ""}" onclick="filterSolutionsView('marked')" title="Questions Marked for Review">
      <span>Marked</span>
      <span class="filter-badge">${markedCount}</span>
    </button>
  `;

  const mockReviewState = {
    answers: state.userResponses,
    isFinished: true
  };

  let visibleCount = 0;
  const frag = document.createDocumentFragment();
  state.testQuestions.forEach((q, idx) => {
    const resp = state.userResponses[idx];
    const uAns = resp ? resp.selected : null;
    const isWrong = Boolean(uAns && !isOptionMatching(uAns, q.correctAnswer));
    const isSkipped = Boolean(!uAns);
    const isMarked = Boolean(resp && (resp.status === 3 || resp.status === 4));

    if (currentSolutionsFilter === "wrong" && !isWrong) return;
    if (currentSolutionsFilter === "skipped" && !isSkipped) return;
    if (currentSolutionsFilter === "marked" && !isMarked) return;
    if (currentSolutionsFilter === "priority" && !(isWrong || isSkipped || isMarked)) return;

    visibleCount++;
    frag.appendChild(actions.buildQuestionCardDOM(q, idx, "review", mockReviewState));
  });

  const solSwitcherBtn = document.getElementById("btnSolutionsModeSwitcher");
  const solMeta = SOLUTIONS_FILTER_META[currentSolutionsFilter];
  if (solSwitcherBtn) {
    if (solMeta && visibleCount > 0) {
      solSwitcherBtn.style.display = "inline-flex";
      solSwitcherBtn.setAttribute("data-scope-tone", solMeta.tone);
      solSwitcherBtn.title = `Drill ${visibleCount} ${solMeta.label} in Quiz or Flashcards`;
      const iconWrap = document.getElementById("solutionsModeIconWrap");
      if (iconWrap) iconWrap.innerHTML = solMeta.icon;
      const cntEl = document.getElementById("solutionsModeScopeCount");
      if (cntEl) {
        cntEl.textContent = String(visibleCount);
        cntEl.classList.add("is-visible");
      }
      solSwitcherBtn.dataset.breakdownHtml =
        currentSolutionsFilter === "priority" ? buildWeakBreakdownHtml(wrongCount, skippedCount, markedCount) : "";
      solSwitcherBtn.dataset.visibleCount = String(visibleCount);
      solSwitcherBtn.dataset.totalCount = String(totalCount);
    } else {
      solSwitcherBtn.style.display = "none";
      solSwitcherBtn.removeAttribute("data-scope-tone");
    }
  }
  if (visibleCount > 0) container.appendChild(frag);

  if (visibleCount === 0) {
    const emptyNotice = document.createElement("div");
    emptyNotice.style.cssText =
      "text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13.5px; font-weight:700;";
    if (currentSolutionsFilter === "wrong") {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">🎯</div>
        <strong style="color:var(--success-dark); font-size:15px; display:block;">Zero Mistakes!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">You answered every attempted question correctly in this session.</p>
      `;
    } else if (currentSolutionsFilter === "skipped") {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">⚡</div>
        <strong style="color:var(--tcs-blue-accent); font-size:15px; display:block;">Zero Skipped Questions!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">You attempted every single question in this assessment.</p>
      `;
    } else if (currentSolutionsFilter === "marked") {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">🟣</div>
        <strong style="color:var(--c-review); font-size:15px; display:block;">No Marked Questions!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">You did not mark any questions for review during this exam.</p>
      `;
    } else if (currentSolutionsFilter === "priority") {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">🏆</div>
        <strong style="color:var(--success-dark); font-size:15px; display:block;">Flawless Execution!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">Zero mistakes, zero skips, and zero doubtful marked questions.</p>
      `;
    }
    container.appendChild(emptyNotice);
  }
}

// Global inline-handler bindings
window.openSolutionsView = openSolutionsView;
window.filterSolutionsView = filterSolutionsView;
window.startSolutionsSubsetDrill = startSolutionsSubsetDrill;
