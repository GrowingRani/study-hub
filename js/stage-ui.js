import { escapeHtmlText } from "./utils.js";
import {
  clockSvg,
  docSvg,
  bookmarkOutlineSvg,
  bookmarkFilledSvg,
  starIconSvg,
  checkIconSvg,
  threeDotsSvg,
  sortArrowsSvg,
  getPinOutlineSvg,
  getPinnedRedSvg,
  getSearchIconSvg
} from "./icons.js";
import { state, actions } from "./state.js";

// ==========================================================================
// SHARED STAGE UI ENGINE (CARDS, SORT SHEET, STAGE SEARCH & 3-DOTS MENU)
// ==========================================================================
let activeSortSheetScope = "dashboard";
let currentThreeDotsTestId = null;
let currentThreeDotsPlaylistContext = null;
let currentThreeDotsWrapper = null;

export const STAGE_SORT_OPTIONS = [
  {
    key: "default",
    shortLabel: "Sort",
    title: "Default Order",
    sub: "Original queue or set sequence",
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`
  },
  {
    key: "weakest",
    shortLabel: "Weakest",
    title: "Weakest Score First",
    sub: "Lowest accuracy sets on top for priority revision",
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline><polyline points="17 18 23 18 23 12"></polyline></svg>`
  },
  {
    key: "unattempted",
    shortLabel: "Unattempted",
    title: "Unattempted First",
    sub: "Fresh sets first, attempted sets below",
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`
  },
  {
    key: "name",
    shortLabel: "Name A–Z",
    title: "Name (A → Z • Numeric)",
    sub: "Natural alphabetical & set number order",
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5h10"></path><path d="M11 9h7"></path><path d="M11 13h4"></path><path d="M3 17l3 3 3-3"></path><path d="M6 18V4"></path></svg>`
  },
  {
    key: "subject",
    shortLabel: "Subject",
    title: "Subject-Wise (A → Z)",
    sub: "Group sets cleanly by subject domain",
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`
  },
  {
    key: "quickest",
    shortLabel: "Quickest",
    title: "Quickest First",
    sub: "Shortest duration & fewest questions first",
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`
  }
];

export function getSortPillLabel(sortKey) {
  const found = STAGE_SORT_OPTIONS.find((o) => o.key === sortKey);
  return found && found.key !== "default" ? found.shortLabel : "Sort";
}

export function sortStageSetEntries(entries, sortKey, getTestIdFn) {
  const list = [...(entries || [])];
  if (!sortKey || sortKey === "default") return list;

  const numCmp = (a, b) =>
    String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
  const metaMap = new Map();
  list.forEach((item) => {
    const id = getTestIdFn(item);
    const key = String(id);
    if (!metaMap.has(key)) metaMap.set(key, actions.getSetScoreMeta(id));
  });

  return list.sort((itemA, itemB) => {
    const mA = metaMap.get(String(getTestIdFn(itemA)));
    const mB = metaMap.get(String(getTestIdFn(itemB)));

    if (sortKey === "weakest") {
      if (mA.isAtt !== mB.isAtt) return mA.isAtt ? -1 : 1;
      if (mA.isAtt && mB.isAtt && Math.abs(mA.bestPct - mB.bestPct) > 0.01) {
        return mA.bestPct - mB.bestPct;
      }
      return numCmp(mA.title, mB.title);
    }

    if (sortKey === "unattempted") {
      if (mA.isAtt !== mB.isAtt) return mA.isAtt ? 1 : -1;
      return numCmp(mA.title, mB.title);
    }

    if (sortKey === "name") {
      return numCmp(mA.title, mB.title);
    }

    if (sortKey === "subject") {
      const sA = (mA.setCat?.subject || "General Studies").trim();
      const sB = (mB.setCat?.subject || "General Studies").trim();
      const subDiff = numCmp(sA, sB);
      return subDiff !== 0 ? subDiff : numCmp(mA.title, mB.title);
    }

    if (sortKey === "quickest") {
      if (mA.duration !== mB.duration) return mA.duration - mB.duration;
      if (mA.qCount !== mB.qCount) return mA.qCount - mB.qCount;
      return numCmp(mA.title, mB.title);
    }

    return 0;
  });
}

export function orderStageItems(items, isToday, filterKey, sortKey) {
  const filtered = (items || []).filter((i) => {
    if (filterKey === "all") return true;
    if (isToday) {
      return filterKey === "done_today" ? actions.isSetAttemptedToday(i.test_id) : !actions.isSetAttemptedToday(i.test_id);
    }
    return actions.getSetScoreMeta(i.test_id).status === filterKey;
  });
  const sorted = sortStageSetEntries(filtered, sortKey, (i) => i.test_id);
  const byPin = (arr) => [
    ...arr.filter((i) => actions.isSetPinned(i.test_id)),
    ...arr.filter((i) => !actions.isSetPinned(i.test_id))
  ];
  return isToday
    ? [
        ...byPin(sorted.filter((i) => !actions.isSetAttemptedToday(i.test_id))),
        ...byPin(sorted.filter((i) => actions.isSetAttemptedToday(i.test_id)))
      ]
    : byPin(sorted);
}

export function syncStageFilterControlsUI(stageEl, filterKey, sortKey) {
  if (!stageEl) return;
  stageEl.querySelectorAll(".yt-stage-filter-chips .yt-chip[data-filter]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-filter") === filterKey);
  });
  const sortBtn = stageEl.querySelector(".btn-yt-sort-pill");
  if (sortBtn) {
    sortBtn.classList.toggle("has-active-sort", sortKey !== "default");
    const labelSpan = sortBtn.querySelector("span");
    if (labelSpan) labelSpan.innerText = getSortPillLabel(sortKey);
  }
}

export function openStageSortSheet(scope = "dashboard") {
  activeSortSheetScope = scope;
  const activeKey = scope === "library" ? state.libStageSort : state.ytStageSort;
  const { overlay, sheet } = actions.openBottomSheetDrawer(
    "stageSortBottomSheetOverlay",
    "stageSortBottomSheet",
    closeStageSortSheet
  );
  const checkSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

  sheet.innerHTML = `
    <div class="bottom-sheet-drag-handle" onclick="closeStageSortSheet()"></div>
    <div class="bottom-sheet-header">
      <div class="bottom-sheet-title-group">
        <span class="bottom-sheet-badge">SEQUENCE ENGINE</span>
        <h4 class="bottom-sheet-title">Sort Question Sets</h4>
      </div>
      <button type="button" class="btn-close-sheet" onclick="closeStageSortSheet()" title="Close">✕</button>
    </div>
    <div class="sort-options-stream">
      ${STAGE_SORT_OPTIONS.map((opt) => {
        const isSelected = opt.key === activeKey;
        return `
          <button type="button" class="sort-option-row ${isSelected ? "active-sort" : ""}" onclick="applyStageSortOption('${opt.key}')">
            <div class="sort-option-left">
              <div class="sort-option-icon">${opt.icon}</div>
              <div class="sort-option-text">
                <span class="sort-option-title">${opt.title}</span>
                <span class="sort-option-sub">${opt.sub}</span>
              </div>
            </div>
            <span class="sort-option-check">${isSelected ? checkSvg : ""}</span>
          </button>
        `;
      }).join("")}
    </div>
  `;

  actions.showBottomSheetDrawer(overlay, sheet);
}

export function closeStageSortSheet() {
  actions.closeBottomSheetDrawer("stageSortBottomSheetOverlay", "stageSortBottomSheet");
}

export function applyStageSortOption(sortKey) {
  closeStageSortSheet();
  if (activeSortSheetScope === "library") {
    state.libStageSort = sortKey || "default";
    if (!actions.updateLibStageInPlace()) actions.renderTopicSets();
  } else {
    state.ytStageSort = sortKey || "default";
    if (!actions.updateDashboardStageInPlace()) actions.renderHomePlaylists();
  }
}

const STAGE_SEARCH_CONFIG = {
  dashboard: {
    getOpen: () => state.isYtStageSearchOpen,
    setOpen: (v) => {
      state.isYtStageSearchOpen = v;
    },
    getQuery: () => state.ytStageSearchQuery,
    setQuery: (v) => {
      state.ytStageSearchQuery = v;
    },
    wrapId: "ytStageSearchWrap",
    triggerId: "btnYtStageSearchOpen",
    mobInputId: "ytStageSearchInput",
    deskInputId: "ytDeskStageSearchInput",
    deskClearId: "btnYtDeskSearchClear",
    gridSelector: ".yt-playlist-stage .yt-stage-grid",
    cardSelector: ".swipe-item-wrapper",
    emptyId: "ytStageSearchEmpty",
    getEmptyAnchor: (grid) =>
      grid.querySelector("#ytTodayDoneGroup") || grid.querySelector(".btn-create-playlist-trigger") || null,
    matchCard: (wrapper, q) => {
      const tid = wrapper.getAttribute("data-test-id");
      const cat = state.catalogMap.get(String(tid));
      const title = (wrapper.querySelector(".set-tile-title")?.innerText || cat?.test_title || "").toLowerCase();
      const subj = (cat?.subject || "").toLowerCase();
      const topic = (cat?.topic || "").toLowerCase();
      return !q || title.includes(q) || subj.includes(q) || topic.includes(q);
    }
  },
  library: {
    getOpen: () => state.isLibTopicSearchOpen,
    setOpen: (v) => {
      state.isLibTopicSearchOpen = v;
    },
    getQuery: () => state.libTopicSearchQuery,
    setQuery: (v) => {
      state.libTopicSearchQuery = v;
    },
    wrapId: "ytLibTopicSearchWrap",
    triggerId: "btnYtLibTopicSearchOpen",
    mobInputId: "ytLibTopicSearchInput",
    deskInputId: "ytLibDeskSearchInput",
    deskClearId: "btnLibDeskSearchClear",
    gridSelector: "#ytLibStage .yt-stage-grid",
    cardSelector: ".set-tile",
    emptyId: "ytLibTopicSearchEmpty",
    getEmptyAnchor: () => null,
    matchCard: (tile, q) => {
      const title = (tile.querySelector(".set-tile-title")?.innerText || "").toLowerCase();
      return !q || title.includes(q);
    }
  }
};

export function toggleStageSearchByScope(scope, openState) {
  const cfg = STAGE_SEARCH_CONFIG[scope];
  if (!cfg) return;
  const nextOpen = typeof openState === "boolean" ? openState : !cfg.getOpen();
  cfg.setOpen(nextOpen);
  if (!nextOpen) cfg.setQuery("");

  const wrap = document.getElementById(cfg.wrapId);
  const triggerBtn = document.getElementById(cfg.triggerId);
  const inp = document.getElementById(cfg.mobInputId);
  if (wrap) wrap.classList.toggle("open", nextOpen);
  if (triggerBtn) triggerBtn.style.display = nextOpen ? "none" : "inline-flex";
  if (nextOpen && inp) {
    inp.value = cfg.getQuery();
    setTimeout(() => inp.focus(), 40);
  } else {
    filterStageSetsByScope(scope, "");
  }
}

export function clearDeskStageSearchByScope(scope) {
  const cfg = STAGE_SEARCH_CONFIG[scope];
  if (!cfg) return;
  const deskInp = document.getElementById(cfg.deskInputId);
  if (deskInp) {
    deskInp.value = "";
    deskInp.focus();
  }
  filterStageSetsByScope(scope, "");
}

export function filterStageSetsByScope(scope, rawQuery) {
  const cfg = STAGE_SEARCH_CONFIG[scope];
  if (!cfg) return;
  const normalized = String(rawQuery || "");
  cfg.setQuery(normalized);
  const q = normalized.trim().toLowerCase();

  const deskClear = document.getElementById(cfg.deskClearId);
  if (deskClear) deskClear.style.display = q ? "inline-flex" : "none";

  const grid = document.querySelector(cfg.gridSelector);
  if (!grid) return;

  let visible = 0;
  grid.querySelectorAll(cfg.cardSelector).forEach((el) => {
    const matched = cfg.matchCard(el, q);
    el.style.display = matched ? "" : "none";
    if (matched) visible++;
  });

  if (scope === "dashboard") {
    const doneGroup = grid.querySelector("#ytTodayDoneGroup");
    if (doneGroup) {
      const doneCards = Array.from(doneGroup.querySelectorAll(cfg.cardSelector));
      const doneVisible = doneCards.filter((el) => el.style.display !== "none").length;
      const cntEl = doneGroup.querySelector("#ytTodayDoneCount");
      if (cntEl) cntEl.innerText = String(q ? doneVisible : doneCards.length);
      if (q) {
        doneGroup.style.display = doneVisible > 0 ? "" : "none";
        if (doneVisible > 0) doneGroup.classList.remove("is-collapsed");
      } else {
        doneGroup.style.display = "";
        doneGroup.classList.toggle("is-collapsed", state.isTodayCompletedCollapsed);
      }
    }
  }

  let emptyEl = document.getElementById(cfg.emptyId);
  if (q && visible === 0) {
    if (!emptyEl) {
      emptyEl = document.createElement("div");
      emptyEl.id = cfg.emptyId;
      emptyEl.style.cssText =
        "text-align:center; padding:26px 14px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;";
      grid.insertBefore(emptyEl, cfg.getEmptyAnchor(grid));
    }
    emptyEl.innerText = `No sets found matching "${normalized.trim()}"`;
  } else if (emptyEl) {
    emptyEl.remove();
  }
}

export function buildStageTopBarHtml({
  isOpen,
  wrapId,
  inputId,
  openBtnId,
  placeholder,
  query,
  backOnclick,
  backTitle,
  oninputFn,
  closeOnclick,
  openOnclick,
  extraRightHtml = ""
}) {
  const searchSvg = getSearchIconSvg(17);
  return `
    <div class="yt-stage-topbar">
      <div class="yt-stage-topbar-left">
        <button type="button" class="btn-yt-stage-back" onclick="${backOnclick}" title="${backTitle}">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        </button>
      </div>
      <div class="yt-stage-search-wrap ${isOpen ? "open" : ""}" id="${wrapId}">
        ${searchSvg}
        <input type="text" id="${inputId}" class="yt-stage-search-input" placeholder="${placeholder}" value="${escapeHtmlText(query)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="${oninputFn}(this.value)" />
        <button type="button" class="btn-yt-search-clear" onclick="${closeOnclick}" title="Close Search">✕</button>
      </div>
      <div class="yt-stage-topbar-right">
        <button type="button" id="${openBtnId}" class="btn-yt-stage-icon" style="display:${isOpen ? "none" : "inline-flex"};" onclick="${openOnclick}" title="Search Sets">${searchSvg}</button>
        ${extraRightHtml}
      </div>
    </div>
  `;
}

export function buildStageFilterBarHtml({
  scope,
  sortKey,
  filterKey,
  filterFnName,
  counts,
  isTodayChecklist = false,
  searchQuery,
  deskInputId,
  filterSearchFnName,
  deskClearId,
  clearSearchFnName,
  searchSvg = getSearchIconSvg(17)
}) {
  const safeQuery = String(searchQuery || "");
  const statusChipsHtml = isTodayChecklist
    ? `
        <button type="button" class="yt-chip ${filterKey === "all" ? "active" : ""}" data-filter="all" onclick="${filterFnName}('all')">All (${counts.all})</button>
        <button type="button" class="yt-chip ${filterKey === "pending" ? "active" : ""}" data-filter="pending" onclick="${filterFnName}('pending')">Pending (${counts.pending})</button>
        <button type="button" class="yt-chip ${filterKey === "done_today" ? "active" : ""}" data-filter="done_today" onclick="${filterFnName}('done_today')">Done Today (${counts.doneToday})</button>
      `
    : `
        <button type="button" class="yt-chip ${filterKey === "all" ? "active" : ""}" data-filter="all" onclick="${filterFnName}('all')">All (${counts.all})</button>
        <button type="button" class="yt-chip ${filterKey === "unattempted" ? "active" : ""}" data-filter="unattempted" onclick="${filterFnName}('unattempted')">Unattempted (${counts.unattempted})</button>
        <button type="button" class="yt-chip ${filterKey === "revise" ? "active" : ""}" data-filter="revise" onclick="${filterFnName}('revise')">Revise (${counts.revise})</button>
        <button type="button" class="yt-chip ${filterKey === "mastered" ? "active" : ""}" data-filter="mastered" onclick="${filterFnName}('mastered')">Mastered (${counts.mastered})</button>
      `;

  return `
    <div class="yt-stage-filter-bar">
      <div class="yt-stage-filter-chips">
        <button type="button" class="yt-chip btn-yt-sort-pill ${sortKey !== "default" ? "has-active-sort" : ""}" onclick="openStageSortSheet('${scope}')" title="Sort Sets">${sortArrowsSvg}<span>${getSortPillLabel(sortKey)}</span></button>
        ${statusChipsHtml}
      </div>

      <div class="yt-filter-search-pill">
        ${searchSvg}
        <input type="text" id="${deskInputId}" class="yt-filter-search-input" placeholder="Search sets..." value="${escapeHtmlText(safeQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="${filterSearchFnName}(this.value)" />
        <button type="button" class="btn-yt-filter-clear" id="${deskClearId}" style="display:${safeQuery ? "inline-flex" : "none"};" onclick="${clearSearchFnName}()" title="Clear Search">✕</button>
      </div>
    </div>
  `;
}

export function buildCatalogSetCardHtml(testId, options = {}) {
  const {
    fallbackSubject = "",
    isRollover = false,
    playlistContext = null,
    isStagingQueue = false,
    isTodayChecklist = false,
    isSelectionMode = false,
    showDomainTag = false
  } = options;

  const meta = actions.getSetScoreMeta(testId);
  if (!meta.setCat) return "";

  const subj = (meta.setCat.subject || fallbackSubject || "GEN").trim();
  const topicLabel = (meta.setCat.topic || "").trim();
  const domainCrumbHtml = showDomainTag
    ? `<div class="set-domain-crumb" title="${subj}${topicLabel ? " › " + topicLabel : ""}">${subj}${topicLabel ? " › " + topicLabel : ""}</div>`
    : "";
  const subCode = subj.substring(0, 4).toUpperCase();

  if (isSelectionMode) {
    const inTarget =
      state.targetPlaylistForSelection &&
      state.userPlaylistItems.some(
        (pi) =>
          String(pi.playlist_id) === String(state.targetPlaylistForSelection.id) &&
          String(pi.test_id) === String(testId)
      );
    return `
      <div class="set-tile yt-stage-card is-staging-card" data-test-id="${testId}" data-status="${meta.status}">
        <div class="yt-media-thumb">
          <span class="yt-media-sub-code">${subCode}</span>
          <span class="yt-media-q-pill">${meta.qCount} Qs</span>
        </div>
        <div class="yt-stage-card-body">
          <div class="set-tile-header">
            <div class="set-tile-title-group">${domainCrumbHtml}<div class="set-tile-title">${meta.title}</div></div>
          </div>
          <div class="set-tile-meta"><span>${clockSvg} ${meta.duration}m</span><span>${docSvg} ${meta.qCount} Qs</span></div>

          <button type="button" class="btn-bookmark-stage ${inTarget ? "saved" : ""}" id="btnStage_${testId}" onclick="event.stopPropagation(); toggleDirectStaging(${testId}, this)">
            ${inTarget ? bookmarkFilledSvg : bookmarkOutlineSvg}
            <span class="stage-label">${inTarget ? "Saved to playlist" : "Save to playlist"}</span>
          </button>
        </div>
      </div>
    `;
  }

  const isPinned = actions.isSetPinned(testId);
  const thumbPinBadge = isPinned
    ? `<span class="yt-media-pin-badge" title="Pinned to Top">${getPinnedRedSvg(10, 1.3)}</span>`
    : "";
  const metaPinTag = isPinned
    ? `<span class="set-meta-pin-tag" title="Pinned to Top">${getPinnedRedSvg(11, 1.3)} Pinned</span>`
    : "";
  const doneToday = isTodayChecklist && actions.isSetAttemptedToday(testId);
  const rolloverTagHtml = !doneToday && isRollover ? `<span class="set-rollover-tag">⚠️ ROLLOVER</span>` : "";
  const thumbDoneBadge = doneToday
    ? `<span class="yt-media-done-badge" title="Completed Today">${checkIconSvg}</span>`
    : "";
  const inlineDoneCheck = doneToday
    ? `<span class="set-title-done-check" title="Completed Today">${checkIconSvg}</span>`
    : "";

  let scoreLine = `<span style="color:var(--text-muted);"><span class="set-untested-dur">${meta.duration}m • </span>Untested</span>`;
  if (meta.isAtt && meta.attempts.length > 0) {
    const fmtBest = Number.isInteger(meta.bestScore) ? meta.bestScore : meta.bestScore.toFixed(1);
    const attCount = meta.attempts.length;
    const attTitle = `${attCount} ${attCount === 1 ? "Attempt" : "Attempts"}`;
    scoreLine = `<span class="set-best-score" style="color:${meta.bestPct >= 100 ? "var(--success-dark)" : "var(--warning-dark)"}; font-weight:700;">★ ${fmtBest}/${meta.maxMarks} (${Math.round(meta.bestPct)}%)</span><span class="set-att-pill" title="${attTitle}">${attCount} att</span>`;
  }

  const starredPl = actions.getSystemPlaylist("Starred Sets");
  const isStarred =
    starredPl &&
    state.userPlaylistItems.some(
      (pi) => String(pi.playlist_id) === String(starredPl.id) && String(pi.test_id) === String(testId)
    );
  const pNameSafe = playlistContext ? playlistContext.name.replace(/'/g, "\\'") : "";
  const threeDotsOnclick = playlistContext
    ? `openThreeDotsMenu(event, ${testId}, '${playlistContext.id}', '${pNameSafe}')`
    : `openThreeDotsMenu(event, ${testId}, null, null)`;

  const ctaLabel =
    isTodayChecklist && (doneToday || meta.isAtt) ? "Revise →" : meta.isAtt ? "Retake →" : "Start →";
  const footerRight =
    playlistContext && isStagingQueue
      ? `<button type="button" class="btn-move-today" onclick="moveSetToToday(event, '${playlistContext.id}', ${testId})">Move to Today ➔</button>`
      : `<span class="yt-quiet-cta">${ctaLabel}</span>`;

  const cardHtml = `
    <div class="set-tile yt-stage-card ${doneToday ? "is-done-today" : ""}" data-test-id="${testId}" data-status="${meta.status}" onclick="if(!event.target.closest('button')) openMissionBriefingModal(${testId})">
      <div class="yt-media-thumb">
        ${thumbPinBadge}
        ${thumbDoneBadge}
        <span class="yt-media-sub-code">${subCode}</span>
        <span class="yt-media-q-pill">${meta.qCount} Qs</span>
      </div>
      <div class="yt-stage-card-body">
        <div class="set-tile-header">
          <div class="set-tile-title-group">
            ${rolloverTagHtml}
            ${domainCrumbHtml}
            <div class="set-tile-title">${inlineDoneCheck}${meta.title}</div>
          </div>

          <div style="display:flex; gap:4px; align-items:center; flex-shrink:0;">
            <button type="button" class="btn-star-set ${isStarred ? "starred" : ""}" data-test-id="${testId}" onclick="toggleStarSet(event, ${testId})" title="${isStarred ? "Unstar set" : "Star set"}">${starIconSvg}</button>
            <button type="button" class="btn-three-dots" onclick="${threeDotsOnclick}" title="Options">${threeDotsSvg}</button>
          </div>
        </div>
        <div class="set-tile-meta"><span>${clockSvg} ${meta.duration}m</span><span>${docSvg} ${meta.qCount} Qs</span>${metaPinTag}</div>
        <div class="yt-quiet-footer">
          <div class="set-score-info" style="margin:0;">${scoreLine}</div>
          ${footerRight}
        </div>
      </div>
    </div>
  `;

  if (playlistContext) {
    return `
      <div class="swipe-item-wrapper" data-test-id="${testId}" data-playlist-id="${playlistContext.id}">
        <div class="swipe-action-backdrop" onclick="executeSwipeRemove('${playlistContext.id}', ${testId}, '${pNameSafe}', this)">
          <span class="swipe-action-label">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>
            <span>Remove</span>
          </span>
        </div>
        ${cardHtml}
      </div>
    `;
  }

  return cardHtml;
}

export function openThreeDotsMenu(event, testId, playlistId = null, playlistName = null) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  currentThreeDotsTestId = testId;
  currentThreeDotsPlaylistContext = playlistId && playlistName ? { playlistId, playlistName } : null;
  currentThreeDotsWrapper = event?.target?.closest(".swipe-item-wrapper") || null;
  actions.closePlaylistActionMenu();
  const menu = document.getElementById("threeDotsMenu");
  const overlay = document.getElementById("threeDotsMenuOverlay");
  if (!menu || !overlay) return;

  const labelPinSet = document.getElementById("labelPopupPinSet");
  const iconPinSet = document.getElementById("iconPopupPinSet");
  const pinnedNow = actions.isSetPinned(testId);
  if (labelPinSet) labelPinSet.innerText = pinnedNow ? "Unpin Set" : "Pin to Top";
  if (iconPinSet) {
    iconPinSet.innerHTML = getPinOutlineSvg(15, pinnedNow);
  }
  const btnRemove = document.getElementById("btnPopupRemoveFromPlaylist");
  const labelRemove = document.getElementById("labelPopupRemoveFromPlaylist");
  if (btnRemove && labelRemove) {
    if (currentThreeDotsPlaylistContext) {
      const friendlyNames = {
        Today: "Today's Payload",
        Tomorrow: "Tomorrow's Queue",
        "This Week": "This Week Backlog",
        "Starred Sets": "Starred Sets"
      };
      labelRemove.innerText = `Remove from ${friendlyNames[playlistName] || playlistName}`;
      btnRemove.style.display = "flex";
    } else {
      btnRemove.style.display = "none";
    }
  }

  actions.openAnchoredPopupMenu(event.currentTarget, menu, overlay, 190, currentThreeDotsPlaylistContext ? 112 : 76);
}

export function closeThreeDotsMenu() {
  actions.closeAnchoredPopupMenu("threeDotsMenu", "threeDotsMenuOverlay");
  currentThreeDotsPlaylistContext = null;
  currentThreeDotsWrapper = null;
}

export function triggerPinSetFromMenu() {
  const tId = currentThreeDotsTestId;
  closeThreeDotsMenu();
  if (tId !== null && tId !== undefined) actions.togglePinSet(tId);
}

export function triggerBottomSheetFromMenu() {
  const tId = currentThreeDotsTestId;
  closeThreeDotsMenu();
  if (tId) actions.openPlaylistBottomSheet(tId);
}

export function triggerRemoveFromPlaylistFromMenu(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (!currentThreeDotsTestId || !currentThreeDotsPlaylistContext) return;
  const { playlistId, playlistName } = currentThreeDotsPlaylistContext;
  const testId = currentThreeDotsTestId;
  const wrapper = currentThreeDotsWrapper;
  closeThreeDotsMenu();
  actions.executeSwipeRemove(playlistId, testId, playlistName, wrapper);
}

// Global inline-handler bindings
window.openStageSortSheet = openStageSortSheet;
window.closeStageSortSheet = closeStageSortSheet;
window.applyStageSortOption = applyStageSortOption;
window.openThreeDotsMenu = openThreeDotsMenu;
window.closeThreeDotsMenu = closeThreeDotsMenu;
window.triggerPinSetFromMenu = triggerPinSetFromMenu;
window.triggerBottomSheetFromMenu = triggerBottomSheetFromMenu;
window.triggerRemoveFromPlaylistFromMenu = triggerRemoveFromPlaylistFromMenu;
