import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { getNormalizedCorrectAnswerId, parseQuestionOptions, shuffleArray, escapeHtmlText } from "./utils.js";
import {
  clockSvg,
  docSvg,
  bookmarkOutlineSvg,
  bookmarkFilledSvg,
  threeDotsSvg,
  noteIconSvg,
  getPinOutlineSvg,
  getPinnedRedSvg,
  getSearchIconSvg
} from "./icons.js";
import { state, actions } from "./state.js";
import {
  getTotalNotesCount,
  resetSubjectNotesFilters,
  getActiveNotesSearchQuery,
  clearActiveNotesSearch,
  getSubjectNotesTelemetry,
  buildSubjectNotesStageHtml,
  filterSubjectNotesSearch
} from "./notes.js";
import { mountExamSession } from "./exam.js";
import { setPracticeMode } from "./practice.js";
import { openMissionBriefingModal } from "./briefing.js";
import {
  orderStageItems,
  syncStageFilterControlsUI,
  toggleStageSearchByScope,
  clearDeskStageSearchByScope,
  filterStageSetsByScope,
  buildStageTopBarHtml,
  buildStageFilterBarHtml,
  buildCatalogSetCardHtml
} from "./stage-ui.js";

// ==========================================================================
// LIBRARY ENGINE (SUBJECT HUB, SETS EXPLORER, VAULTS & STAGING MODE)
// ==========================================================================
let activeSubjectMenuTarget = null;
let animateNextMobileLibEntry = false;
let libStageFilter = "all";
let hubSubjectFilter = "all";
let hubSubjectSearchQuery = "";
let _hubSearchDebounce = null;
let _hubSearchBlurTimer = null;
let _customMockModulePromise = null;

export function getHubSubjectSearchQuery() {
  return hubSubjectSearchQuery;
}

export function isLibraryExplorerVisible() {
  return Boolean(
    state.activeSubject &&
      document.getElementById("viewLibrary")?.style.display === "flex" &&
      document.getElementById("setsExplorerStage")?.style.display === "block"
  );
}

export function refreshLibraryExplorerIfVisible() {
  if (isLibraryExplorerVisible()) {
    state.libraryExplorerDirty = false;
    renderTopicSets();
  } else if (state.activeSubject) {
    state.libraryExplorerDirty = true;
  }
}

// ==========================================================================
// 1. PLAYLIST STAGING SELECTION MODE & FLOATING DOCK
// ==========================================================================
function renderStagingDomainScroller() {
  const scroller = document.getElementById("stagingDomainScroller");
  if (!scroller) return;

  const sortedSubjects = actions.getSortedCatalogSubjects();
  let html = "";
  sortedSubjects.forEach((sub) => {
    const isActive = sub.toLowerCase() === (state.activeSubject || "").toLowerCase();
    const count = state.catalogBySubjectMap.get(sub.toLowerCase())?.length || 0;
    html += `
      <button type="button" class="staging-domain-chip ${isActive ? "active" : ""}" onclick="switchStagingSubject('${sub.replace(/'/g, "\\'")}')">
        <span>${sub}</span>
        <span class="chip-count">${count}</span>
      </button>
    `;
  });

  scroller.innerHTML = html;
  scroller.style.display = state.librarySelectionMode ? "flex" : "none";
}

export function switchStagingSubject(subName) {
  state.activeSubject = (subName || "General Studies").trim();
  const tEl = document.getElementById("explorerSubjectTitle");
  if (tEl) tEl.innerText = state.activeSubject;
  const sEl = document.getElementById("explorerSubjectStats");

  const stats = getSubjectMasteryStats(state.activeSubject);
  if (sEl) sEl.innerText = `${stats.totalSets} Sets • ${stats.masteredCount} Mastered`;

  renderStagingDomainScroller();
  renderTopicSets();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateStagingDockUI() {
  const dock = document.getElementById("libraryFloatingDock");
  const scroller = document.getElementById("stagingDomainScroller");
  if (!dock) return;
  if (!state.librarySelectionMode || !state.targetPlaylistForSelection) {
    dock.style.display = "none";
    if (scroller) scroller.style.display = "none";
    return;
  }

  dock.style.display = "block";
  const setsExp = document.getElementById("setsExplorerStage");
  if (setsExp && setsExp.style.display === "block") {
    renderStagingDomainScroller();
  } else if (scroller) {
    scroller.style.display = "none";
  }

  const nameEl = document.getElementById("dockTargetPlaylistName");
  if (nameEl) nameEl.innerText = state.targetPlaylistForSelection.name;

  const stagedItems = state.userPlaylistItems.filter(
    (pi) => String(pi.playlist_id) === String(state.targetPlaylistForSelection.id)
  );
  let totalQs = 0;
  stagedItems.forEach((item) => {
    const c = state.catalogMap.get(String(item.test_id));
    totalQs += c ? c.total_questions || 10 : 10;
  });

  const counterEl = document.getElementById("dockStagedCounter");
  if (counterEl) {
    counterEl.innerText = `${stagedItems.length} Sets Selected (${totalQs} Qs)`;
  }
}

export function enableLibrarySelectionMode(pId, pName) {
  state.librarySelectionMode = true;
  state.targetPlaylistForSelection = { id: pId, name: pName };
  hubSubjectSearchQuery = "";
  hubSubjectFilter = "all";

  document.body.classList.add("staging-active");

  actions.switchView("viewLibrary");
  actions.updateBottomNav(document.getElementById("navLibraryBtn"));

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");
  toggleMastheadSearch(false);
  if (exp) exp.style.display = "none";
  if (hub) hub.style.display = "block";

  const scroller = document.getElementById("stagingDomainScroller");
  if (scroller) scroller.style.display = "none";

  renderSubjectHubGrid();
  updateStagingDockUI();

  window.scrollTo({ top: 0, behavior: "instant" });
}

export function teardownLibrarySelectionMode() {
  state.librarySelectionMode = false;
  state.targetPlaylistForSelection = null;
  hubSubjectSearchQuery = "";
  document.body.classList.remove("staging-active");
  const dock = document.getElementById("libraryFloatingDock");
  if (dock) dock.style.display = "none";
  const scroller = document.getElementById("stagingDomainScroller");
  if (scroller) scroller.style.display = "none";
  const toast = document.getElementById("selectionToast");
  if (toast) {
    toast.classList.remove("show");
    toast.style.display = "none";
  }
  renderSubjectHubGrid();
}

export async function cancelLibrarySelectionMode() {
  const targetName = state.targetPlaylistForSelection?.name || "Playlist";
  const targetId = state.targetPlaylistForSelection?.id;
  const stagedCount = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(targetId)).length;

  teardownLibrarySelectionMode();
  actions.switchView("viewDashboard");
  actions.updateBottomNav(document.getElementById("navHomeBtn"));

  if (stagedCount > 0) {
    actions.showSelectionToast(`✓ ${targetName} updated (${stagedCount} Sets ready)`);
  } else {
    actions.showSelectionToast(`✓ ${targetName} queue updated`);
  }

  await actions.fetchPlaylistsAndCheckRollover();
  if (state.activeSubject) state.libraryExplorerDirty = true;
  if (!actions.autoExpandPlaylistCard(targetName)) await actions.renderHomePlaylists();
}

export async function toggleDirectStaging(testId, btnEl = null) {
  if (!state.librarySelectionMode || !state.targetPlaylistForSelection || !state.currentCandidate) return;
  const pId = state.targetPlaylistForSelection.id;
  const pName = state.targetPlaylistForSelection.name;
  const roll = state.currentCandidate.roll_number;

  const inTarget = state.userPlaylistItems.some(
    (pi) => String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId)
  );
  const btn = btnEl || document.getElementById(`btnStage_${testId}`);
  if (inTarget) {
    state.userPlaylistItems = state.userPlaylistItems.filter(
      (pi) => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId))
    );
    if (btn) {
      btn.classList.remove("saved");
      btn.innerHTML = `${bookmarkOutlineSvg} <span class="stage-label">Save to playlist</span>`;
    }
    appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
    actions.showSelectionToast(`Removed from "${pName}"`);
    try {
      const { error } = await supabaseClient
        .from("playlist_items")
        .delete()
        .eq("playlist_id", pId)
        .eq("test_id", testId)
        .eq("student_roll", roll);
      if (error) throw error;
    } catch (err) {
      console.error("Remove from playlist error:", err);
      state.userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
      appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
      if (btn) {
        btn.classList.add("saved");
        btn.innerHTML = `${bookmarkFilledSvg} <span class="stage-label">Saved to playlist</span>`;
      }
      updateStagingDockUI();
      actions.showSelectionToast("Network sync failed. Reverted.");
    }
  } else {
    state.userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
    appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
    if (btn) {
      btn.classList.add("saved");
      btn.innerHTML = `${bookmarkFilledSvg} <span class="stage-label">Saved to playlist</span>`;
    }
    actions.showSelectionToast(`Added to "${pName}"`);
    try {
      const { error } = await supabaseClient
        .from("playlist_items")
        .insert({ playlist_id: pId, test_id: testId, student_roll: roll });
      if (error) throw error;
    } catch (err) {
      console.error("Add to playlist error:", err);
      state.userPlaylistItems = state.userPlaylistItems.filter(
        (pi) => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId))
      );
      appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
      if (btn) {
        btn.classList.remove("saved");
        btn.innerHTML = `${bookmarkOutlineSvg} <span class="stage-label">Save to playlist</span>`;
      }
      updateStagingDockUI();
      actions.showSelectionToast("Network sync failed. Reverted.");
    }
  }

  updateStagingDockUI();
}

// ==========================================================================
// 2. SUBJECT HUB, GLOBAL SEARCH & CUSTOM MOCK BRIDGE
// ==========================================================================
export function renderMatrixCompilingState(isCompact = true) {
  const skeletonsHtml = Array.from({ length: 6 }, () =>
    isCompact
      ? `<div class="matrix-skel-row">
         <div class="matrix-skel-mono skeleton-shimmer"></div>
         <div class="matrix-skel-lines">
           <div class="matrix-skel-bar w-65 skeleton-shimmer"></div>
           <div class="matrix-skel-bar w-40 h-xs skeleton-shimmer"></div>
         </div>
         <div class="matrix-skel-pill skeleton-shimmer"></div>
       </div>`
      : `<div class="matrix-skel-tile">
         <div class="matrix-skel-bar w-75 skeleton-shimmer"></div>
         <div class="matrix-skel-bar w-100 h-xs skeleton-shimmer"></div>
         <div class="matrix-skel-footer">
           <div class="matrix-skel-bar w-45 h-xs skeleton-shimmer"></div>
           <div class="matrix-skel-bar w-25 h-xs skeleton-shimmer"></div>
         </div>
       </div>`
  ).join("");

  return `
    <div class="matrix-compile-banner">
      <div class="matrix-mini-orb">
        <div class="quantum-ring ring-1"></div>
        <div class="quantum-ring ring-2"></div>
        <div class="quantum-core"></div>
      </div>
      <div class="matrix-compile-copy">
        <div class="matrix-compile-title">COMPILING SUBJECT MATRIX</div>
        <div class="matrix-compile-sub">Syncing domains, sets & mastery telemetry...</div>
      </div>
      <div class="matrix-compile-track">
        <div class="loader-progress-shimmer"></div>
      </div>
    </div>
    ${skeletonsHtml}
  `;
}

function getSubjectMasteryStats(subName) {
  const clean = (subName || "General Studies").trim().toLowerCase();
  const subSets = state.catalogBySubjectMap.get(clean) || [];
  let masteredCount = 0;
  let totalAtt = 0;
  let sumPct = 0;
  let attemptedSets = 0;

  subSets.forEach((setItem) => {
    const meta = actions.getSetScoreMeta(setItem.test_id);
    if (meta.isAtt) {
      totalAtt += meta.attempts.length;
      attemptedSets++;
      sumPct += meta.bestPct;
      if (meta.status === "mastered") masteredCount++;
    }
  });

  const totalSets = subSets.length;
  const remaining = totalSets - masteredCount;
  const attemptedPct = totalSets > 0 ? Math.round((attemptedSets / totalSets) * 100) : 0;
  const progPct = totalSets > 0 ? Math.round((masteredCount / totalSets) * 100) : 0;
  const avgAcc = attemptedSets > 0 ? Math.round(sumPct / attemptedSets) : 0;

  return { subSets, totalSets, attemptedSets, attemptedPct, masteredCount, remaining, progPct, avgAcc, totalAtt };
}

export function openSubjectActionMenu(event, subName) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  actions.closeAllOverlaysAndPopups();
  activeSubjectMenuTarget = { type: "subject", subName };

  const menu = document.getElementById("subjectActionMenu");
  const overlay = document.getElementById("subjectActionMenuOverlay");
  const labelPin = document.getElementById("labelSubjectPin");
  const iconPin = document.getElementById("iconSubjectPin");
  if (!menu) return;

  const isPinned = actions.isSubjectPinned(subName);
  if (labelPin) labelPin.innerText = isPinned ? "Unpin Subject" : "Pin to Top";
  if (iconPin) iconPin.innerHTML = getPinOutlineSvg(15, isPinned);

  actions.openAnchoredPopupMenu(event.currentTarget, menu, overlay, 145, 36, 4, 12);
}

export function openSubtopicActionMenu(event, subName, topicName) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  actions.closeAllOverlaysAndPopups();
  activeSubjectMenuTarget = { type: "subtopic", subName, topicName };

  const menu = document.getElementById("subjectActionMenu");
  const overlay = document.getElementById("subjectActionMenuOverlay");
  const labelPin = document.getElementById("labelSubjectPin");
  const iconPin = document.getElementById("iconSubjectPin");
  if (!menu) return;

  const isPinned = actions.isSubtopicPinned(subName, topicName);
  if (labelPin) labelPin.innerText = isPinned ? "Unpin Subtopic" : "Pin to Top";
  if (iconPin) iconPin.innerHTML = getPinOutlineSvg(15, isPinned);

  actions.openAnchoredPopupMenu(event.currentTarget, menu, overlay, 150, 36, 4, 12);
}

export function closeSubjectActionMenu() {
  actions.closeAnchoredPopupMenu("subjectActionMenu", "subjectActionMenuOverlay");
  activeSubjectMenuTarget = null;
}

export function togglePinSubjectFromMenu() {
  const target = activeSubjectMenuTarget;
  closeSubjectActionMenu();
  if (!target) return;

  if (target.type === "subtopic") {
    actions.togglePinSubtopic(target.subName, target.topicName);
    return;
  }

  const subName = typeof target === "string" ? target : target.subName;
  const idx = state.pinnedState.subjects.indexOf(subName);
  if (idx > -1) {
    state.pinnedState.subjects.splice(idx, 1);
    actions.showSelectionToast(`Unpinned "${subName}"`);
  } else {
    state.pinnedState.subjects.unshift(subName);
    actions.showSelectionToast(`📌 Pinned "${subName}" to top`);
  }

  actions.saveCandidatePinnedState();
  renderSubjectHubGrid();
}

export function getSubjectHubViewMode() {
  const saved = appStorage.get("subject_hub_view_mode");
  if (saved === "compact" || saved === "grid") return saved;
  return window.innerWidth <= 768 ? "compact" : "grid";
}

export function setSubjectHubViewMode(mode) {
  const next = mode === "compact" ? "compact" : "grid";
  appStorage.set("subject_hub_view_mode", next);
  renderSubjectHubGrid(true);
}

export function toggleSubjectHubViewMode() {
  setSubjectHubViewMode(getSubjectHubViewMode() === "compact" ? "grid" : "compact");
}

export function setHubSubjectFilter(filterKey) {
  hubSubjectFilter = filterKey || "all";
  renderSubjectHubGrid(true);
}

export function filterHubSubjects(rawQuery, immediate = false) {
  hubSubjectSearchQuery = String(rawQuery || "");
  const clearBtn = document.getElementById("btnHubSearchClear");
  const isFocused = document.getElementById("subjectHubControlBar")?.classList.contains("is-search-focused");
  if (clearBtn) clearBtn.style.display = hubSubjectSearchQuery.trim() || isFocused ? "inline-flex" : "none";

  if (_hubSearchDebounce) clearTimeout(_hubSearchDebounce);
  if (immediate || !hubSubjectSearchQuery.trim()) {
    renderSubjectHubGrid(true);
  } else {
    _hubSearchDebounce = setTimeout(() => renderSubjectHubGrid(true), 120);
  }
}

export function clearHubSubjectSearch() {
  if (_hubSearchBlurTimer) {
    clearTimeout(_hubSearchBlurTimer);
    _hubSearchBlurTimer = null;
  }
  const inp = document.getElementById("hubSubjectSearchInput");
  if (inp) {
    inp.value = "";
    inp.blur();
  }
  const bar = document.getElementById("subjectHubControlBar");
  if (bar) bar.classList.remove("is-search-focused");
  const clearBtn = document.getElementById("btnHubSearchClear");
  if (clearBtn) clearBtn.style.display = "none";
  filterHubSubjects("");
}

export function setHubSearchFocusState(isFocused) {
  const bar = document.getElementById("subjectHubControlBar");
  const clearBtn = document.getElementById("btnHubSearchClear");
  if (!bar) return;

  if (_hubSearchBlurTimer) {
    clearTimeout(_hubSearchBlurTimer);
    _hubSearchBlurTimer = null;
  }

  if (isFocused) {
    bar.classList.add("is-search-focused");
    if (clearBtn) clearBtn.style.display = "inline-flex";
  } else {
    _hubSearchBlurTimer = setTimeout(() => {
      _hubSearchBlurTimer = null;
      bar.classList.remove("is-search-focused");
      const hasQuery = Boolean(document.getElementById("hubSubjectSearchInput")?.value?.trim());
      if (clearBtn) clearBtn.style.display = hasQuery ? "inline-flex" : "none";
    }, 120);
  }
}

function loadCustomMockModule() {
  if (!_customMockModulePromise) {
    _customMockModulePromise = import("./custom-mock.js");
  }
  return _customMockModulePromise;
}

export async function openCustomMockModal() {
  const mod = await loadCustomMockModule();
  mod.openCustomMockModal();
}

export function closeCustomMockModal() {
  const modal = document.getElementById("customMockModal");
  if (modal) {
    modal.style.setProperty("display", "none", "important");
    modal.style.pointerEvents = "none";
  }
}

export function renderSubjectHubGrid(preserveSearchFocus = false) {
  state.libraryHubDirty = false;
  const container = document.getElementById("subjectHubContainer");
  if (!container) return;
  if (!state.catalogData.length) return;

  const pinnedSet = new Set(state.pinnedState.subjects);
  const viewMode = getSubjectHubViewMode();

  const allSorted = actions.getSortedCatalogSubjects();
  const subjects = [...allSorted.filter((s) => pinnedSet.has(s)), ...allSorted.filter((s) => !pinnedSet.has(s))];

  let inProgCnt = 0,
    untestedCnt = 0,
    masteredCnt = 0;
  const enriched = subjects.map((subName) => {
    const stats = getSubjectMasteryStats(subName);
    const isPinned = pinnedSet.has(subName);
    let statusKey = "untested";
    let sClass = "pill-untested",
      sText = "Untested";
    if (stats.masteredCount === stats.totalSets && stats.totalSets > 0) {
      statusKey = "mastered";
      sClass = "pill-mastered";
      sText = "Mastered";
      masteredCnt++;
    } else if (stats.totalAtt > 0) {
      statusKey = "progress";
      sClass = "pill-progress";
      sText = `${stats.attemptedSets}/${stats.totalSets} Done`;
      inProgCnt++;
    } else {
      untestedCnt++;
    }
    return { subName, stats, isPinned, statusKey, sClass, sText };
  });

  let controlBar = document.getElementById("subjectHubControlBar");
  if (!controlBar && container.parentNode) {
    controlBar = document.createElement("div");
    controlBar.id = "subjectHubControlBar";
    controlBar.className = "hub-control-bar";
    container.parentNode.insertBefore(controlBar, container);
  }

  if (controlBar) {
    const listIconSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`;
    const gridIconSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect></svg>`;
    const searchIconSvg = getSearchIconSvg(null);
    const hubChipsHtml = [
      { key: "all", label: `All (${subjects.length})` },
      { key: "progress", label: `In Progress (${inProgCnt})` },
      { key: "untested", label: `Untested (${untestedCnt})` },
      { key: "mastered", label: `Mastered (${masteredCnt})` }
    ]
      .map(
        (c) =>
          `<button type="button" class="yt-chip ${hubSubjectFilter === c.key ? "active" : ""}" onclick="setHubSubjectFilter('${c.key}')">${c.label}</button>`
      )
      .join("");

    if (!preserveSearchFocus || !document.getElementById("hubSubjectSearchInput")) {
      controlBar.innerHTML = `
        <div class="hub-control-top">
          <div class="hub-search-pill">
            ${searchIconSvg}
            <input type="text" id="hubSubjectSearchInput" class="hub-search-input" placeholder="Search subjects, topics, or sets..." value="${escapeHtmlText(hubSubjectSearchQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" onfocus="setHubSearchFocusState(true)" onblur="setHubSearchFocusState(false)" onkeydown="if(event.key==='Enter'||event.key==='Escape'){this.blur();}" oninput="filterHubSubjects(this.value)" />
            <button type="button" class="btn-hub-search-clear" id="btnHubSearchClear" style="display:${hubSubjectSearchQuery.trim() ? "inline-flex" : "none"};" onmousedown="event.preventDefault()" onclick="clearHubSubjectSearch()" title="Clear">✕</button>
          </div>
          <button type="button" id="btnHubViewToggleMob" class="btn-hub-view-single" onclick="toggleSubjectHubViewMode()" title="${viewMode === "compact" ? "Switch to Grid View" : "Switch to List View"}" aria-label="Toggle Subject View">${viewMode === "compact" ? gridIconSvg : listIconSvg}</button>
          <div class="hub-tools-group" id="hubToolsGroup">
            <button type="button" class="btn-my-notes-trigger" onclick="openMyNotesModal()" title="Open All Subject Notes & Rules">${noteIconSvg}<span>Notes</span><span id="hubMyNotesCount" class="notes-hub-count-badge" style="display:${getTotalNotesCount() > 0 ? "inline-flex" : "none"};">${getTotalNotesCount()}</span></button>
            <button type="button" class="btn-custom-mock-trigger" onclick="openCustomMockModal()" title="Build Multi-Subject Mock Paper"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg><span>Custom Mock</span></button>
          </div>
          <div class="hub-view-switcher" role="group" aria-label="Subject View Mode">
            <button type="button" id="btnHubViewCompact" class="btn-hub-view ${viewMode === "compact" ? "active" : ""}" onclick="setSubjectHubViewMode('compact')" title="Compact List View">${listIconSvg}</button>
            <button type="button" id="btnHubViewGrid" class="btn-hub-view ${viewMode === "grid" ? "active" : ""}" onclick="setSubjectHubViewMode('grid')" title="Detailed Grid View">${gridIconSvg}</button>
          </div>
        </div>
        <div class="hub-filter-chips" id="hubFilterChipsRow">${hubChipsHtml}</div>
      `;
    } else {
      document.getElementById("btnHubViewCompact")?.classList.toggle("active", viewMode === "compact");
      document.getElementById("btnHubViewGrid")?.classList.toggle("active", viewMode === "grid");
      const mobToggle = document.getElementById("btnHubViewToggleMob");
      if (mobToggle) {
        mobToggle.innerHTML = viewMode === "compact" ? gridIconSvg : listIconSvg;
        mobToggle.title = viewMode === "compact" ? "Switch to Grid View" : "Switch to List View";
      }
      const chipsRow = document.getElementById("hubFilterChipsRow");
      if (chipsRow) chipsRow.innerHTML = hubChipsHtml;
    }
  }

  const buildSubjectHubCardEl = ({ subName, stats, isPinned, statusKey, sClass, sText }) => {
    const pinIndicatorHtml = isPinned
      ? `<span class="subject-pin-indicator" title="Pinned to top">${getPinnedRedSvg(13, 1.2)}</span>`
      : "";

    const el = document.createElement("div");

    if (viewMode === "compact") {
      const monoCode = subName.replace(/[^a-zA-Z0-9]/g, "").substring(0, 2).toUpperCase() || "GS";
      const monoStatusCls = statusKey === "mastered" ? "st-mastered" : statusKey === "progress" ? "st-progress" : "";
      el.className = `subject-compact-row ${isPinned ? "is-pinned-subject" : ""}`;
      el.innerHTML = `
        <span class="compact-sub-monogram ${monoStatusCls}">${monoCode}</span>
        <div class="compact-sub-left">
          <div class="compact-sub-title-row">
            ${pinIndicatorHtml}
            <span class="compact-sub-name" title="${subName}">${subName}</span>
          </div>
          <div class="compact-sub-track">
            <div class="compact-sub-attempted" style="width: ${stats.attemptedPct}%;"></div>
            <div class="compact-sub-fill" style="width: ${stats.progPct}%;"></div>
          </div>
        </div>
        <div class="compact-sub-right">
          <span class="compact-sets-pill ${sClass}" title="Attempted Sets">${stats.attemptedSets}/${stats.totalSets}</span>
          <span class="compact-mast-tag ${stats.masteredCount === 0 ? "is-zero" : ""}" title="Mastered Sets">🏆${stats.masteredCount}</span>
          <span class="compact-acc-tag" title="Avg Accuracy">${stats.avgAcc > 0 ? stats.avgAcc + "%" : "--"}</span>
          <button type="button" class="btn-three-dots btn-subject-dots" onclick="openSubjectActionMenu(event, '${subName.replace(/'/g, "\\'")}')" title="Subject Options">${threeDotsSvg}</button>
        </div>
      `;
    } else {
      el.className = `subject-mastery-tile ${isPinned ? "is-pinned-subject" : ""}`;
      el.innerHTML = `
        <div class="tile-top-row">
          <div class="tile-title-group">
            ${pinIndicatorHtml}
            <span class="tile-subject-title" title="${subName}">${subName}</span>
          </div>
          <div class="tile-top-actions">
            <span class="tile-status-pill ${sClass}">${sText}</span>
            <button type="button" class="btn-three-dots btn-subject-dots" onclick="openSubjectActionMenu(event, '${subName.replace(/'/g, "\\'")}')" title="Subject Options">${threeDotsSvg}</button>
          </div>
        </div>
        <div class="tile-progress-container">
          <div class="tile-progress-labels">
            <span>Attempted ${stats.attemptedPct}%</span>
            <span style="color:var(--success-dark);">Mastered ${stats.progPct}%</span>
          </div>
          <div class="tile-progress-track">
            <div class="tile-progress-attempted" style="width: ${stats.attemptedPct}%;"></div>
            <div class="tile-progress-fill" style="width: ${stats.progPct}%;"></div>
          </div>
        </div>
        <div class="tile-metrics-grid">
          <div class="tile-metric-item"><span class="tile-metric-label">Attempted</span><span class="tile-metric-value" style="color:var(--tcs-blue-accent);">${stats.attemptedSets} <small style="font-size:10px; color:var(--text-muted);">/${stats.totalSets}</small></span></div>
          <div class="tile-metric-item"><span class="tile-metric-label">Mastered</span><span class="tile-metric-value" style="color:var(--success-dark);">${stats.masteredCount} Sets</span></div>
          <div class="tile-metric-item"><span class="tile-metric-label">Accuracy</span><span class="tile-metric-value">${stats.avgAcc > 0 ? stats.avgAcc + "%" : "--"}</span></div>
        </div>
        <div class="mobile-bento-stats-row">
          <div class="bento-stat-group">
            <span>✓ ${stats.attemptedSets}/${stats.totalSets}</span>
            <span class="bento-mast-chip ${stats.masteredCount === 0 ? "is-zero" : ""}">🏆${stats.masteredCount}</span>
          </div>
          <span class="bento-acc-val">${stats.avgAcc > 0 ? stats.avgAcc + "%" : "--"}</span>
        </div>
        <div class="tile-action-footer"><span style="color:var(--text-muted); font-size:11px; font-weight:600;">${stats.totalAtt} Attempts Logged</span><span>Explore Sets ➔</span></div>
      `;
    }

    el.onclick = (e) => {
      if (e.target.closest(".btn-subject-dots")) return;
      el.classList.add("tile-touch-active");
      setTimeout(() => {
        el.classList.remove("tile-touch-active");
        drillDownToSubject(subName);
      }, 35);
    };

    return el;
  };

  const q = hubSubjectSearchQuery.trim().toLowerCase();
  if (controlBar) controlBar.classList.toggle("is-searching", Boolean(q));
  const chipsRow = document.getElementById("hubFilterChipsRow");
  if (chipsRow) chipsRow.style.display = q ? "none" : "flex";

  container.innerHTML = "";

  if (q) {
    container.classList.remove("is-compact-view");
    container.classList.add("is-global-search");

    const isMultiWord = q.includes(" ");
    const matchedSubjects = enriched.filter((item) => item.subName.toLowerCase().includes(q));

    const topicMap = new Map();
    state.catalogData.forEach((r) => {
      const subName = (r.subject || "General Studies").trim();
      const topicName = (r.topic || "Core Practice").trim();
      const key = actions.makeSubtopicPinKey(subName, topicName);
      if (!topicMap.has(key)) {
        topicMap.set(key, { subName, topicName, sets: [] });
      }
      topicMap.get(key).sets.push(r);
    });

    const matchedTopics = Array.from(topicMap.values())
      .filter((t) =>
        isMultiWord ? `${t.subName} ${t.topicName}`.toLowerCase().includes(q) : t.topicName.toLowerCase().includes(q)
      )
      .sort((a, b) => a.topicName.localeCompare(b.topicName, undefined, { numeric: true, sensitivity: "base" }));

    const allMatchedSets = state.catalogData
      .filter((r) =>
        isMultiWord
          ? `${r.subject} ${r.topic} ${r.test_title}`.toLowerCase().includes(q)
          : (r.test_title || "").toLowerCase().includes(q)
      )
      .sort((a, b) =>
        String(a.test_title || "").localeCompare(String(b.test_title || ""), undefined, {
          numeric: true,
          sensitivity: "base"
        })
      );

    if (!matchedSubjects.length && !matchedTopics.length && !allMatchedSets.length) {
      const safeQ = escapeHtmlText(hubSubjectSearchQuery.trim());
      container.innerHTML = `<div style="text-align:center; padding:36px 16px; color:var(--text-muted); font-size:13px; font-weight:600;">No subjects, sub-topics, or sets found matching "${safeQ}"</div>`;
      return;
    }

    if (matchedSubjects.length > 0) {
      const sec = document.createElement("section");
      sec.className = "hub-global-section";
      sec.innerHTML = `<div class="hub-global-section-head"><span>Matching Subjects (${matchedSubjects.length})</span></div>`;
      const listWrap = document.createElement("div");
      listWrap.className = viewMode === "compact" ? "hub-global-compact-list" : "hub-global-subjects-grid";
      matchedSubjects.forEach((item) => listWrap.appendChild(buildSubjectHubCardEl(item)));
      sec.appendChild(listWrap);
      container.appendChild(sec);
    }

    if (matchedTopics.length > 0) {
      const visibleTopics = matchedTopics.slice(0, 12);
      const topicsHtml = visibleTopics
        .map((t) => {
          let masteredTopicCnt = 0;
          t.sets.forEach((s) => {
            if (actions.getSetScoreMeta(s.test_id).status === "mastered") masteredTopicCnt++;
          });
          const pct = t.sets.length > 0 ? Math.round((masteredTopicCnt / t.sets.length) * 100) : 0;
          const isDone = t.sets.length > 0 && pct >= 100;
          const subEsc = t.subName.replace(/'/g, "\\'");
          const topEsc = t.topicName.replace(/'/g, "\\'");
          return `
          <div class="yt-folder-row ${isDone ? "theme-topic-done" : "theme-topic"}" onclick="jumpToPinnedSubtopic('${subEsc}', '${topEsc}')">
            <div class="yt-thumb-stack">
              <div class="yt-stack-tab-1"></div>
              <div class="yt-stack-tab-2"></div>
              <div class="yt-thumb-cover">
                <span>${isDone ? "🏆" : "📁"}</span>
                <span class="yt-thumb-badge">${t.sets.length} ${t.sets.length === 1 ? "set" : "sets"}</span>
              </div>
            </div>
            <div class="yt-folder-info">
              <div class="set-domain-crumb">${t.subName}</div>
              <div class="yt-folder-name">${t.topicName}</div>
              <div class="yt-folder-meta">${masteredTopicCnt}/${t.sets.length} Mastered • ${pct}%</div>
            </div>
          </div>
        `;
        })
        .join("");

      const sec = document.createElement("section");
      sec.className = "hub-global-section";
      sec.innerHTML = `
        <div class="hub-global-section-head">
          <span>Matching Sub-Topics (${matchedTopics.length})</span>
          ${matchedTopics.length > 12 ? `<span class="hub-global-section-note">Showing top 12</span>` : ""}
        </div>
        <div class="hub-global-topics-list">${topicsHtml}</div>
      `;
      container.appendChild(sec);
    }

    if (allMatchedSets.length > 0) {
      const MAX_SETS = 20;
      const visibleSets = allMatchedSets.slice(0, MAX_SETS);
      const setsHtml = visibleSets
        .map((s) =>
          buildCatalogSetCardHtml(s.test_id, {
            fallbackSubject: s.subject || "GEN",
            isSelectionMode: state.librarySelectionMode,
            showDomainTag: true
          })
        )
        .join("");

      const sec = document.createElement("section");
      sec.className = "hub-global-section";
      sec.innerHTML = `
        <div class="hub-global-section-head">
          <span>Matching Question Sets (${allMatchedSets.length})</span>
          ${allMatchedSets.length > MAX_SETS ? `<span class="hub-global-section-note">Showing top ${MAX_SETS}</span>` : ""}
        </div>
        <div class="yt-stage-grid sets-card-grid">${setsHtml}</div>
      `;
      container.appendChild(sec);
    }

    return;
  }

  container.classList.remove("is-global-search");
  container.classList.toggle("is-compact-view", viewMode === "compact");

  const visibleSubjects = enriched.filter((item) => {
    return hubSubjectFilter === "all" || item.statusKey === hubSubjectFilter;
  });

  if (visibleSubjects.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:13px; font-weight:600; grid-column:1 / -1;">No subjects match this filter.</div>`;
    return;
  }

  visibleSubjects.forEach((item) => container.appendChild(buildSubjectHubCardEl(item)));
}

// ==========================================================================
// 3. SETS EXPLORER, SUB-TOPICS & UTILITY VAULTS
// ==========================================================================
export function toggleMastheadSearch(isOpen) {
  const def = document.getElementById("mastheadDefaultBar");
  const bar = document.getElementById("mastheadSearchBar");
  const inp = document.getElementById("topicSearchInput");
  if (isOpen) {
    if (def) def.style.display = "none";
    if (bar) {
      bar.style.display = "flex";
      if (inp) {
        inp.value = "";
        inp.focus();
      }
    }
  } else {
    if (bar) bar.style.display = "none";
    if (def) def.style.display = "flex";
    if (inp) {
      inp.value = "";
      if (document.getElementById("setsExplorerStage")?.style.display === "block") renderTopicSets();
    }
  }
}

function scrollLibraryViewportTop() {
  const vp = document.querySelector("#viewLibrary .catalog-viewport");
  if (vp) vp.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: "instant" });
}

export function jumpToPinnedSubtopic(subName, topicName) {
  const s = String(subName || "").trim();
  const t = String(topicName || "").trim();
  if (!s || !t) return;

  state.activeSubject = s;
  state.activeLibTopicKey = t;
  state.activeStarredTopicFilter = "all";
  libStageFilter = "all";
  state.libStageSort = "default";
  state.libTopicSearchQuery = "";
  state.isLibTopicSearchOpen = false;

  const isMob = window.innerWidth <= 768;
  state.isMobileLibTopicOpen = isMob;

  actions.switchView("viewLibrary", false);
  actions.updateBottomNav(document.getElementById("navLibraryBtn"));

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");
  const tEl = document.getElementById("explorerSubjectTitle");
  const sEl = document.getElementById("explorerSubjectStats");
  const stats = getSubjectMasteryStats(state.activeSubject);

  if (tEl) tEl.innerText = state.activeSubject;
  if (sEl) sEl.innerText = `${stats.totalSets} Sets • ${stats.masteredCount} Mastered`;
  toggleMastheadSearch(false);

  if (hub) hub.style.display = "none";
  if (exp) exp.style.display = "block";
  document.body.classList.toggle("mobile-lib-topic-active", isMob);

  renderTopicSets();
  scrollLibraryViewportTop();

  if (isMob) {
    history.pushState(
      { page: "lib-topic", view: "viewLibrary", subView: "setsExplorer", subject: state.activeSubject, topic: t },
      "",
      "#topic_" + encodeURIComponent(t)
    );
  } else {
    history.pushState(
      { page: "sets-explorer", view: "viewLibrary", subView: "setsExplorer", subject: state.activeSubject },
      "",
      "#subject_" + encodeURIComponent(state.activeSubject)
    );
  }
}

export function handleLibFolderRowClick(el) {
  const encoded = el?.getAttribute("data-topic-enc");
  if (!encoded) return;
  const topicKey = decodeURIComponent(encoded);
  if (el.hasAttribute("data-from-search")) {
    toggleMastheadSearch(false);
  }
  selectLibTopic(topicKey);
}

export function selectLibTopic(topicKey) {
  if (state.activeLibTopicKey !== topicKey) {
    libStageFilter = "all";
    state.libStageSort = "default";
    state.libTopicSearchQuery = "";
    state.isLibTopicSearchOpen = false;
  }
  state.activeLibTopicKey = topicKey;
  if (window.innerWidth <= 768) {
    openMobileLibTopicStage(topicKey, true);
  } else {
    renderTopicSets();
  }
}

export function openMobileLibTopicStage(topicKey, pushHistory = true) {
  if (state.activeLibTopicKey !== topicKey) {
    libStageFilter = "all";
    state.libStageSort = "default";
    state.libTopicSearchQuery = "";
    state.isLibTopicSearchOpen = false;
  }
  state.activeLibTopicKey = topicKey;
  state.isMobileLibTopicOpen = true;
  animateNextMobileLibEntry = true;
  document.body.classList.add("mobile-lib-topic-active");
  renderTopicSets();
  scrollLibraryViewportTop();
  if (pushHistory) {
    history.pushState(
      { page: "lib-topic", view: "viewLibrary", subView: "setsExplorer", subject: state.activeSubject, topic: topicKey },
      "",
      "#topic_" + encodeURIComponent(topicKey)
    );
  }
}

export function closeMobileLibTopicStage(fromPopState = false) {
  if (!fromPopState && history.state?.page === "lib-topic") {
    return history.back();
  }
  state.isMobileLibTopicOpen = false;
  state.libTopicSearchQuery = "";
  clearActiveNotesSearch();
  state.isLibTopicSearchOpen = false;
  document.body.classList.remove("mobile-lib-topic-active");
  renderTopicSets();
  scrollLibraryViewportTop();
}

function buildLibTopicSetsGridHtml(topicName, topicSets) {
  const safeName = topicName.replace(/'/g, "\\'");
  const topicStarPool = !state.librarySelectionMode
    ? actions.getStarredTelemetry(state.activeSubject, topicName).filteredStarred
    : [];
  let topicStarCardHtml = "";
  if (topicStarPool.length > 0) {
    const CHUNK_SIZE = 25;
    const tChunks = Math.max(1, Math.ceil(topicStarPool.length / CHUNK_SIZE));
    for (let i = 0; i < tChunks; i++) {
      const sliceQs = topicStarPool.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const qCnt = sliceQs.length;
      const dur = Math.max(3, Math.ceil(qCnt * 0.6));
      const cardTitle = tChunks > 1 ? `${topicName} Starred - Set ${i + 1}` : `${topicName} Starred Questions`;
      topicStarCardHtml += `
        <div class="set-tile starred-set-tile yt-stage-card" onclick="openMissionBriefingModal(-5, false, ${i}, '${safeName}')">
          <div class="yt-media-thumb" style="border-color:var(--warning-border);">
            <span class="yt-media-sub-code" style="color:var(--warning-dark);">STAR</span>
            <span class="yt-media-q-pill">${qCnt} Qs</span>
          </div>
          <div class="yt-stage-card-body">
            <div class="set-tile-header">
              <div class="set-tile-title-group"><div class="set-tile-title">${cardTitle}</div></div>
              <div class="set-status-badge status-progress">⭐ ${qCnt} Qs</div>
            </div>
            <div class="set-tile-meta"><span>${clockSvg} ${dur}m</span><span>${docSvg} ${qCnt} Qs</span></div>
            <div class="yt-quiet-footer">
              <div class="set-score-info" style="margin:0;"><span style="color:var(--warning-dark); font-weight:700;">⭐ Topic Bookmarks</span></div>
              <span class="yt-quiet-cta" style="color:var(--warning-dark);">Drill →</span>
            </div>
          </div>
        </div>
      `;
    }
  }

  const visibleSets = orderStageItems(topicSets, false, libStageFilter, state.libStageSort);
  return topicStarCardHtml || visibleSets.length > 0
    ? `${topicStarCardHtml}${visibleSets.map((s) => renderLibrarySetRowHtml(s)).join("")}`
    : `<div style="text-align:center; padding:28px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;">No sets match this filter.</div>`;
}

export function updateLibStageInPlace() {
  if (!state.activeSubject || !state.activeLibTopicKey || state.activeLibTopicKey.startsWith("__")) return false;
  const stageEl = document.getElementById("ytLibStage");
  const gridEl = stageEl?.querySelector(".yt-stage-grid");
  if (!stageEl || !gridEl) return false;

  const topicKey = `${state.activeSubject.trim().toLowerCase()}::${state.activeLibTopicKey.trim().toLowerCase()}`;
  const sets = [...(state.catalogByTopicMap.get(topicKey) || [])].sort((a, b) =>
    String(a.test_title || "")
      .trim()
      .localeCompare(String(b.test_title || "").trim(), undefined, { numeric: true, sensitivity: "base" })
  );

  syncStageFilterControlsUI(stageEl, libStageFilter, state.libStageSort);
  gridEl.innerHTML = buildLibTopicSetsGridHtml(state.activeLibTopicKey, sets);
  if (state.libTopicSearchQuery) filterLibTopicStageSets(state.libTopicSearchQuery);
  return true;
}

export function setLibStageFilter(filterKey) {
  const next = filterKey || "all";
  if (libStageFilter === next) return;
  libStageFilter = next;
  if (!updateLibStageInPlace()) renderTopicSets();
}

export function toggleLibTopicSearch(openState) {
  toggleStageSearchByScope("library", openState);
  if (state.activeLibTopicKey === "__notes__" && !state.isLibTopicSearchOpen && getActiveNotesSearchQuery()) {
    filterSubjectNotesSearch("");
  }
}

export function clearDeskLibTopicSearch() {
  clearDeskStageSearchByScope("library");
}

export function filterLibTopicStageSets(rawQuery) {
  if (state.activeLibTopicKey === "__notes__") return filterSubjectNotesSearch(rawQuery);
  return filterStageSetsByScope("library", rawQuery);
}

export function startNextInLibTopic(topicKey) {
  if (topicKey === "__vault__") {
    return openMissionBriefingModal(-3, false, 0);
  }
  const topicMapKey = `${(state.activeSubject || "").trim().toLowerCase()}::${String(topicKey || "Core Practice").trim().toLowerCase()}`;
  const sets = [...(state.catalogByTopicMap.get(topicMapKey) || [])].sort((a, b) =>
    String(a.test_title || "").localeCompare(String(b.test_title || ""), undefined, { numeric: true, sensitivity: "base" })
  );
  if (!sets.length) return;
  const filteredPool = orderStageItems(sets, false, libStageFilter, state.libStageSort);
  const pool = filteredPool.length ? filteredPool : orderStageItems(sets, false, "all", state.libStageSort);
  const nextSet =
    state.libStageSort === "default" ? pool.find((s) => !actions.getSetScoreMeta(s.test_id).isAtt) || pool[0] : pool[0];
  openMissionBriefingModal(nextSet.test_id);
}

function renderLibrarySetRowHtml(setItem) {
  return buildCatalogSetCardHtml(setItem.test_id, {
    fallbackSubject: state.activeSubject || "GEN",
    isSelectionMode: state.librarySelectionMode
  });
}

export function drillDownToSubject(subName, pushHistory = true) {
  state.activeSubject = (subName || "General Studies").trim();
  state.activeLibTopicKey = null;
  state.activeStarredTopicFilter = "all";
  resetSubjectNotesFilters();
  state.isMobileLibTopicOpen = false;
  libStageFilter = "all";
  state.libStageSort = "default";
  state.libTopicSearchQuery = "";
  state.isLibTopicSearchOpen = false;
  document.body.classList.remove("mobile-lib-topic-active");

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");
  const tEl = document.getElementById("explorerSubjectTitle");
  const sEl = document.getElementById("explorerSubjectStats");

  const stats = getSubjectMasteryStats(state.activeSubject);
  if (tEl) tEl.innerText = state.activeSubject;
  if (sEl) sEl.innerText = `${stats.totalSets} Sets • ${stats.masteredCount} Mastered`;

  toggleMastheadSearch(false);

  if (hub) hub.style.display = "none";
  if (exp) {
    exp.classList.remove("stage-enter-active");
    void exp.offsetWidth;
    exp.style.display = "block";
    exp.classList.add("stage-enter-active");
  }

  renderTopicSets();
  scrollLibraryViewportTop();

  if (pushHistory) {
    history.pushState(
      { page: "sets-explorer", view: "viewLibrary", subView: "setsExplorer", subject: state.activeSubject },
      "",
      "#subject_" + encodeURIComponent(state.activeSubject)
    );
  }
}

export function returnToSubjectHub(fromPopState = false) {
  if (!fromPopState && history.state?.subView === "setsExplorer") return history.back();

  state.isMobileLibTopicOpen = false;
  document.body.classList.remove("mobile-lib-topic-active");

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");

  toggleMastheadSearch(false);
  if (exp) exp.style.display = "none";

  if (hub) {
    hub.classList.remove("stage-enter-active");
    void hub.offsetWidth;
    hub.style.display = "block";
    hub.classList.add("stage-enter-active");
  }

  const scroller = document.getElementById("stagingDomainScroller");
  if (scroller) scroller.style.display = state.librarySelectionMode ? "flex" : "none";

  renderSubjectHubGrid();
  if (state.librarySelectionMode) updateStagingDockUI();

  scrollLibraryViewportTop();
  if (!fromPopState) {
    history.replaceState({ page: "main-tab", view: "viewLibrary", subView: "hub" }, "", "#viewLibrary");
  }
}

export function setStarredVaultTopicFilter(topicName) {
  state.activeStarredTopicFilter = topicName || "all";
  renderTopicSets();
}

export function renderTopicSets() {
  state.libraryExplorerDirty = false;
  const container = document.getElementById("topicsContainer");
  if (!container) return;

  updateStagingDockUI();

  const subjectSearch = (document.getElementById("topicSearchInput")?.value || "").trim().toLowerCase();
  const filtered = state.catalogBySubjectMap.get((state.activeSubject || "").trim().toLowerCase()) || [];

  const grouped = {};
  filtered.forEach((item) => {
    const k = (item.topic || "Core Practice").trim();
    if (!grouped[k]) grouped[k] = [];
    if (!grouped[k].some((x) => String(x.test_id) === String(item.test_id))) {
      grouped[k].push(item);
    }
  });

  const topicEntries = Object.entries(grouped)
    .sort((a, b) => {
      const aPin = actions.isSubtopicPinned(state.activeSubject, a[0]);
      const bPin = actions.isSubtopicPinned(state.activeSubject, b[0]);
      if (aPin && !bPin) return -1;
      if (!aPin && bPin) return 1;
      return a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" });
    })
    .map(([topicName, sets]) => {
      sets.sort((a, b) =>
        String(a.test_title || "")
          .trim()
          .localeCompare(String(b.test_title || "").trim(), undefined, { numeric: true, sensitivity: "base" })
      );
      let masteredCnt = 0,
        unattCnt = 0,
        revCnt = 0,
        totalQs = 0;
      sets.forEach((s) => {
        const m = actions.getSetScoreMeta(s.test_id);
        totalQs += m.qCount;
        if (!m.isAtt) unattCnt++;
        else if (m.status === "mastered") masteredCnt++;
        else revCnt++;
      });
      const pct = sets.length > 0 ? Math.round((masteredCnt / sets.length) * 100) : 0;
      return { topicName, sets, masteredCnt, unattCnt, revCnt, totalQs, pct };
    });

  const pinGlyphSvg = getPinOutlineSvg(14, false);
  const safeSubEsc = state.activeSubject.replace(/'/g, "\\'");

  if (subjectSearch) {
    state.isMobileLibTopicOpen = false;
    document.body.classList.remove("mobile-lib-topic-active");

    const matchingTopics = topicEntries.filter((t) => t.topicName.toLowerCase().includes(subjectSearch));
    const matchingSets = [];
    topicEntries.forEach((t) => {
      t.sets.forEach((s) => {
        if ((s.test_title || "").toLowerCase().includes(subjectSearch)) {
          matchingSets.push(s);
        }
      });
    });

    const topicsHtml = matchingTopics
      .map((t) => {
        const isTopicPinned = actions.isSubtopicPinned(state.activeSubject, t.topicName);
        const thumbPinBadge = isTopicPinned
          ? `<span class="yt-thumb-pin-badge" title="Pinned to Top & Home">${getPinnedRedSvg(10, 1.3)}</span>`
          : "";
        const safeTopEsc = t.topicName.replace(/'/g, "\\'");
        return `
        <div class="yt-folder-row ${t.pct >= 100 && t.sets.length > 0 ? "theme-topic-done" : "theme-topic"}" data-topic-enc="${encodeURIComponent(t.topicName)}" data-from-search="1" onclick="handleLibFolderRowClick(this)">
          <div class="yt-thumb-stack">
            <div class="yt-stack-tab-1"></div>
            <div class="yt-stack-tab-2"></div>
            <div class="yt-thumb-cover">
              ${thumbPinBadge}
              <span>${t.pct >= 100 && t.sets.length > 0 ? "🏆" : "📁"}</span>
              <span class="yt-thumb-badge">${t.sets.length} sets</span>
            </div>
          </div>
          <div class="yt-folder-info">
            <div class="yt-folder-name">${t.topicName}</div>
            <div class="yt-folder-meta">${t.masteredCnt}/${t.sets.length} Mastered • ${t.pct}%</div>
            <div class="yt-lib-topic-progress"><div class="yt-lib-topic-fill" style="width:${t.pct}%;"></div></div>
          </div>
          <button type="button" class="btn-playlist-dots btn-subtopic-dots" onclick="event.stopPropagation(); openSubtopicActionMenu(event, '${safeSubEsc}', '${safeTopEsc}')" title="Subtopic Options">${threeDotsSvg}</button>
        </div>
      `;
      })
      .join("");

    const setsHtml = matchingSets.map((s) => renderLibrarySetRowHtml(s)).join("");

    container.innerHTML = `
      ${matchingTopics.length ? `<div class="yt-lib-search-group"><div class="yt-lib-search-group-title">Matching Sub-Topics (${matchingTopics.length})</div><div class="yt-folder-list">${topicsHtml}</div></div>` : ""}
      ${matchingSets.length ? `<div class="yt-lib-search-group"><div class="yt-lib-search-group-title">Matching Question Sets (${matchingSets.length})</div><div class="sets-card-grid">${setsHtml}</div></div>` : ""}
      ${!matchingTopics.length && !matchingSets.length ? `<div style="text-align:center; padding:36px 16px; color:var(--text-muted); font-size:13px; font-weight:600;">No sub-topics or sets found matching "${escapeHtmlText(subjectSearch)}"</div>` : ""}
    `;
    return;
  }

  const showUtilities = !state.librarySelectionMode;
  const tel = showUtilities
    ? actions.getSubjectMistakeTelemetry(state.activeSubject)
    : { inReviewCount: 0, clearedCount: 0, dueCount: 0, freshCount: 0, loopCount: 0, dueMistakes: [] };
  const starTel = showUtilities
    ? actions.getStarredTelemetry(state.activeSubject, state.activeStarredTopicFilter)
    : { totalCount: 0, filteredCount: 0, filteredStarred: [], topicCounts: [] };
  const subNotesTel = showUtilities
    ? getSubjectNotesTelemetry(state.activeSubject)
    : { allNotes: [], totalCount: 0, ruleCount: 0, qNoteCount: 0, topicCounts: [] };
  const validKeys = [
    ...(showUtilities ? ["__vault__", "__starred__", "__notes__"] : []),
    ...topicEntries.map((t) => t.topicName)
  ];

  if (!validKeys.includes(state.activeLibTopicKey)) {
    state.activeLibTopicKey = topicEntries[0]?.topicName || (showUtilities ? "__notes__" : null);
  }

  let utilityStripHtml = "";
  if (showUtilities) {
    const shieldSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>${tel.dueCount > 0 ? `<line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>` : `<polyline points="9 12 11 14 15 10"></polyline>`}</svg>`;
    const starUtilSvg = `<svg viewBox="0 0 24 24" fill="${starTel.totalCount > 0 ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
    const notesUtilSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`;

    const isVaultDue = tel.dueCount > 0;
    const isVaultClean = !isVaultDue && (tel.clearedCount > 0 || tel.inReviewCount > 0);

    utilityStripHtml = `
      <div class="lib-utility-strip" role="group" aria-label="${escapeHtmlText(state.activeSubject)} Revision Tools">
        <button type="button" id="libUtilTileVault" class="lib-utility-tile util-vault ${isVaultDue ? "is-alert" : isVaultClean ? "is-clean" : "is-muted"} ${state.activeLibTopicKey === "__vault__" ? "active-utility" : ""}" onclick="selectLibTopic('__vault__')" title="${state.activeSubject} Mistake Vault (${tel.dueCount} Due)">
          ${isVaultDue ? `<span class="lib-util-alert-dot" aria-hidden="true"></span>` : ""}
          <div class="lib-util-metric-row">
            <span class="lib-util-icon">${shieldSvg}</span>
            <span class="lib-util-count" id="libUtilVaultCount">${tel.dueCount}</span>
            ${isVaultDue ? `<span class="lib-util-unit">due</span>` : ""}
          </div>
          <span class="lib-util-label">Mistakes</span>
        </button>

        <button type="button" id="libUtilTileStarred" class="lib-utility-tile util-starred ${starTel.totalCount === 0 ? "is-muted" : ""} ${state.activeLibTopicKey === "__starred__" ? "active-utility" : ""}" onclick="selectLibTopic('__starred__')" title="${state.activeSubject} Starred Questions (${starTel.totalCount})">
          <div class="lib-util-metric-row">
            <span class="lib-util-icon">${starUtilSvg}</span>
            <span class="lib-util-count" id="libUtilStarredCount">${starTel.totalCount}</span>
          </div>
          <span class="lib-util-label">Starred</span>
        </button>

        <button type="button" id="libUtilTileNotes" class="lib-utility-tile util-notes ${subNotesTel.totalCount === 0 ? "is-muted" : ""} ${state.activeLibTopicKey === "__notes__" ? "active-utility" : ""}" onclick="selectLibTopic('__notes__')" title="${state.activeSubject} Notes & Rules (${subNotesTel.totalCount})">
          <div class="lib-util-metric-row">
            <span class="lib-util-icon">${notesUtilSvg}</span>
            <span class="lib-util-count" id="libUtilNotesCount">${subNotesTel.totalCount}</span>
          </div>
          <span class="lib-util-label">Notes</span>
        </button>
      </div>
    `;
  }

  const starCountByTopicMap = new Map((starTel.topicCounts || []).map((tc) => [tc.topic.toLowerCase(), tc.count]));
  const topicRowsHtml = topicEntries
    .map((t) => {
      const isDone = t.sets.length > 0 && t.pct >= 100;
      const isActive = state.activeLibTopicKey === t.topicName;
      const isTopicPinned = actions.isSubtopicPinned(state.activeSubject, t.topicName);
      const thumbPinBadge = isTopicPinned
        ? `<span class="yt-thumb-pin-badge" title="Pinned to Top & Home">${getPinnedRedSvg(10, 1.3)}</span>`
        : "";
      const topicStarCnt = starCountByTopicMap.get(t.topicName.toLowerCase()) || 0;
      const starMetaTag = topicStarCnt > 0 ? ` • ⭐ ${topicStarCnt}` : "";
      const safeTopEsc = t.topicName.replace(/'/g, "\\'");
      return `
      <div class="yt-folder-row ${isDone ? "theme-topic-done" : "theme-topic"} ${isActive ? "active-yt-playlist" : ""}" data-topic-enc="${encodeURIComponent(t.topicName)}" onclick="handleLibFolderRowClick(this)">
        <div class="yt-thumb-stack">
          <div class="yt-stack-tab-1"></div>
          <div class="yt-stack-tab-2"></div>
          <div class="yt-thumb-cover">
            ${thumbPinBadge}
            <span>${isDone ? "🏆" : "📁"}</span>
            <span class="yt-thumb-badge">${t.sets.length} ${t.sets.length === 1 ? "set" : "sets"}</span>
          </div>
        </div>
        <div class="yt-folder-info">
          <div class="yt-folder-name">${t.topicName}</div>
          <div class="yt-folder-meta">${t.masteredCnt}/${t.sets.length} Mastered • ${t.pct}%${starMetaTag}</div>
          <div class="yt-lib-topic-progress"><div class="yt-lib-topic-fill" style="width:${t.pct}%;"></div></div>
        </div>
        <button type="button" class="btn-playlist-dots btn-subtopic-dots" onclick="event.stopPropagation(); openSubtopicActionMenu(event, '${safeSubEsc}', '${safeTopEsc}')" title="Subtopic Options">${threeDotsSvg}</button>
      </div>
    `;
    })
    .join("");
  const searchSvg = getSearchIconSvg(17);
  const isNotesTab = state.activeLibTopicKey === "__notes__";
  const stageTopBarHtml = buildStageTopBarHtml({
    isOpen: state.isLibTopicSearchOpen,
    wrapId: "ytLibTopicSearchWrap",
    inputId: "ytLibTopicSearchInput",
    openBtnId: "btnYtLibTopicSearchOpen",
    placeholder: isNotesTab ? `Search ${state.activeSubject} notes...` : "Search sets in this sub-topic...",
    query: isNotesTab ? getActiveNotesSearchQuery() : state.libTopicSearchQuery,
    backOnclick: "closeMobileLibTopicStage()",
    backTitle: "Back to Sub-Topics",
    oninputFn: "filterLibTopicStageSets",
    closeOnclick: "toggleLibTopicSearch(false)",
    openOnclick: "toggleLibTopicSearch(true)"
  });

  let stageContentHtml = "";
  if (state.activeLibTopicKey === "__vault__" && showUtilities) {
    const isCaughtUp = tel.dueCount === 0;
    const CHUNK_SIZE = 25;
    const totalChunks = Math.ceil(tel.dueCount / CHUNK_SIZE);
    let chunkTilesHtml = "";
    if (tel.dueCount > 0) {
      const pool = tel.dueMistakes;
      for (let i = 0; i < totalChunks; i++) {
        const startIdx = i * CHUNK_SIZE;
        const chunkQs = pool.slice(startIdx, startIdx + CHUNK_SIZE);
        const chunkQCount = chunkQs.length;
        const chunkDuration = Math.max(3, Math.ceil(chunkQCount * 0.6));
        const setNum = i + 1;
        const setLabel = totalChunks > 1 ? `Mistake Drill - Set ${setNum}` : `Comprehensive Mistake Drill`;
        const rangeStr = totalChunks > 1 ? `(Q.${startIdx + 1}–${startIdx + chunkQCount})` : `(4-Stage Loop)`;
        const chunkFresh = chunkQs.filter((q) => (q.mastery_streak || 0) === 0).length;
        const chunkLoop = chunkQCount - chunkFresh;

        chunkTilesHtml += `
          <div class="set-tile vault-set-tile yt-stage-card" data-status="unattempted" onclick="openMissionBriefingModal(-3, false, ${i})">
            <div class="yt-media-thumb" style="border-color:var(--danger-border);">
              <span class="yt-media-sub-code" style="color:var(--danger-dark);">VAULT</span>
              <span class="yt-media-q-pill">${chunkQCount} Qs</span>
            </div>
            <div class="yt-stage-card-body">
              <div class="set-tile-header">
                <div class="set-tile-title-group"><div class="set-tile-title">${setLabel}</div></div>
                <div class="set-status-badge status-progress" style="background:var(--danger-bg-subtle); color:var(--danger-dark); border:1px solid var(--danger-border);">${chunkQCount} Due</div>
              </div>
              <div class="set-tile-meta"><span>${clockSvg} ${chunkDuration}m</span><span>${docSvg} ${chunkQCount} Qs</span><span>${rangeStr}</span></div>
              <div class="yt-quiet-footer">
                <div class="set-score-info" style="margin:0;"><span style="color:var(--danger-dark); font-weight:700;">⚠️ ${chunkFresh} Fresh • ${chunkLoop} In Review</span></div>
                <span class="yt-quiet-cta" style="color:var(--danger-dark);">Drill →</span>
              </div>
            </div>
          </div>
        `;
      }
    }

    stageContentHtml = `
      ${stageTopBarHtml}
      <div class="yt-watchlater-hero hero-vault ${isCaughtUp ? "is-clean" : ""}">
        <div class="yt-stage-hero-left">
          <div class="yt-hero-artwork" style="background:${isCaughtUp ? "linear-gradient(135deg, #14532d, #16a34a)" : "linear-gradient(135deg, #881337, #e11d48)"};">🛡️</div>
          <div class="yt-stage-title-stack">
            <span class="yt-stage-eyebrow">${isCaughtUp ? "ALL CAUGHT UP" : "ERROR QUARANTINE"}</span>
            <h3 class="yt-stage-title">${state.activeSubject} Mistake Vault</h3>
            <span class="yt-stage-sub">${isCaughtUp ? `0 Due Today • ${tel.clearedCount} Mastered` : `${tel.dueCount} Due Today (${totalChunks} ${totalChunks > 1 ? "Sets" : "Set"})`}</span>
          </div>
        </div>
        ${!isCaughtUp ? `<div class="yt-stage-actions"><button type="button" class="btn-yt-play-all" onclick="startNextInLibTopic('__vault__')">▶ Drill Mistakes</button></div>` : ""}
      </div>
      <div class="vault-status-hud">
        <div class="hud-header">
          <span class="hud-title">Retention Loops</span>
          <span style="font-size:9.5px; font-weight:700; color:var(--text-muted); font-family:var(--font-mono);">LEITNER 4-STAGE</span>
        </div>
        <div class="hud-grid">
          <div class="hud-cell cell-fresh"><div class="hud-label">Streak 0</div><div class="hud-val" style="color:var(--danger-dark);">${tel.freshCount}</div></div>
          <div class="hud-cell cell-loop"><div class="hud-label">Streak 1–3</div><div class="hud-val" style="color:var(--warning-dark);">${tel.loopCount}</div></div>
          <div class="hud-cell cell-cleared"><div class="hud-label">Mastered</div><div class="hud-val" style="color:var(--success-dark);">${tel.clearedCount}</div></div>
        </div>
        <div class="hud-note">🛡️ Clear 4 consecutive spaced intervals to permanently master weak questions into long-term recall.</div>
      </div>
      <div class="yt-stage-grid sets-card-grid">
        ${chunkTilesHtml || `<div style="text-align:center; padding:24px 14px; color:var(--success-dark); font-size:12.5px; font-weight:700; grid-column:1 / -1;">✓ Zero reviews due today! Upcoming spaced intervals will appear automatically.</div>`}
      </div>
    `;
  } else if (state.activeLibTopicKey === "__starred__" && showUtilities) {
    const CHUNK_SIZE = 25;
    const pool = starTel.filteredStarred || [];
    const totalChunks = pool.length > 0 ? Math.ceil(pool.length / CHUNK_SIZE) : 0;
    const safeFilterEsc = state.activeStarredTopicFilter.replace(/'/g, "\\'");
    let starTilesHtml = "";

    for (let i = 0; i < totalChunks; i++) {
      const startIdx = i * CHUNK_SIZE;
      const chunkQs = pool.slice(startIdx, startIdx + CHUNK_SIZE);
      const qCnt = chunkQs.length;
      const dur = Math.max(3, Math.ceil(qCnt * 0.6));
      const setLabel = totalChunks > 1 ? `Starred Drill - Set ${i + 1}` : `Starred High-Yield Drill`;
      const rangeStr = totalChunks > 1 ? `(Q.${startIdx + 1}–${startIdx + qCnt})` : `(All Starred)`;

      starTilesHtml += `
        <div class="set-tile starred-set-tile yt-stage-card" onclick="openMissionBriefingModal(-4, false, ${i}, '${safeFilterEsc}')">
          <div class="yt-media-thumb" style="border-color:var(--warning-border);">
            <span class="yt-media-sub-code" style="color:var(--warning-dark);">STAR</span>
            <span class="yt-media-q-pill">${qCnt} Qs</span>
          </div>
          <div class="yt-stage-card-body">
            <div class="set-tile-header">
              <div class="set-tile-title-group"><div class="set-tile-title">${setLabel}</div></div>
              <div class="set-status-badge status-progress">⭐ ${qCnt} Qs</div>
            </div>
            <div class="set-tile-meta"><span>${clockSvg} ${dur}m</span><span>${docSvg} ${qCnt} Qs</span><span>${rangeStr}</span></div>
            <div class="yt-quiet-footer">
              <div class="set-score-info" style="margin:0;"><span style="color:var(--warning-dark); font-weight:700;">⭐ ${state.activeStarredTopicFilter === "all" ? "All Topics" : state.activeStarredTopicFilter}</span></div>
              <span class="yt-quiet-cta" style="color:var(--warning-dark);">Practice →</span>
            </div>
          </div>
        </div>
      `;
    }

    const topicChipsHtml = starTel.topicCounts
      .map((tc) => {
        const isChipActive = state.activeStarredTopicFilter.toLowerCase() === tc.topic.toLowerCase();
        return `<button type="button" class="yt-chip ${isChipActive ? "active" : ""}" onclick="setStarredVaultTopicFilter('${tc.topic.replace(/'/g, "\\'")}')">${tc.topic} (${tc.count})</button>`;
      })
      .join("");

    stageContentHtml = `
      ${stageTopBarHtml}
      <div class="yt-watchlater-hero hero-starred">
        <div class="yt-stage-hero-left">
          <div class="yt-hero-artwork" style="background:linear-gradient(135deg, #92400e, #f59e0b);">⭐</div>
          <div class="yt-stage-title-stack">
            <span class="yt-stage-eyebrow">CURATED BOOKMARKS</span>
            <h3 class="yt-stage-title">${state.activeSubject} Starred Vault</h3>
            <span class="yt-stage-sub">${starTel.filteredCount} Starred Questions${totalChunks > 0 ? ` • ${totalChunks} ${totalChunks > 1 ? "Sets" : "Set"}` : ""}</span>
          </div>
        </div>
        ${pool.length > 0 ? `<div class="yt-stage-actions"><button type="button" class="btn-yt-play-all" onclick="openMissionBriefingModal(-4, false, 0, '${safeFilterEsc}')">▶ Drill Starred</button></div>` : ""}
      </div>
      ${
        starTel.totalCount > 0
          ? `
        <div class="yt-stage-filter-bar">
          <div class="yt-stage-filter-chips">
            <button type="button" class="yt-chip ${state.activeStarredTopicFilter === "all" ? "active" : ""}" onclick="setStarredVaultTopicFilter('all')">All (${starTel.totalCount})</button>
            ${topicChipsHtml}
          </div>
        </div>
      `
          : ""
      }
      <div class="yt-stage-grid sets-card-grid">
        ${starTilesHtml || `<div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;">No starred questions in <strong>${escapeHtmlText(state.activeSubject)}</strong> yet. Tap <strong>☆</strong> (or double-tap) on any question while studying to bookmark it here.</div>`}
      </div>
    `;
  } else if (state.activeLibTopicKey === "__notes__" && showUtilities) {
    stageContentHtml = buildSubjectNotesStageHtml(state.activeSubject, stageTopBarHtml);
  } else {
    const activeTopic = topicEntries.find((t) => t.topicName === state.activeLibTopicKey) || topicEntries[0];
    if (activeTopic) {
      const isDone = activeTopic.sets.length > 0 && activeTopic.pct >= 100;
      const safeName = activeTopic.topicName.replace(/'/g, "\\'");
      const isTopicPinnedNow = actions.isSubtopicPinned(state.activeSubject, activeTopic.topicName);
      const setsHtml = buildLibTopicSetsGridHtml(activeTopic.topicName, activeTopic.sets);

      stageContentHtml = `
        ${stageTopBarHtml}
        <div class="yt-watchlater-hero ${isDone ? "hero-topic-done" : "hero-topic"}">
          <div class="yt-stage-hero-left">
            <div class="yt-hero-artwork" style="background:${isDone ? "linear-gradient(135deg, #14532d, #16a34a)" : "linear-gradient(135deg, #1e3a8a, #2563eb)"};">${isDone ? "🏆" : "📁"}</div>
            <div class="yt-stage-title-stack">
              <span class="yt-stage-eyebrow">${state.activeSubject.toUpperCase()}</span>
              <h3 class="yt-stage-title">${activeTopic.topicName}</h3>
              <span class="yt-stage-sub">${activeTopic.sets.length} Sets • ${activeTopic.totalQs} Questions</span>
              <div class="yt-hero-telemetry-row">
                <span class="yt-hero-status-pill ${isDone ? "pill-ready" : ""}">${activeTopic.masteredCnt}/${activeTopic.sets.length} Mastered (${activeTopic.pct}%)</span>
                <div class="yt-hero-progress-track"><div class="yt-hero-progress-fill" style="width:${activeTopic.pct}%;"></div></div>
              </div>
            </div>
          </div>
          ${!state.librarySelectionMode ? `<div class="yt-stage-actions"><button type="button" class="btn-yt-play-all" onclick="startNextInLibTopic('${safeName}')">▶ Start Next</button><button type="button" class="btn-hero-pin-topic ${isTopicPinnedNow ? "pinned" : ""}" onclick="togglePinSubtopic('${safeSubEsc}', '${safeName}')" title="${isTopicPinnedNow ? "Unpin Subtopic" : "Pin Subtopic to Top & Home"}" aria-label="${isTopicPinnedNow ? "Unpin Subtopic" : "Pin Subtopic"}">${isTopicPinnedNow ? getPinnedRedSvg(15, 1.3) : pinGlyphSvg}</button></div>` : ""}
        </div>
        ${buildStageFilterBarHtml({
          scope: "library",
          sortKey: state.libStageSort,
          filterKey: libStageFilter,
          filterFnName: "setLibStageFilter",
          counts: {
            all: activeTopic.sets.length,
            unattempted: activeTopic.unattCnt,
            revise: activeTopic.revCnt,
            mastered: activeTopic.masteredCnt
          },
          searchQuery: state.libTopicSearchQuery,
          deskInputId: "ytLibDeskSearchInput",
          filterSearchFnName: "filterLibTopicStageSets",
          deskClearId: "btnLibDeskSearchClear",
          clearSearchFnName: "clearDeskLibTopicSearch",
          searchSvg
        })}
        <div class="yt-stage-grid sets-card-grid">
          ${setsHtml}
        </div>
      `;
    }
  }

  const isMobileTopicNow = state.isMobileLibTopicOpen && window.innerWidth <= 768;
  const shouldSlideInLib = isMobileTopicNow && animateNextMobileLibEntry;
  animateNextMobileLibEntry = false;
  document.body.classList.toggle("mobile-lib-topic-active", isMobileTopicNow);

  container.innerHTML = `
    <div class="yt-lib-deck ${isMobileTopicNow ? "mobile-topic-open" : ""}">
      <aside class="yt-lib-rail">
        ${utilityStripHtml}
        <div class="yt-lib-rail-meta">
          <span>Sub-Topics (${topicEntries.length})</span>
          <span>${filtered.length} Sets</span>
        </div>
        <div class="yt-folder-list">
          ${topicRowsHtml}
        </div>
      </aside>
      <section class="yt-playlist-stage ${shouldSlideInLib ? "stage-slide-in" : ""}" id="ytLibStage">
        ${stageContentHtml}
      </section>
    </div>
  `;

  if (state.libTopicSearchQuery) filterLibTopicStageSets(state.libTopicSearchQuery);
}

// ==========================================================================
// 4. VAULT LAUNCHERS (MISTAKE BANK & STARRED BANK)
// ==========================================================================
export function launchSubjectMistakeMode(mode = "quiz") {
  const telemetry = actions.getSubjectMistakeTelemetry(state.activeSubject);

  if (!telemetry.allMistakes.length) {
    return actions.showAppNoticeModal(
      "Mistake Bank Cleared",
      "Zero Active Leaks! 🎉",
      `All flagged questions for ${state.activeSubject} have been mastered.`,
      "🏆",
      "Explore Sets"
    );
  }

  if (mode === "exam" && !telemetry.dueMistakes.length) {
    return actions.showAppNoticeModal(
      "Exam Mode Locked",
      "0 Due Today",
      "All due mistakes for today have already been attempted. You can use Flashcard, Quiz, or Read mode to practice anytime!",
      "🛡️",
      "Dismiss"
    );
  }

  const isCaughtUp = telemetry.dueCount === 0;
  const fullList = mode === "exam" || !isCaughtUp ? telemetry.dueMistakes : telemetry.allMistakes;

  const CHUNK_SIZE = 25;
  const totalChunks = Math.max(1, Math.ceil(fullList.length / CHUNK_SIZE));
  const safeChunkIdx = Math.min(state.activeMistakeChunkIndex, totalChunks - 1);
  const targetList = fullList.slice(safeChunkIdx * CHUNK_SIZE, (safeChunkIdx + 1) * CHUNK_SIZE);
  const setNum = safeChunkIdx + 1;
  const setSuffix = totalChunks > 1 ? ` - Set ${setNum}` : "";

  let qList = targetList.map((item, i) => {
    const qData = item.question_data || {};
    const opts = parseQuestionOptions(qData.options);
    return {
      qNum: i + 1,
      id: item.question_id || qData.id,
      content: qData.content,
      options: opts,
      correctAnswer: getNormalizedCorrectAnswerId(qData.correct_answer || qData.correctAnswer, opts),
      explanation: qData.explanation,
      masteryStreak: item.mastery_streak || 0
    };
  });

  if (state.isShuffleEnabled) {
    qList = shuffleArray(qList);
    qList.forEach((q, idx) => {
      q.qNum = idx + 1;
    });
  }

  const qCount = qList.length;

  if (mode === "exam") {
    mountExamSession(
      {
        id: -3,
        title: `${state.activeSubject} Mistake Exam${setSuffix}`,
        subject: state.activeSubject,
        total_duration_minutes: Math.max(3, Math.ceil(qCount * 0.6))
      },
      qList,
      "Weak Area Clearance"
    );
  } else {
    state.currentPracticeContext = { type: "mistake_bank" };
    state.practiceQuestions = qList;

    const tEl = document.getElementById("practiceSetTitle");
    const subEl = document.getElementById("practiceMetaSub");
    const mbTitle = `${state.activeSubject} Mistake Bank${setSuffix}`;

    if (tEl) {
      tEl.innerText = mbTitle;
      tEl.title = mbTitle;
    }
    if (subEl) {
      subEl.innerText = `${state.activeSubject} • ${qCount} Questions (Set ${setNum} of ${totalChunks})`;
    }

    actions.switchView("viewPractice", true);
    setPracticeMode(mode);
  }
}

export async function launchStarredBankMode(mode = "read", isTopicScoped = false, isCrossSubject = false) {
  const pool = isCrossSubject
    ? [...(state.userStarredQuestions || [])]
    : actions.getStarredTelemetry(state.activeSubject, state.activeStarredTopicFilter).filteredStarred;
  if (!pool.length) {
    return actions.showAppNoticeModal(
      "No Starred Questions",
      "Empty Starred Deck",
      "Tap ☆ on any question while studying to add it here.",
      "⭐",
      "Dismiss"
    );
  }

  const CHUNK_SIZE = 25;
  const totalChunks = Math.max(1, Math.ceil(pool.length / CHUNK_SIZE));
  const safeChunkIdx = Math.min(state.activeStarredChunkIndex, totalChunks - 1);
  const targetMetaList = pool.slice(safeChunkIdx * CHUNK_SIZE, (safeChunkIdx + 1) * CHUNK_SIZE);
  const setNum = safeChunkIdx + 1;
  const scopeLabel = isCrossSubject
    ? "Cross-Subject"
    : isTopicScoped
      ? state.activeStarredTopicFilter
      : state.activeStarredTopicFilter !== "all"
        ? state.activeStarredTopicFilter
        : state.activeSubject;
  const deckTitle = totalChunks > 1 ? `${scopeLabel} Starred - Set ${setNum}` : `${scopeLabel} Starred Questions`;
  const virtualTestId = isCrossSubject ? -7 : isTopicScoped ? -5 : -4;
  const isExamMode = mode === "exam";

  if (isExamMode) {
    state.isExamFinished = false;
    actions.switchView("viewExam", true);
    const pLine = document.getElementById("examProgressLine");
    const cBox = document.getElementById("questionContent");
    const optBox = document.getElementById("optionsContainer");
    const rEl = document.getElementById("examCandidateRoll");
    if (pLine) pLine.style.width = "0%";
    if (cBox) cBox.innerText = "Configuring starred assessment runtime...";
    if (optBox) optBox.innerHTML = "";
    if (rEl) rEl.innerText = state.currentCandidate?.roll_number || "---";
  } else {
    state.currentPracticeContext = { type: "starred_bank", isTopicScoped, isCrossSubject };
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
      subEl.innerText = "Compiling starred question matrix...";
    }
    if (container) {
      container.innerHTML = `
        <div class="practice-loader-card">
          <div class="quantum-loader-sphere">
            <div class="quantum-ring ring-1"></div>
            <div class="quantum-ring ring-2"></div>
            <div class="quantum-core"></div>
          </div>
          <div class="loader-status-text">INITIALIZING STARRED ENGINE</div>
          <div class="loader-status-sub">Compiling high-yield starred deck & telemetry...</div>
          <div class="loader-progress-track">
            <div class="loader-progress-shimmer"></div>
          </div>
        </div>
      `;
    }
  }

  try {
    const loadStartTime = Date.now();
    await actions.hydrateStarredQuestionIds(targetMetaList.map((m) => m.question_id));

    const elapsed = Date.now() - loadStartTime;
    if (elapsed < 240) {
      await new Promise((resolve) => setTimeout(resolve, 240 - elapsed));
    }

    let qList = targetMetaList
      .map((meta, i) => {
        const qData = state._questionHydrationCache.get(String(meta.question_id));
        if (!qData) return null;
        const opts = parseQuestionOptions(qData.options);
        return {
          qNum: i + 1,
          id: String(qData.id),
          subject: meta.subject || state.activeSubject,
          topic: meta.topic || state.activeStarredTopicFilter,
          testId: meta.test_id || "",
          testTitle: meta.test_title || "",
          content: qData.content,
          options: opts,
          correctAnswer: getNormalizedCorrectAnswerId(qData.correct_answer, opts),
          explanation: qData.explanation
        };
      })
      .filter(Boolean);

    if (!qList.length) {
      throw new Error("These starred questions were removed or updated in the master bank.");
    }

    if (state.isShuffleEnabled) {
      qList = shuffleArray(qList);
      qList.forEach((q, idx) => {
        q.qNum = idx + 1;
      });
    }

    const qCount = qList.length;
    if (isExamMode) {
      mountExamSession(
        {
          id: virtualTestId,
          title: deckTitle,
          subject: isCrossSubject ? "Cross-Subject Starred" : state.activeSubject,
          topic: isTopicScoped ? state.activeStarredTopicFilter : "",
          total_duration_minutes: Math.max(3, Math.ceil(qCount * 0.6))
        },
        qList,
        "Starred Revision"
      );
    } else {
      state.practiceQuestions = qList;
      const tEl = document.getElementById("practiceSetTitle");
      const subEl = document.getElementById("practiceMetaSub");
      if (tEl) {
        tEl.innerText = deckTitle;
        tEl.title = deckTitle;
      }
      if (subEl) {
        subEl.innerText = `${isCrossSubject ? "Cross-Subject" : state.activeSubject} • ${qCount} Starred (Set ${setNum} of ${totalChunks})`;
      }
      setPracticeMode(mode);
    }
  } catch (err) {
    if (isExamMode) {
      actions.showAppNoticeModal(
        "Assessment Error",
        "Cannot Launch Starred Exam",
        err.message,
        "⚠️",
        "Back to Library",
        () => actions.switchView("viewLibrary")
      );
    } else {
      const container = document.getElementById("practiceContainer");
      if (container) {
        container.innerHTML = `
          <div style="text-align:center; padding:60px 20px; color:var(--danger);">
            <div style="font-size:36px; margin-bottom:12px;">⚠️</div>
            <h4 style="font-size:16px; font-weight:800; margin-bottom:6px;">Starred Deck Sync Failed</h4>
            <p style="font-size:12.5px; color:var(--text-muted);">${err.message}</p>
          </div>
        `;
      }
    }
  }
}

// Global inline-handler bindings
window.switchStagingSubject = switchStagingSubject;
window.enableLibrarySelectionMode = enableLibrarySelectionMode;
window.cancelLibrarySelectionMode = cancelLibrarySelectionMode;
window.toggleDirectStaging = toggleDirectStaging;
window.openSubjectActionMenu = openSubjectActionMenu;
window.openSubtopicActionMenu = openSubtopicActionMenu;
window.closeSubjectActionMenu = closeSubjectActionMenu;
window.togglePinSubjectFromMenu = togglePinSubjectFromMenu;
window.setSubjectHubViewMode = setSubjectHubViewMode;
window.toggleSubjectHubViewMode = toggleSubjectHubViewMode;
window.setHubSubjectFilter = setHubSubjectFilter;
window.filterHubSubjects = filterHubSubjects;
window.clearHubSubjectSearch = clearHubSubjectSearch;
window.setHubSearchFocusState = setHubSearchFocusState;
window.openCustomMockModal = openCustomMockModal;
window.closeCustomMockModal = closeCustomMockModal;
window.toggleMastheadSearch = toggleMastheadSearch;
window.jumpToPinnedSubtopic = jumpToPinnedSubtopic;
window.handleLibFolderRowClick = handleLibFolderRowClick;
window.selectLibTopic = selectLibTopic;
window.openMobileLibTopicStage = openMobileLibTopicStage;
window.closeMobileLibTopicStage = closeMobileLibTopicStage;
window.setLibStageFilter = setLibStageFilter;
window.toggleLibTopicSearch = toggleLibTopicSearch;
window.clearDeskLibTopicSearch = clearDeskLibTopicSearch;
window.filterLibTopicStageSets = filterLibTopicStageSets;
window.startNextInLibTopic = startNextInLibTopic;
window.drillDownToSubject = drillDownToSubject;
window.returnToSubjectHub = returnToSubjectHub;
window.setStarredVaultTopicFilter = setStarredVaultTopicFilter;
window.launchSubjectMistakeMode = launchSubjectMistakeMode;
window.launchStarredBankMode = launchStarredBankMode;
