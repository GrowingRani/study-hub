import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import {
  getNormalizedCorrectAnswerId,
  parseQuestionOptions,
  getLocalDateString,
  getAttemptLocalDate,
  shuffleArray,
  isSunday,
  escapeHtmlText
} from "./utils.js";
import { checkIconSvg, threeDotsSvg, getSearchIconSvg, getModeSvg } from "./icons.js";
import { state, actions } from "./state.js";
import { fetchUserQuestionFlags } from "./profile-audit.js";
import { hydrateLocalNotesFromCache, fetchUserQuestionNotes } from "./notes.js";
import { mountExamSession, launchAssessment } from "./exam.js";
import { launchPracticeMode, setPracticeMode } from "./practice.js";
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
import { enableLibrarySelectionMode } from "./library.js";
import {
  getPlaylistAddBtnHtml,
  getPlaylistVisualTheme,
  fetchPlaylistsAndCheckRollover
} from "./playlists.js";

// ==========================================================================
// HOME EXECUTION DECK, BAROMETER, SHELVES, BOOSTER & PLAYLIST STAGE
// ==========================================================================
const MAX_RECENT_HISTORY = 12;

let alertEngineStarted = false;
let isRenderingPlaylists = false;
let pendingPlaylistRender = false;
let animateNextMobileStageEntry = false;
let ytPlaylistFilter = "all";
let cachedBoosterKey = "";

// ==========================================================================
// 1. 5 PM TOMORROW QUEUE ALERT ENGINE
// ==========================================================================
function start5PMEngine() {
  if (alertEngineStarted) return;
  alertEngineStarted = true;
  setInterval(() => {
    if (!state.currentCandidate) return;
    const d = new Date();
    const dateStr = d.toDateString();
    if (d.getDay() === 6) return;

    if (d.getHours() === 17 && !appStorage.get("5pm_alert_" + dateStr)) {
      const tomLoad = parseInt(appStorage.get("tomorrow_load_" + state.currentCandidate.roll_number, "0"));
      const tomList = actions.getSystemPlaylist("Tomorrow");
      const openTomorrowStaging = tomList ? () => enableLibrarySelectionMode(tomList.id, "Tomorrow") : null;

      if (tomLoad === 0) {
        actions.showAppNoticeModal(
          "Tomorrow's Queue",
          "Target Queue Empty",
          "Tomorrow's Playlist has no sets staged. Add sets before you sleep to maintain your Century Streak!",
          "⏳",
          "Stage Sets",
          openTomorrowStaging
        );
      } else if (tomLoad < 100) {
        actions.showAppNoticeModal(
          "Tomorrow's Queue",
          "Target Load Incomplete",
          `Tomorrow has only ${tomLoad} questions staged (Target is 100). Add more sets!`,
          "⚠️",
          "Add More Sets",
          openTomorrowStaging
        );
      } else {
        actions.showAppNoticeModal(
          "Tomorrow's Queue",
          "Target Locked",
          `Tomorrow's payload is locked & ready (${tomLoad} Questions).`,
          "🎯",
          "View Queue",
          () => {
            actions.switchView("viewDashboard");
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
// 2. DAILY MILESTONE BAROMETER & SHELVES (PINNED + RECENTLY VIEWED)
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

function getMilestoneTelemetryHtml(
  attemptedCount = 0,
  masteredCount = 0,
  isSundayMode = false,
  isSundayHit = false,
  poolTotal = 0
) {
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
        <span class="telemetry-pill pill-tier-crucible">${isSundayHit ? svgShield : svgFlag} ${isSundayHit ? "CONQUERED" : "CRUCIBLE"}</span>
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
    const rightContent =
      mastered > 0 ? `${svgCheck} ${mastered} MAST (+${surplus})` : `${svgFlag} +${surplus} SURPLUS`;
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

export function toggleMilestoneVisibility() {
  const card = document.getElementById("dailyMilestoneCard");
  if (!card) return;

  const isCollapsed = card.classList.toggle("milestone-collapsed");
  appStorage.set("milestone_collapsed", isCollapsed ? "true" : "false");
}

function getRecentHistoryList() {
  const roll = state.currentCandidate?.roll_number;
  if (!roll) return [];
  const raw = appStorage.getJSON("recent_history_" + roll, []);
  if (!Array.isArray(raw)) return [];
  if (state.catalogData.length > 0) {
    return raw.filter((item) => state.catalogMap.has(String(item.test_id)));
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

export function recordSetHistory(testId, mode = "read") {
  const roll = state.currentCandidate?.roll_number;
  const numId = Number(testId);
  if (!roll || !numId || numId <= 0) return;

  let normMode = String(mode || "read").toLowerCase();
  if (normMode === "flashcard") normMode = "flashcards";
  if (!["read", "quiz", "flashcards", "exam"].includes(normMode)) normMode = "read";

  const key = "recent_history_" + roll;
  const existing = appStorage.getJSON(key, []);
  const filtered = (Array.isArray(existing) ? existing : []).filter((item) => String(item.test_id) !== String(numId));
  filtered.unshift({ test_id: numId, mode: normMode, timestamp: Date.now() });

  appStorage.setJSON(key, filtered.slice(0, MAX_RECENT_HISTORY));
  renderRecentHistoryShelf();
}

export function resumeFromHistory(testId, mode = "read") {
  const numId = Number(testId) || testId;
  if (mode === "exam") {
    launchAssessment(numId);
  } else {
    launchPracticeMode(numId, mode);
  }
}

export function removeRecentHistoryItem(event, testId) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const roll = state.currentCandidate?.roll_number;
  if (!roll) return;

  const key = "recent_history_" + roll;
  const prevList = appStorage.getJSON(key, []);
  const nextList = prevList.filter((item) => String(item.test_id) !== String(testId));
  appStorage.setJSON(key, nextList);
  renderRecentHistoryShelf();

  actions.showSelectionToast("Removed from history", () => {
    appStorage.setJSON(key, prevList);
    renderRecentHistoryShelf();
    actions.showSelectionToast("History item restored");
  });
}

export function clearAllRecentHistory() {
  const roll = state.currentCandidate?.roll_number;
  if (!roll) return;

  const key = "recent_history_" + roll;
  const prevList = appStorage.getJSON(key, []);
  if (!prevList.length) return;

  appStorage.setJSON(key, []);
  renderRecentHistoryShelf();

  actions.showSelectionToast("Recent history cleared", () => {
    appStorage.setJSON(key, prevList);
    renderRecentHistoryShelf();
    actions.showSelectionToast("Recent history restored");
  });
}

export function renderPinnedSubtopicsShelf() {
  const milestoneCard = document.getElementById("dailyMilestoneCard");
  if (!milestoneCard) return;

  let section = document.getElementById("pinnedSubtopicsSection");
  if (!section) {
    section = document.createElement("section");
    section.id = "pinnedSubtopicsSection";
    section.className = "pinned-focus-section";
    milestoneCard.insertAdjacentElement("afterend", section);
  }

  const keys = state.pinnedState.subtopics || [];
  if (!keys.length || !state.catalogData.length) {
    section.style.display = "none";
    section.innerHTML = "";
    return;
  }

  const chipsHtml = keys
    .map((key) => {
      const sepIdx = key.indexOf("::");
      if (sepIdx === -1) return "";
      const subName = key.slice(0, sepIdx).trim();
      const topicName = key.slice(sepIdx + 2).trim();
      const sets = state.catalogByTopicMap.get(`${subName.toLowerCase()}::${topicName.toLowerCase()}`) || [];

      if (!sets.length) return "";

      let mastered = 0;
      sets.forEach((s) => {
        if (actions.getSetScoreMeta(s.test_id).status === "mastered") mastered++;
      });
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
    })
    .join("");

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

export function renderRecentHistoryShelf() {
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
  if (!list.length || !state.catalogData.length) {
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

  const cardsHtml = list
    .map((item) => {
      const meta = actions.getSetScoreMeta(item.test_id);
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
    })
    .join("");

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

// ==========================================================================
// 3. DASHBOARD MOUNT & MASTERY BOOSTER / SUNDAY CRUCIBLE
// ==========================================================================
function renderHomeDeckSkeleton() {
  const deckContainer = document.querySelector("#viewDashboard .mission-deck-container");
  if (!deckContainer) return;

  const railRows = Array.from(
    { length: 4 },
    () => `
    <div class="home-skel-folder">
      <div class="home-skel-thumb skeleton-shimmer"></div>
      <div class="matrix-skel-lines">
        <div class="matrix-skel-bar w-65 skeleton-shimmer"></div>
        <div class="matrix-skel-bar w-40 h-xs skeleton-shimmer"></div>
      </div>
    </div>
  `
  ).join("");

  const stageCards = Array.from(
    { length: 6 },
    () => `
    <div class="home-skel-card">
      <div class="matrix-skel-bar w-75 skeleton-shimmer"></div>
      <div class="matrix-skel-bar w-45 h-xs skeleton-shimmer"></div>
      <div class="matrix-skel-footer">
        <div class="matrix-skel-bar w-40 h-xs skeleton-shimmer"></div>
        <div class="matrix-skel-bar w-25 h-xs skeleton-shimmer"></div>
      </div>
    </div>
  `
  ).join("");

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

export async function mountDashboard() {
  const cName = document.getElementById("dashCandidateName");
  if (cName) cName.innerText = state.currentCandidate?.full_name || "Candidate";
  const rollEl = document.getElementById("dashCandidateRoll");
  if (rollEl) rollEl.innerText = "ROLL: " + (state.currentCandidate?.roll_number || "---");

  const roll = state.currentCandidate?.roll_number;
  if (roll) {
    const todayStr = getLocalDateString();
    const cachedPerf = appStorage.getJSON("cache_daily_perf_" + roll, null);
    if (cachedPerf && cachedPerf.target_date === todayStr) {
      state.dailyPerf = cachedPerf;
    } else if (cachedPerf) {
      const streakCarry = cachedPerf.is_century_hit ? cachedPerf.streak_count || 0 : 0;
      state.dailyPerf = {
        student_roll: roll,
        target_date: todayStr,
        total_questions_attempted: 0,
        total_correct: 0,
        is_century_hit: false,
        streak_count: streakCarry,
        id: null
      };
    }
    actions.loadCandidatePinnedState();
    state.userPlaylists = appStorage.getJSON("cache_playlists_" + roll, state.userPlaylists);
    state.userPlaylistItems = appStorage.getJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
    state.userStarredQuestions = appStorage.getJSON("cache_starred_questions_" + roll, state.userStarredQuestions);
    state.userStarredQuestionIdSet = new Set((state.userStarredQuestions || []).map((s) => String(s.question_id)));
    hydrateLocalNotesFromCache(roll);
    state.userAttemptHistory = appStorage.getJSON("cache_attempt_history_" + roll, state.userAttemptHistory);
    state.catalogData = appStorage.getJSON("cache_catalog_data", state.catalogData);
    actions.rebuildDataIndexes();
  }

  const isSun = isSunday();
  document.body.classList.toggle("sunday-mode", isSun);

  const pTag = document.querySelector("#viewDashboard .portal-tag");
  const pSub = document.querySelector("#viewDashboard .portal-sub");
  if (pTag) pTag.innerText = isSun ? "REVISION PROTOCOL" : "HOME";
  if (pSub) pSub.innerText = isSun ? "Sunday Crucible Deck" : "Execution Deck";

  const cIcon = document.getElementById("centuryIcon");
  const cTitle = document.getElementById("centuryTitleText");
  const cSub = document.getElementById("centurySubtitleText");
  const cMeter = document.getElementById("centuryLoadText");

  const cachedCount = state.dailyPerf?.total_questions_attempted || 0;
  const cachedCorrect = state.dailyPerf?.total_correct || 0;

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

  const isOverdriveInit = !isSun && cachedCount >= 100;
  const attFillInit = document.getElementById("centuryAttemptedFill");
  const masFillInit = document.getElementById("centuryMasteredFill");
  const trackInit = attFillInit?.parentElement || document.querySelector(".multi-tier-track");
  const savedSunPoolInit =
    isSun && roll ? appStorage.getJSON(`daily_booster_pool_${roll}_${getLocalDateString()}`, []) : [];
  const sunPoolTotalInit = savedSunPoolInit.length;

  if (attFillInit && masFillInit) {
    if (isSun) {
      const sunAttPct = sunPoolTotalInit > 0 ? Math.min(100, Math.round((cachedCount / sunPoolTotalInit) * 100)) : 0;
      const sunMasPct =
        sunPoolTotalInit > 0 ? Math.min(sunAttPct, Math.round((cachedCorrect / sunPoolTotalInit) * 100)) : 0;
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

  const beaconSlot = document.getElementById("milestoneBeaconSlot");
  if (beaconSlot) {
    beaconSlot.innerHTML = getMilestoneBeaconHtml(cachedCount);
  }

  if (cMeter) {
    cMeter.innerHTML = getMilestoneTelemetryHtml(
      cachedCount,
      state.dailyPerf?.total_correct || 0,
      isSun,
      state.dailyPerf?.is_century_hit,
      sunPoolTotalInit
    );
  }

  actions.updateHeaderBadges();
  const isCollapsedSaved = appStorage.get("milestone_collapsed") === "true";
  document.getElementById("dailyMilestoneCard")?.classList.toggle("milestone-collapsed", isCollapsedSaved);

  actions.renderViewDOM("viewDashboard");

  renderPinnedSubtopicsShelf();
  renderRecentHistoryShelf();
  if (state.catalogData.length > 0 && state.userPlaylists.length > 0) {
    renderHomePlaylists();
  } else {
    renderHomeDeckSkeleton();
  }

  if (!history.state || history.state.page !== "dashboard") {
    history.pushState({ page: "dashboard", view: "viewDashboard" }, "", "#viewDashboard");
  }

  await Promise.allSettled([
    fetchPlaylistsAndCheckRollover(),
    actions.fetchWeakQuestions(),
    actions.fetchTestCatalog(),
    fetchUserQuestionFlags(),
    actions.fetchUserStarredQuestions(),
    fetchUserQuestionNotes()
  ]);

  renderPinnedSubtopicsShelf();
  renderRecentHistoryShelf();
  await renderHomePlaylists();

  actions.fetchStudentAnalytics(true);
  start5PMEngine();
}

export async function compileMasteryBoosterPool(maxLimit = 25) {
  const isSun = isSunday();
  const roll = state.currentCandidate?.roll_number;
  if (!roll) return [];

  const todayStr = getLocalDateString();
  const dailyCacheKey = `daily_booster_pool_${roll}_${todayStr}`;

  if (cachedBoosterKey === dailyCacheKey && Array.isArray(state.cachedBoosterPool) && state.cachedBoosterPool.length > 0) {
    return state.cachedBoosterPool.slice(0, maxLimit);
  }

  const lockedDailyPool = appStorage.getJSON(dailyCacheKey, null);
  if (Array.isArray(lockedDailyPool) && lockedDailyPool.length > 0) {
    state.cachedBoosterPool = lockedDailyPool;
    cachedBoosterKey = dailyCacheKey;
    return lockedDailyPool.slice(0, maxLimit);
  }

  try {
    const { data: poolRows, error: rpcErr } = await supabaseClient.rpc("get_daily_booster_pool", {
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

      state.cachedBoosterPool = result;
      cachedBoosterKey = dailyCacheKey;

      try {
        const prefix = `daily_booster_pool_${roll}_`;
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith(prefix) && k !== dailyCacheKey) localStorage.removeItem(k);
        });
        Object.keys(localStorage).forEach((k) => {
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

export async function launchBoosterMode(mode = "exam") {
  const isSun = isSunday();
  const todayStr = getLocalDateString();
  const isBoosterAttempted = state.userAttemptHistory.some(
    (a) => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr
  );

  let boosterQuestions = await compileMasteryBoosterPool(isSun ? 100 : 25);
  if (!boosterQuestions.length) {
    return actions.showAppNoticeModal(
      "Notice",
      "No Pending Reviews",
      "You have no pending mistakes or review questions right now.",
      "⚪",
      "Dismiss"
    );
  }

  const sunReqThreshold = isSun ? Math.min(50, Math.ceil(boosterQuestions.length * 0.7)) : 0;
  const sunBestAtt = isSun
    ? state.userAttemptHistory
        .filter((a) => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr)
        .reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0)
    : 0;
  const isQuotaCompleted = isSun
    ? Boolean(state.dailyPerf?.is_century_hit || (sunReqThreshold > 0 && sunBestAtt >= sunReqThreshold))
    : isBoosterAttempted;

  if (mode === "exam" && isQuotaCompleted) {
    return actions.showAppNoticeModal(
      "Exam Mode Locked",
      isSun ? "Crucible Conquered" : "Completed for Today",
      isSun
        ? "You have already conquered today's Sunday Crucible Exam! You can continue practicing in Quiz, Flashcard, or Read mode."
        : "You have already completed today's official Booster Exam session. You can continue practicing in Quiz, Flashcard, or Read mode!",
      "🛡️",
      "Dismiss"
    );
  }

  if (state.isShuffleEnabled) {
    boosterQuestions = shuffleArray(boosterQuestions);
    boosterQuestions.forEach((q, idx) => {
      q.qNum = idx + 1;
    });
  }

  const qCount = boosterQuestions.length;

  if (mode === "exam") {
    const boosterDuration = isSun
      ? Math.min(60, Math.max(15, Math.ceil(qCount * 0.6)))
      : Math.max(3, Math.ceil(qCount * 0.6));

    mountExamSession(
      {
        id: -1,
        title: isSun ? "Sunday Crucible Exam" : "Bonus Mastery Booster",
        subject: isSun ? "Sunday Crucible" : "Bonus Booster",
        total_duration_minutes: boosterDuration
      },
      boosterQuestions,
      isSun ? "Comprehensive Weekly Review" : "Active Review"
    );
  } else {
    state.currentPracticeContext = { type: "booster" };
    state.practiceQuestions = boosterQuestions;
    const tEl = document.getElementById("practiceSetTitle");
    const subEl = document.getElementById("practiceMetaSub");
    const boosterTitle = isSun ? "Sunday Crucible" : "Bonus Mastery Booster";

    if (tEl) {
      tEl.innerText = boosterTitle;
      tEl.title = boosterTitle;
    }
    if (subEl) {
      subEl.innerText = `${isSun ? "Weekly Review" : "Mistakes & Recall"} • ${qCount} Questions`;
    }

    actions.switchView("viewPractice", true);
    setPracticeMode(mode);
  }
}

// ==========================================================================
// 4. HOME DECK RENDERING & MOBILE PLAYLIST STAGE NAVIGATION
// ==========================================================================
function renderStageSetCardHtml(item, pName, isStagingQueue = false, isTodayChecklist = false) {
  return buildCatalogSetCardHtml(item.test_id, {
    fallbackSubject: "GEN",
    isRollover: Boolean(item.is_rollover),
    playlistContext: { id: item.playlist_id, name: pName },
    isStagingQueue,
    isTodayChecklist
  });
}

function buildDashboardStageGridHtml(activePl) {
  if (!activePl) return "";
  const vis = getPlaylistVisualTheme(activePl.playlist_name);
  const isToday = vis.category === "execution";
  const isStaging = vis.category === "staging";
  const items = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(activePl.id));
  const ordered = orderStageItems(items, isToday, state.ytStageFilter, state.ytStageSort);

  let setsHtml = "";
  if (isToday && state.ytStageFilter === "all" && items.length > 0) {
    const pendingItems = ordered.filter((i) => !actions.isSetAttemptedToday(i.test_id));
    const doneItems = ordered.filter((i) => actions.isSetAttemptedToday(i.test_id));

    const pendingHtml =
      pendingItems.length > 0
        ? pendingItems.map((i) => renderStageSetCardHtml(i, activePl.playlist_name, isStaging, true)).join("")
        : `<div class="yt-today-all-done-banner">🎉 All ${doneItems.length} ${doneItems.length === 1 ? "set" : "sets"} in Today's Payload completed!</div>`;

    const doneSectionHtml =
      doneItems.length > 0
        ? `
      <div id="ytTodayDoneGroup" class="yt-completed-group ${state.isTodayCompletedCollapsed ? "is-collapsed" : ""}">
        <button type="button" class="yt-completed-divider" onclick="toggleTodayCompletedGroup()" aria-expanded="${!state.isTodayCompletedCollapsed}">
          <span class="yt-completed-divider-left">
            <span class="yt-completed-check-dot">${checkIconSvg}</span>
            <span class="yt-completed-divider-title">Completed Today</span>
            <span class="yt-completed-divider-count" id="ytTodayDoneCount">${doneItems.length}</span>
          </span>
          <svg class="yt-completed-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </button>
        <div class="yt-completed-grid">
          ${doneItems.map((i) => renderStageSetCardHtml(i, activePl.playlist_name, isStaging, true)).join("")}
        </div>
      </div>
    `
        : "";

    setsHtml = `${pendingHtml}${doneSectionHtml}`;
  } else {
    const emptyText =
      isToday && state.ytStageFilter === "pending"
        ? "🎉 All sets in Today's Payload are completed!"
        : "No sets match this filter.";
    setsHtml =
      ordered.length > 0
        ? ordered.map((i) => renderStageSetCardHtml(i, activePl.playlist_name, isStaging, isToday)).join("")
        : `<div style="text-align:center; padding:28px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;">${items.length > 0 ? emptyText : `No sets in "${vis.label}" yet. Tap <strong>+</strong> to stage sets from Library.`}</div>`;
  }

  return `${setsHtml}${getPlaylistAddBtnHtml(activePl.id, activePl.playlist_name)}`;
}

export function updateDashboardStageInPlace() {
  const stageEl = document.querySelector("#viewDashboard .yt-playlist-stage");
  const gridEl = stageEl?.querySelector(".yt-stage-grid");
  const activePl = state.userPlaylists.find((p) => String(p.id) === String(state.activeDashboardPlaylistId));
  if (!stageEl || !gridEl || !activePl) return false;

  syncStageFilterControlsUI(stageEl, state.ytStageFilter, state.ytStageSort);
  gridEl.innerHTML = buildDashboardStageGridHtml(activePl);
  if (state.ytStageSearchQuery) filterYtStageSets(state.ytStageSearchQuery);
  return true;
}

export async function renderHomePlaylists() {
  if (isRenderingPlaylists) {
    pendingPlaylistRender = true;
    return;
  }
  isRenderingPlaylists = true;

  try {
    const deckContainer = document.querySelector("#viewDashboard .mission-deck-container");
    if (!deckContainer) return;
    if (!deckContainer.children.length) renderHomeDeckSkeleton();

    const isSun = isSunday();
    const todayStr = getLocalDateString();
    const boosterAttemptedToday = state.userAttemptHistory.some(
      (a) => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr
    );
    const boosterLimit = isSun ? 100 : 25;
    const boosterQuestions = await compileMasteryBoosterPool(boosterLimit);
    const qCount = boosterQuestions.length;
    const stripTitle = isSun ? "Sunday Crucible Exam" : "Bonus Mastery Booster";

    const sundayTargetQ = isSun ? (qCount > 0 ? Math.min(50, Math.ceil(qCount * 0.7)) : 0) : 100;
    const sunBestPre = isSun
      ? state.userAttemptHistory
          .filter((a) => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr)
          .reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0)
      : 0;
    const isTileCompleted = isSun
      ? Boolean(state.dailyPerf?.is_century_hit || (sundayTargetQ > 0 && sunBestPre >= sundayTargetQ))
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
      const mistakeCount = boosterQuestions.filter((q) => q.isMistake).length;
      const recallCount = qCount - mistakeCount;
      const subText =
        isSun && sunBestPre > 0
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

    let tomorrowLoad = 0;
    const tomorrowList = actions.getSystemPlaylist("Tomorrow");
    if (tomorrowList) {
      state.userPlaylistItems
        .filter((pi) => String(pi.playlist_id) === String(tomorrowList.id))
        .forEach((i) => {
          const c = state.catalogMap.get(String(i.test_id));
          tomorrowLoad += c ? c.total_questions || 10 : 10;
        });
    }

    const orderedPlaylists = [
      ...["Today", "Tomorrow", "This Week", "Starred Sets"].map((n) => actions.getSystemPlaylist(n)).filter(Boolean),
      ...state.userPlaylists.filter((p) => !["Today", "Tomorrow", "This Week", "Starred Sets"].includes(p.playlist_name))
    ];

    if (!orderedPlaylists.some((p) => String(p.id) === String(state.activeDashboardPlaylistId))) {
      state.activeDashboardPlaylistId = orderedPlaylists[0] ? String(orderedPlaylists[0].id) : null;
    }

    const visibleRailPlaylists = orderedPlaylists.filter((p) => {
      const isSys = ["Today", "Tomorrow", "This Week", "Starred Sets"].includes(p.playlist_name);
      if (ytPlaylistFilter === "queues") return isSys;
      if (ytPlaylistFilter === "custom") return !isSys;
      return true;
    });

    const totalCrossStarred = (state.userStarredQuestions || []).length;
    const crossStarredSubjectsCount = new Set(
      (state.userStarredQuestions || []).map((s) => (s.subject || "General Studies").trim())
    ).size;
    const crossStarredChunksCount = Math.max(1, Math.ceil(totalCrossStarred / 25));
    const crossStarredStripHtml =
      totalCrossStarred > 0
        ? `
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
    `
        : "";

    const folderRowsHtml = visibleRailPlaylists
      .map((pl) => {
        const items = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(pl.id));
        const isToday = pl.playlist_name === "Today";
        let totalQs = 0;
        let todayDoneCnt = 0;
        items.forEach((i) => {
          const c = state.catalogMap.get(String(i.test_id));
          totalQs += c ? c.total_questions || 10 : 10;
          if (isToday && actions.isSetAttemptedToday(i.test_id)) todayDoneCnt++;
        });
        const vis = getPlaylistVisualTheme(pl.playlist_name);
        const isActive = String(pl.id) === String(state.activeDashboardPlaylistId);
        const isSys = Boolean(
          pl.is_system_playlist || ["Today", "Tomorrow", "This Week", "Starred Sets"].includes(pl.playlist_name)
        );
        const dueRocketSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:-1.5px; margin-right:2px;"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"></path><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"></path><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"></path><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"></path></svg>`;
        const boosterBadge =
          isToday && !isTileCompleted && qCount > 0 ? ` • <span class="yt-folder-alert">${dueRocketSvg}${qCount} Due</span>` : "";
        const starredQsTag = pl.playlist_name === "Starred Sets" && totalCrossStarred > 0 ? ` • ⭐ ${totalCrossStarred} Qs` : "";
        const railSummary =
          isToday && items.length > 0 ? `${todayDoneCnt}/${items.length} Done • ${totalQs} Qs` : `${items.length} Sets • ${totalQs} Qs`;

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
      })
      .join("");

    const activePl =
      orderedPlaylists.find((p) => String(p.id) === String(state.activeDashboardPlaylistId)) || orderedPlaylists[0];
    let stageHtml = "";
    if (activePl) {
      const vis = getPlaylistVisualTheme(activePl.playlist_name);
      const isSys = Boolean(
        activePl.is_system_playlist || ["Today", "Tomorrow", "This Week", "Starred Sets"].includes(activePl.playlist_name)
      );
      const isToday = vis.category === "execution";
      const items = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(activePl.id));
      let stageQs = 0;
      let unattCnt = 0,
        revCnt = 0,
        mastCnt = 0;
      let doneTodayCnt = 0,
        pendingTodayCnt = 0;
      items.forEach((i) => {
        const m = actions.getSetScoreMeta(i.test_id);
        stageQs += m.qCount;
        if (isToday) {
          if (actions.isSetAttemptedToday(i.test_id)) doneTodayCnt++;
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
        isOpen: state.isYtStageSearchOpen,
        wrapId: "ytStageSearchWrap",
        inputId: "ytStageSearchInput",
        openBtnId: "btnYtStageSearchOpen",
        placeholder: `Search in ${vis.label}...`,
        query: state.ytStageSearchQuery,
        backOnclick: "closeMobilePlaylistStage()",
        backTitle: "Back to Playlists",
        oninputFn: "filterYtStageSets",
        closeOnclick: "toggleYtStageSearch(false)",
        openOnclick: "toggleYtStageSearch(true)",
        extraRightHtml: `<button type="button" class="btn-playlist-dots" onclick="openPlaylistActionMenu(event, '${activePl.id}', '${pNameEsc}', ${isSys})" title="Playlist Options">${threeDotsSvg}</button>`
      });

      const stageFilterBarHtml = buildStageFilterBarHtml({
        scope: "dashboard",
        sortKey: state.ytStageSort,
        filterKey: state.ytStageFilter,
        filterFnName: "setYtStageFilter",
        counts: isToday
          ? { all: items.length, pending: pendingTodayCnt, doneToday: doneTodayCnt }
          : { all: items.length, unattempted: unattCnt, revise: revCnt, mastered: mastCnt },
        isTodayChecklist: isToday,
        searchQuery: state.ytStageSearchQuery,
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
      } else if (activePl.playlist_name === "Tomorrow") {
        const isReady = stageQs >= 100;
        const badgeText = isReady ? `🎯 100-Q Target Locked` : `⏳ ${Math.max(0, 100 - stageQs)} Qs needed for 100-Q target`;
        heroTelemetryHtml = `
          <div class="yt-hero-telemetry-row">
            <span class="yt-hero-status-pill ${isReady ? "pill-ready" : "pill-warn"}">${badgeText}</span>
          </div>
        `;
      } else if (activePl.playlist_name === "This Week") {
        const rolloverCnt = items.filter((i) => i.is_rollover).length;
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
        ${isToday ? boosterStripHtml : activePl.playlist_name === "Starred Sets" ? crossStarredStripHtml : ""}
        <div class="yt-stage-grid sets-card-grid">
          ${buildDashboardStageGridHtml(activePl)}
        </div>
      `;
    }

    const prevRailScroll = deckContainer.querySelector(".yt-playlists-rail .yt-folder-list")?.scrollTop || 0;
    const isMobileStageNow = state.isMobilePlaylistStageOpen && window.innerWidth <= 768;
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

    if (state.ytStageSearchQuery) filterYtStageSets(state.ytStageSearchQuery);

    // 🎯 DECOUPLED CENTURY BAROMETER TELEMETRY
    const actualAttemptedCount = state.dailyPerf?.total_questions_attempted || 0;
    const todayAttempts = state.userAttemptHistory.filter(
      (a) =>
        getAttemptLocalDate(a.attempt_date) === todayStr &&
        (Number(a.test_id) > 0 || Number(a.test_id) === -6 || (Number(a.test_id) === -1 && isSun))
    );

    const uniqueMasteredSets = new Map();
    let customMockMasteredToday = 0;
    todayAttempts.forEach((a) => {
      const tid = Number(a.test_id);
      let qc = 10;
      if (tid > 0) {
        const c = state.catalogMap.get(String(tid));
        qc = c ? c.total_questions || 10 : 10;
      } else {
        qc = (a.total_correct || 0) + (a.total_incorrect || 0) || 100;
      }

      let masteredThisRun = 0;
      if (parseFloat(a.score) >= qc * 2) masteredThisRun = qc;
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

    const todayMasteredQ =
      Array.from(uniqueMasteredSets.values()).reduce((sum, q) => sum + q, 0) + customMockMasteredToday;
    const sundayCrucibleAtts = todayAttempts.filter((a) => Number(a.test_id) === -1);
    const crucibleAttemptedQ = sundayCrucibleAtts.reduce(
      (max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)),
      0
    );
    const crucibleCorrectQ = sundayCrucibleAtts.reduce((max, a) => Math.max(max, a.total_correct || 0), 0);
    const isSunHit = isSun && (state.dailyPerf.is_century_hit || (sundayTargetQ > 0 && crucibleAttemptedQ >= sundayTargetQ));
    const isOverdrive = !isSun && actualAttemptedCount >= 100;

    let attPct = 0;
    let masPct = 0;

    if (isSun) {
      if (qCount > 0) {
        attPct = Math.min(100, Math.round((crucibleAttemptedQ / qCount) * 100));
        masPct = Math.min(attPct, Math.round((crucibleCorrectQ / qCount) * 100));
      }
    } else if (actualAttemptedCount >= 100) {
      attPct = 100;
      masPct = actualAttemptedCount > 0 ? Math.min(100, Math.round((todayMasteredQ / actualAttemptedCount) * 100)) : 0;
    } else {
      attPct = Math.min(100, Math.round((actualAttemptedCount / 100) * 100));
      masPct = Math.min(attPct, Math.round((todayMasteredQ / 100) * 100));
    }

    const attFill = document.getElementById("centuryAttemptedFill");
    const masFill = document.getElementById("centuryMasteredFill");
    const meterText = document.getElementById("centuryLoadText");
    const subText = document.getElementById("centurySubtitleText");
    const trackElement = attFill?.parentElement || document.querySelector(".multi-tier-track");

    if (attFill) attFill.style.width = attPct + "%";
    if (masFill) masFill.style.width = masPct + "%";

    if (subText) {
      if (isSun) {
        subText.innerText =
          qCount > 0 ? `Pool: ${qCount} Qs • Streak Target: ${sundayTargetQ} Qs` : "Weekly Review & Mastery Crucible";
      } else if (actualAttemptedCount >= 100) {
        subText.innerText = `Scale: Total Attempted (${actualAttemptedCount} Qs) • Overdrive Active`;
      } else {
        subText.innerText = "100-Question Target & Precision Barometer";
      }
    }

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
          ${isSunHit ? `<span class="tier-legend-item" style="color:var(--warning-dark); font-family:var(--font-mono); font-weight:800;">👑 Target Met</span>` : ""}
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

      let targetMarker = trackElement.querySelector(".sunday-target-marker");
      const markerPct = isSun && qCount > 0 ? Math.min(100, Math.round((sundayTargetQ / qCount) * 100)) : 0;
      if (isSun && markerPct > 0 && markerPct < 100) {
        if (!targetMarker) {
          targetMarker = document.createElement("div");
          targetMarker.className = "sunday-target-marker";
          trackElement.appendChild(targetMarker);
        }
        targetMarker.title = `Streak Target: ${sundayTargetQ} Qs`;
        targetMarker.style.cssText = `position:absolute; top:-2px; bottom:-2px; left:${markerPct}%; width:2px; background:${isSunHit ? "#15803d" : "#b45309"}; box-shadow:0 0 0 1px rgba(255,255,255,0.85); z-index:4; pointer-events:none; border-radius:2px; transform:translateX(-50%);`;
      } else if (targetMarker) {
        targetMarker.remove();
      }
    }

    const beaconSlot = document.getElementById("milestoneBeaconSlot");
    if (beaconSlot) {
      const beaconScore = isSun ? (isSunHit ? Math.max(100, actualAttemptedCount) : 0) : actualAttemptedCount;
      beaconSlot.innerHTML = getMilestoneBeaconHtml(beaconScore);
    }

    if (meterText) {
      meterText.innerHTML = isSun
        ? getMilestoneTelemetryHtml(crucibleAttemptedQ, crucibleCorrectQ, true, isSunHit, qCount)
        : getMilestoneTelemetryHtml(actualAttemptedCount, todayMasteredQ, false, false, 0);
    }

    if (state.currentCandidate?.roll_number) {
      appStorage.set("tomorrow_load_" + state.currentCandidate.roll_number, tomorrowLoad);
    }
  } finally {
    isRenderingPlaylists = false;
    if (pendingPlaylistRender) {
      pendingPlaylistRender = false;
      renderHomePlaylists();
    }
  }
}

export function autoExpandPlaylistCard(pName) {
  if (!pName) return false;
  const nameClean = pName.trim().toLowerCase();
  const matched = state.userPlaylists.find((p) => (p.playlist_name || "").trim().toLowerCase() === nameClean);
  if (!matched) return false;
  if (window.innerWidth <= 768) {
    openMobilePlaylistStage(matched.id, true);
  } else {
    state.activeDashboardPlaylistId = String(matched.id);
    renderHomePlaylists();
  }
  return true;
}

export function setYtPlaylistFilter(filterKey) {
  ytPlaylistFilter = filterKey || "all";
  renderHomePlaylists();
}

export function setYtStageFilter(filterKey) {
  const next = filterKey || "all";
  if (state.ytStageFilter === next) return;
  state.ytStageFilter = next;
  if (!updateDashboardStageInPlace()) renderHomePlaylists();
}

export function toggleTodayCompletedGroup() {
  state.isTodayCompletedCollapsed = !state.isTodayCompletedCollapsed;
  appStorage.set("today_completed_collapsed", state.isTodayCompletedCollapsed ? "true" : "false");
  const group = document.getElementById("ytTodayDoneGroup");
  if (group) {
    group.classList.toggle("is-collapsed", state.isTodayCompletedCollapsed);
    const btn = group.querySelector(".yt-completed-divider");
    if (btn) btn.setAttribute("aria-expanded", String(!state.isTodayCompletedCollapsed));
  }
}

export const toggleYtStageSearch = (openState) => toggleStageSearchByScope("dashboard", openState);
export const clearDeskYtStageSearch = () => clearDeskStageSearchByScope("dashboard");
export const filterYtStageSets = (rawQuery) => filterStageSetsByScope("dashboard", rawQuery);

export function selectDashboardPlaylist(pId) {
  const isSame = String(state.activeDashboardPlaylistId) === String(pId);
  if (isSame && window.innerWidth > 768) return;
  if (!isSame) {
    state.ytStageFilter = "all";
    state.ytStageSort = "default";
    state.ytStageSearchQuery = "";
    state.isYtStageSearchOpen = false;
  }
  state.activeDashboardPlaylistId = String(pId);
  if (window.innerWidth <= 768) {
    openMobilePlaylistStage(pId, true);
  } else {
    renderHomePlaylists();
  }
}

export function openMobilePlaylistStage(pId, pushHistory = true) {
  if (String(state.activeDashboardPlaylistId) !== String(pId)) {
    state.ytStageFilter = "all";
    state.ytStageSort = "default";
    state.ytStageSearchQuery = "";
    state.isYtStageSearchOpen = false;
  }
  state.activeDashboardPlaylistId = String(pId);
  state.isMobilePlaylistStageOpen = true;
  animateNextMobileStageEntry = true;
  document.body.classList.add("mobile-playlist-active");
  renderHomePlaylists();

  const deck = document.querySelector("#viewDashboard .mission-deck-container");
  if (deck) deck.classList.add("mobile-stage-open");
  window.scrollTo({ top: 0, behavior: "instant" });
  if (pushHistory) {
    history.pushState(
      { page: "playlist-detail", view: "viewDashboard", playlistId: String(pId) },
      "",
      "#playlist_" + encodeURIComponent(String(pId))
    );
  }
}

export function closeMobilePlaylistStage(fromPopState = false) {
  if (!fromPopState && history.state?.page === "playlist-detail") {
    return history.back();
  }
  state.isMobilePlaylistStageOpen = false;
  state.ytStageSearchQuery = "";
  state.isYtStageSearchOpen = false;
  document.body.classList.remove("mobile-playlist-active");
  const deck = document.querySelector("#viewDashboard .mission-deck-container");
  if (deck) deck.classList.remove("mobile-stage-open");
  renderHomePlaylists();
}

export function startNextInPlaylist(pId) {
  const pl = state.userPlaylists.find((p) => String(p.id) === String(pId));
  if (!pl) return;
  const items = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(pId));
  if (!items.length) {
    return enableLibrarySelectionMode(pl.id, pl.playlist_name);
  }
  const isTodayPl = pl.playlist_name === "Today";
  const filteredPool = orderStageItems(items, isTodayPl, state.ytStageFilter, state.ytStageSort);
  const pool = filteredPool.length ? filteredPool : orderStageItems(items, isTodayPl, "all", state.ytStageSort);
  const nextItem = isTodayPl
    ? pool.find((it) => !actions.isSetAttemptedToday(it.test_id)) || pool[0]
    : state.ytStageSort === "default"
      ? pool.find((it) => !actions.getSetScoreMeta(it.test_id).isAtt) || pool[0]
      : pool[0];
  openMissionBriefingModal(nextItem.test_id);
}

// Global inline-handler bindings
window.toggleMilestoneVisibility = toggleMilestoneVisibility;
window.recordSetHistory = recordSetHistory;
window.resumeFromHistory = resumeFromHistory;
window.removeRecentHistoryItem = removeRecentHistoryItem;
window.clearAllRecentHistory = clearAllRecentHistory;
window.launchBoosterMode = launchBoosterMode;
window.setYtPlaylistFilter = setYtPlaylistFilter;
window.setYtStageFilter = setYtStageFilter;
window.toggleTodayCompletedGroup = toggleTodayCompletedGroup;
window.toggleYtStageSearch = toggleYtStageSearch;
window.clearDeskYtStageSearch = clearDeskYtStageSearch;
window.filterYtStageSets = filterYtStageSets;
window.selectDashboardPlaylist = selectDashboardPlaylist;
window.openMobilePlaylistStage = openMobilePlaylistStage;
window.closeMobilePlaylistStage = closeMobilePlaylistStage;
window.startNextInPlaylist = startNextInPlaylist;
