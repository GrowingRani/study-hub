// ==========================================================================
// 1. CONFIGURATION & SUPABASE INITIALIZATION
// ==========================================================================
const SUPABASE_URL = "https://hqrbqqdjbswbvfhhqefw.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhxcmJxcWRqYnN3YnZmaGhxZWZ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NjI5ODgsImV4cCI6MjEwNzAzODk4OH0.iTay17X_Ysep1r-NLPSWpAzlQF-fmBb0sw1v7ptsdpE";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ==========================================================================
// 2. UNIVERSAL ANSWER NORMALIZATION & REUSABLE OUTLINE ICONS
// ==========================================================================
function isOptionMatching(optId, answerKey) {
  if (optId === null || optId === undefined || answerKey === null || answerKey === undefined) return false;
  const o = String(optId).trim().toUpperCase();
  const a = String(answerKey).trim().toUpperCase();
  if (o === a) return true;

  const toOptionIndex = (val) => {
    if (/^[A-Z]$/.test(val)) return val.charCodeAt(0) - 64; // A=1 ... E=5 ... Z=26
    if (/^\d+$/.test(val)) return Number(val);
    return null;
  };

  const idxO = toOptionIndex(o);
  const idxA = toOptionIndex(a);
  return idxO !== null && idxA !== null && idxO === idxA;
}


function getNormalizedCorrectAnswerId(rawAnswer, optionsArray) {
  if (!optionsArray || !Array.isArray(optionsArray)) return String(rawAnswer || "");
  let ca = "";
  if (typeof rawAnswer === "object" && rawAnswer !== null) { 
    ca = String(rawAnswer.en || rawAnswer.text || rawAnswer.id || "").trim(); 
  } else {
    ca = String(rawAnswer || "").trim();
    if (ca.startsWith("{") && ca.endsWith("}")) { 
      try { 
        let p = JSON.parse(ca); 
        ca = String(p.en || p.text || p.id || "").trim(); 
      } catch(e) { 
        ca = ca.trim(); 
      } 
    }
  }
  let matched = optionsArray.find(o => {
    let oid = String(o.id || "").trim();
    let ot = String(o.en || o.text || "").trim();
    return isOptionMatching(oid, ca) || (ot !== "" && ot.toUpperCase() === ca.toUpperCase()) || o.isCorrect === true || o.is_correct === true;
  });
  return matched ? String(matched.id) : (ca || String(rawAnswer));
}

// 🚀 UNIVERSAL OPTIONS JSON PARSER (ZERO-CRASH FALLBACK)
function parseQuestionOptions(optionsRaw) {
  if (Array.isArray(optionsRaw)) return optionsRaw;
  if (!optionsRaw) return [];
  try {
    return typeof optionsRaw === 'string' ? JSON.parse(optionsRaw) : optionsRaw;
  } catch (e) {
    return [];
  }
}

// 🚀 CRASH-PROOF CENTRALIZED STORAGE ENGINE (WITH IN-MEMORY FALLBACK)
const appStorage = {
  _mem: new Map(),
  get(key, fallback = null) {
    try {
      const val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (e) {
      return this._mem.has(key) ? this._mem.get(key) : fallback;
    }
  },
  set(key, val) {
    try {
      localStorage.setItem(key, String(val));
    } catch (e) {
      console.warn("Storage quota/access issue, fallback to memory:", key);
      this._mem.set(key, String(val));
    }
  },
  getJSON(key, fallback = null) {
    try {
      const raw = this.get(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  },
  setJSON(key, obj) {
    try {
      this.set(key, JSON.stringify(obj));
    } catch (e) {
      console.warn("JSON stringify/storage error for:", key, e);
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      this._mem.delete(key);
    }
  }
};

// 🚀 CENTRALIZED TCS iON EXAM CONSOLE MOUNT ENGINE (ATOMIC & DRIFT-FREE)
function mountExamSession(testMeta, questionsList, sectionName = "General") {
  isExamFinished = false;
  switchView("viewExam", true);

  const sprintSecs = Number(selectedSprintSeconds) || 0;
  examStartTimestamp = Date.now();
  activeTest = {
    id: testMeta.id,
    title: testMeta.title || "Assessment",
    subject: testMeta.subject || activeSubject || "General Studies",
    topic: testMeta.topic || "",
    sections: Array.isArray(testMeta.sections) ? testMeta.sections : null,
    total_duration_minutes: testMeta.total_duration_minutes || 15,
    sprintSeconds: sprintSecs
  };

  const timerLabelEl = document.querySelector(".industrial-timer-box .timer-label");
  if (timerLabelEl) timerLabelEl.innerText = sprintSecs > 0 ? "Question Timer" : "Time Remaining";
  const sprintTrackEl = document.getElementById("sprintTimerTrack");
  if (sprintTrackEl) sprintTrackEl.style.display = sprintSecs > 0 ? "block" : "none";

  // DOM Header & Title Telemetry
  const examTitleEl = document.getElementById("examTitle");
  if (examTitleEl) examTitleEl.innerText = activeTest.title;

  const breadcrumbEl = document.getElementById("subjectLabelBreadcrumb");
  if (breadcrumbEl) breadcrumbEl.innerText = activeTest.subject;

  const mobileTitleEl = document.getElementById("mobileExamTitle");
  if (mobileTitleEl) mobileTitleEl.innerText = activeTest.title;

  const rollEl = document.getElementById("examCandidateRoll");
  if (rollEl) rollEl.innerText = currentCandidate?.roll_number || "---";

  const sectionTabsEl = document.getElementById("sectionTabs");
  if (sectionTabsEl) {
    if (activeTest.sections && activeTest.sections.length > 1) {
      sectionTabsEl.innerHTML = activeTest.sections.map((sec, sIdx) =>
        `<button type="button" class="section-tab ${sIdx === 0 ? "active-section-tab" : ""}" data-sec-start="${sec.startIndex}" onclick="renderQuestion(${sec.startIndex})">${sec.name} (${sec.count})</button>`
      ).join("");
    } else {
      sectionTabsEl.innerHTML = `<button type="button" class="section-tab active-section-tab">Section 1: ${sectionName} (${questionsList.length} Qs)</button>`;
    }
  }

  // Timer & State Teardown
  timeRemaining = activeTest.total_duration_minutes * 60;
  testQuestions = questionsList;
  userResponses = {};

  const qTotalInitEl = document.getElementById("qTotalNumber");
  if (qTotalInitEl) qTotalInitEl.innerText = ` / ${questionsList.length}`;

  testQuestions.forEach((q, idx) => {
    userResponses[idx] = { selected: null, status: idx === 0 ? 1 : 0 };
  });

  renderQuestion(0);
  startExamTimer();
}
// 🚀 SYNCHRONOUS LOCAL CALENDAR DATE HELPER (AVOIDS MIDNIGHT TIMEZONE DRIFT)
function getLocalDateString(d = new Date()) {
  return new Date(d.getTime() - (d.getTimezoneOffset() * 60000)).toISOString().split("T")[0];
}

// 🎯 UNIVERSAL ATTEMPT DATE RESOLVER (MEMOIZED FOR ZERO-CPU OVERHEAD)
const _attemptDateCache = new Map();
function getAttemptLocalDate(dateVal) {
  if (!dateVal) return "";
  const key = String(dateVal);
  if (_attemptDateCache.has(key)) return _attemptDateCache.get(key);
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "";
    const resolved = getLocalDateString(d);
    if (_attemptDateCache.size > 2000) _attemptDateCache.clear();
    _attemptDateCache.set(key, resolved);
    return resolved;
  } catch (e) {
    return "";
  }
}

// 🔀 FAST FISHER-YATES ARRAY SHUFFLER
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 👑 SUNDAY REVISION PROTOCOL HELPER
function isSunday() {
  return new Date().getDay() === 0;
}

const clockSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;
const docSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`;
const bookmarkOutlineSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;
const bookmarkFilledSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;
const starIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
const checkIconSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
const crossIconSvg = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
const threeDotsSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2.35"></circle><circle cx="12" cy="12" r="2.35"></circle><circle cx="12" cy="19" r="2.35"></circle></svg>`;
const flagIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>`;
const noteIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`;

function getPinOutlineSvg(size = 15, isUnpin = false) {
  const dim = size ? `width="${size}" height="${size}" ` : "";
  return isUnpin
    ? `<svg ${dim}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"></line><path d="M12 17v5"></path><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h12"></path><path d="M15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v1"></path></svg>`
    : `<svg ${dim}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path></svg>`;
}

function getPinnedRedSvg(size = 12, strokeWidth = 1.3) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="#ef4444" stroke="#b91c1c" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/></svg>`;
}

function getSearchIconSvg(size = 17) {
  const dim = size ? `width="${size}" height="${size}" ` : "";
  return `<svg ${dim}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`;
}

// ==========================================================================
// 3. GLOBAL STATE & APPLICATION ROUTING (LOOP-FREE ROUTING & EXIT ENGINE)
// ==========================================================================
const MAIN_TABS = ['viewDashboard', 'viewLibrary', 'viewAnalytics', 'viewProfile'];

let currentCandidate = null, catalogData = [], activeSubject = null, userAttemptHistory = [], userWeakQuestions = [], currentLang = "en";
let userPlaylists = [], userPlaylistItems = [], dailyPerf = { total_questions_attempted: 0, is_century_hit: false, streak_count: 0, id: null };

function getSystemPlaylist(name) {
  return (userPlaylists || []).find(p => p.playlist_name === name);
}
let selectedTestForPlaylist = null, currentThreeDotsTestId = null, activePlaylistMenuTarget = null, pendingDeleteTarget = null, activeSubjectMenuTarget = null;
let librarySelectionMode = false, targetPlaylistForSelection = null;
let activeTest = null, testQuestions = [], practiceQuestions = [], currentIndex = 0, userResponses = {}, timeRemaining = 15 * 60, timerInterval = null, isExamFinished = false;
let subjectRadarChartInstance = null, alertEngineStarted = false;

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
let animateNextMobileLibEntry = false;
let libStageFilter = "all";
let libStageSort = "default";
let libTopicSearchQuery = "";
let isLibTopicSearchOpen = false;
let activeSortSheetScope = "dashboard";
let userFlaggedQuestions = [];
let userFlaggedQuestionIdSet = new Set();
let activeFlagTarget = null;
let userQuestionNotesMap = new Map();
let userNotesRecordsMap = new Map();
let activeNoteTarget = null;
let activeNotesTagFilter = "all";
let activeNotesTopicFilter = "all";
let activeNotesSearchQuery = "";
let activeNoteMenuTargetId = null;
let collapsedNoteGroups = new Set();
let myNotesModalSubjectFilter = "all";
let myNotesModalTopicFilter = "all";
let myNotesModalTagFilter = "all";
let myNotesModalSearchQuery = "";
let isNotesWsSearchOpen = false;
let auditQueueFilter = "all";
let auditQueueSearchQuery = "";
let pendingVerifyQuestionId = null;
let userStarredQuestions = [];
let userStarredQuestionIdSet = new Set();
let activeStarredChunkIndex = 0;
let activeStarredTopicFilter = "all";
const _questionHydrationCache = new Map();
let hubSubjectFilter = "all";
let hubSubjectSearchQuery = "";
let customMockConfig = {
  selectedSubjects: {},
  poolFilter: "all",
  orderMode: "mixed"
};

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

function flipReorderElements(container, items, sortedItems, insertBeforeEl = null) {
  if (!container || !items.length) return;
  const firstRects = new Map();
  items.forEach(el => firstRects.set(el, el.getBoundingClientRect()));

  sortedItems.forEach(el => container.insertBefore(el, insertBeforeEl));

  const moved = [];
  sortedItems.forEach(el => {
    const first = firstRects.get(el);
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (dx !== 0 || dy !== 0) {
      el.style.transition = "none";
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      moved.push(el);
    }
  });

  if (moved.length) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        moved.forEach(el => {
          el.style.transition = "transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)";
          el.style.transform = "";
        });
      });
    });
    setTimeout(() => {
      moved.forEach(el => { el.style.transition = ""; });
    }, 300);
  }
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

window.jumpToPinnedSubtopic = function(subName, topicName) {
  const s = String(subName || "").trim();
  const t = String(topicName || "").trim();
  if (!s || !t) return;

  activeSubject = s;
  activeLibTopicKey = t;
  activeStarredTopicFilter = "all";
  libStageFilter = "all";
  libStageSort = "default";
  libTopicSearchQuery = "";
  isLibTopicSearchOpen = false;

  const isMob = window.innerWidth <= 768;
  isMobileLibTopicOpen = isMob;

  switchView("viewLibrary", false);
  updateBottomNav(document.getElementById("navLibraryBtn"));

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");
  const tEl = document.getElementById("explorerSubjectTitle");
  const sEl = document.getElementById("explorerSubjectStats");
  const stats = getSubjectMasteryStats(activeSubject);

  if (tEl) tEl.innerText = activeSubject;
  if (sEl) sEl.innerText = `${stats.totalSets} Sets • ${stats.masteredCount} Mastered`;
  toggleMastheadSearch(false);

  if (hub) hub.style.display = "none";
  if (exp) exp.style.display = "block";
  document.body.classList.toggle("mobile-lib-topic-active", isMob);

  renderTopicSets();
  scrollLibraryViewportTop();

  if (isMob) {
    history.pushState({ page: "lib-topic", view: "viewLibrary", subView: "setsExplorer", subject: activeSubject, topic: t }, "", "#topic_" + encodeURIComponent(t));
  } else {
    history.pushState({ page: "sets-explorer", view: "viewLibrary", subView: "setsExplorer", subject: activeSubject }, "", "#subject_" + encodeURIComponent(activeSubject));
  }
};

// 🚀 PRE-FLIGHT MISSION BRIEFING, SHUFFLE & SPRINT STATE (DEFAULT: OFF)
let activeBriefingTestId = null;
let activeBriefingScope = "all"; // "all" | "last_weak" | "starred"
let activeBriefingScopeMeta = null;
let _briefingScopeFetchSeq = 0;
let activeMistakeChunkIndex = 0;
let isShuffleEnabled = false;
let selectedSprintSeconds = 0;
let sprintQuestionMaxSeconds = 0;
let examStartTimestamp = 0;

window.setSprintTimerSetting = function(secs) {
  selectedSprintSeconds = [0, 15, 20, 30].includes(Number(secs)) ? Number(secs) : 0;
  document.querySelectorAll("#sprintPillGroup .sprint-opt-pill").forEach(btn => {
    btn.classList.toggle("active", Number(btn.getAttribute("data-sprint")) === selectedSprintSeconds);
  });
};

function getSprintQuestionDuration(q, baseSeconds) {
  const base = Number(baseSeconds) || 0;
  if (base <= 0 || !q) return { totalSeconds: 0, bufferSeconds: 0 };
  const qText = getLocalizedText(q.content);
  const optsText = (q.options || []).map(o => getLocalizedText({ en: o.en || o.text, hi: o.hi })).join(" ");
  const wordCount = `${qText} ${optsText}`.trim().split(/\s+/).filter(Boolean).length;
  const extraWords = Math.max(0, wordCount - 15);
  const bufferSeconds = Math.min(15, Math.floor(extraWords / 12));
  return { totalSeconds: base + bufferSeconds, bufferSeconds };
}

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
let _activeScoreSyncPromise = null;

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
let activeTacticalDate = null;
let cachedWeeklyContext = null;

// 🔥 STATE FOR QUIZ & READ MODES
let activePracticeMode = "read"; // 🚀 Formally declared active practice mode state
let currentPracticeContext = null; // { type: 'test', id: 12 } ya { type: 'booster' } ya { type: 'mistake_bank' }
let localQuizState = { answers: {}, isFinished: false, filter: "all" };
let localReadState = { filter: "all" };
let practiceFullQuestions = [];
let activePracticeSubset = null; // null | { filter: "starred" | "last_weak", label: string, totalCount: number }
let practiceBaseMetaSub = "";
let pendingSubsetExitMode = null;
const lastAttemptWeakCache = new Map();
let activeReadWeakSnapshot = null;


function normalizeWeakSnapshot(raw) {
  if (!raw || typeof raw !== "object") return null;
  const wArr = Array.isArray(raw.w) ? raw.w.map(String).filter(Boolean) : [];
  const sArr = Array.isArray(raw.s) ? raw.s.map(String).filter(Boolean) : [];
  const mArr = Array.isArray(raw.m) ? raw.m.map(String).filter(Boolean) : [];
  if (!wArr.length && !sArr.length && !mArr.length) return null;
  return { wrongSet: new Set(wArr), skippedSet: new Set(sArr), markedSet: new Set(mArr) };
}

function getActiveReadWeakSnapshot() {
  if (currentPracticeContext?.type !== "test" || !(Number(currentPracticeContext.id) > 0)) return null;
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


function getActiveReadFilterTabs() {
  const hasWeak = (practiceQuestions || []).some(q => Boolean(getReadLastWeakStatus(q.id)));
  return hasWeak ? ["all", "starred", "last_weak"] : ["all", "starred"];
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
// 🗂️ STATE FOR 3D SPATIAL LEITNER FLASHCARDS
let flashcardDeck = [];
let flashcardOriginalCount = 0;
let flashcardMasteredCount = 0;
let flashcardMissedIdSet = new Set();
let flashcardCleanMasteredIdSet = new Set();
let isFlashcardFlipped = false;
let isFlashcardListenerActive = false;


window.toggleShuffleSetting = function(val) {
  isShuffleEnabled = !!val;
};

if ("serviceWorker" in navigator) { 
  window.addEventListener("load", () => { 
    navigator.serviceWorker.register("./service-worker.js").catch(err => console.error("SW Error:", err)); 
  }); 
}

// 🚀 UNIVERSAL BILINGUAL RESOLVER & PARSER
function resolveBilingualField(raw) {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "object") return raw;
  const str = String(raw).trim();
  if (str.startsWith("{") && str.endsWith("}")) {
    try {
      return JSON.parse(str);
    } catch (e) {
      return str;
    }
  }
  return str;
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

  setupAppEvents(); 
  initAuthSessionWatcher(); 
  setupMobileExamGestures();
  setupMobileFilterSwipeGestures();
  initBottomSheetSwipeDismiss();
  initAnalyticsCarousels();
  initPlaylistSwipeGestures();
  initGlobalLongPress();
  initCardDoubleTapStar();
  syncCanonicalModeIcons();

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

function isLibraryExplorerVisible() {
  return Boolean(
    activeSubject &&
    document.getElementById("viewLibrary")?.style.display === "flex" &&
    document.getElementById("setsExplorerStage")?.style.display === "block"
  );
}

function refreshLibraryExplorerIfVisible() {
  if (isLibraryExplorerVisible()) {
    libraryExplorerDirty = false;
    renderTopicSets();
  } else if (activeSubject) {
    libraryExplorerDirty = true;
  }
}

window.switchView = function(viewId, pushHistory = true) {
  closeAllOverlaysAndPopups();
  const currentActiveView = Array.from(document.querySelectorAll('.view-screen')).find(v => v.style.display === 'flex')?.id;
  if (currentActiveView === viewId) {
    if (viewId === 'viewDashboard' && isMobilePlaylistStageOpen) {
      closeMobilePlaylistStage(false);
    } else if (viewId === 'viewLibrary') {
      if (isMobileLibTopicOpen) closeMobileLibTopicStage(false);
      else if (document.getElementById("setsExplorerStage")?.style.display === "block") returnToSubjectHub(false);
      else if (hubSubjectSearchQuery.trim() !== "") clearHubSubjectSearch();
    }
    return;
  }

  // 🧹 DOCKED FILTER STRIP CLEANUP (Prevents ghost bars when switching away from Practice)
  if (viewId !== 'viewPractice') {
    const readBar = document.getElementById("readFixedFilterBar");
    if (readBar) readBar.classList.remove("show-dock");
    activePracticeSubset = null;
    pendingSubsetExitMode = null;
  }

  // 🎯 LIBRARY STAGING SELECTION TEARDOWN
  if (librarySelectionMode && viewId !== 'viewLibrary') {
    librarySelectionMode = false;
    targetPlaylistForSelection = null;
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

  if (currentActiveView === 'viewNotes' && isNotesWsSearchOpen) {
    toggleNotesWsSearch(false);
    history.pushState({ page: 'notes-workspace', view: 'viewNotes' }, '', '#viewNotes');
    return;
  }

  if (currentActiveView === 'viewSolutions') {
    closeExamAndReload();
    return;
  }

  if (currentActiveView === 'viewPractice') {
    if (activePracticeSubset && (!activePracticeSubset.directLaunch || pendingSubsetExitMode)) {
      const targetMode = pendingSubsetExitMode || "read";
      pendingSubsetExitMode = null;
      exitPracticeSubsetDrill(targetMode, true);
      return;
    }
    activePracticeSubset = null;
    pendingSubsetExitMode = null;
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
    if (hubSubjectSearchQuery.trim() !== "") {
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

function setupMobileExamGestures() {
  const panel = document.querySelector(".tcs-side-panel");
  const examWorkspace = document.querySelector(".question-workspace");
  if (!panel || !examWorkspace) return;

  if (!document.getElementById("paletteGrabHandle")) {
    const h = document.createElement("div");
    h.id = "paletteGrabHandle";
    h.style.cssText = "width: 44px; height: 5px; background: var(--border-color); border-radius: 4px; margin: 8px auto 4px auto; flex-shrink: 0; cursor: grab;";
    panel.insertBefore(h, panel.firstChild);
  }

  // 1. Palette Drawer Pull-Down is handled by universal initBottomSheetSwipeDismiss()

  // 2. 🚀 Edge-Safe Center-Only Horizontal Swipe Navigation

  let touchStartX = 0, touchStartY = 0, touchStartTime = 0;
  const EDGE_DEADZONE = 30; // Kinare ke 30px me swipe disable rahega (OS back gesture safe)
  const SWIPE_THRESHOLD = 50; // Minimum drag distance
  const MAX_PERPENDICULAR = 45; // Vertical scrolling ke waqt horizontal swipe lock rahega

  examWorkspace.addEventListener("touchstart", (e) => {
    if (window.innerWidth > 768 || isExamFinished) return;
    const touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchStartTime = Date.now();
  }, { passive: true });

  examWorkspace.addEventListener("touchend", (e) => {
    if (window.innerWidth > 768 || isExamFinished || !testQuestions.length) return;
    const touch = e.changedTouches[0];
    const diffX = touch.clientX - touchStartX;
    const diffY = touch.clientY - touchStartY;
    const duration = Date.now() - touchStartTime;

    // Edge check: Agar touch screen ke bilkul kinare se start hua toh ignore karein (OS Back Safe)
    if (touchStartX <= EDGE_DEADZONE || touchStartX >= (window.innerWidth - EDGE_DEADZONE)) return;

    // Fast horizontal swipe check
    if (Math.abs(diffX) >= SWIPE_THRESHOLD && Math.abs(diffY) <= MAX_PERPENDICULAR && duration <= 400) {
      if (diffX < 0) {
        // Swipe Left -> Next Question
        if (currentIndex + 1 < testQuestions.length) {
          if (activeTest?.sprintSeconds > 0 && userResponses[currentIndex]) {
            userResponses[currentIndex].status = (userResponses[currentIndex].selected !== null) ? 2 : 1;
            userResponses[currentIndex].locked = true;
          }
          renderQuestion(currentIndex + 1);
        }
      } else {
        // Swipe Right -> Previous Question (Blocked if locked in Sprint Mode)
        if (currentIndex - 1 >= 0 && !(activeTest?.sprintSeconds > 0 && userResponses[currentIndex - 1]?.locked)) {
          renderQuestion(currentIndex - 1);
        }
      }
    }
  }, { passive: true });
}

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
      currentTab: currentSolutionsFilter,
      scrollEl,
      slideEl: scrollEl,
      applyFn: (tab) => filterSolutionsView(tab)
    };
  }

  if (view === "practice") {
    const scrollEl = document.getElementById("practiceContainer");
    if (!scrollEl) return null;

    if (activePracticeMode === "read") {
      return {
        scope: "read",
        tabs: getActiveReadFilterTabs(),
        currentTab: localReadState.filter,
        scrollEl,
        slideEl: scrollEl,
        applyFn: (tab) => filterReadMode(tab)
      };
    }

    if (activePracticeMode === "quiz" && localQuizState.isFinished) {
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
    activeReadWeakSnapshot = null;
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
// 7. PRE-FLIGHT MISSION BRIEFING CONTROLLER (SUNDAY CRUCIBLE & SPEEDBUMP INTEGRATED)
// ==========================================================================

window.toggleBriefingAttemptHistory = function(forceState) {
  const sheet = document.querySelector("#missionBriefingModal .mission-briefing-sheet");
  const wrap = document.getElementById("briefingAttemptHistoryWrap");
  const btn = document.getElementById("btnToggleBriefingHistory");
  if (!sheet || !wrap) return;
  const isOpen = typeof forceState === "boolean"
    ? sheet.classList.toggle("is-history-open", forceState)
    : sheet.classList.toggle("is-history-open");
  if (btn) {
    btn.classList.toggle("is-active", isOpen);
    btn.setAttribute("aria-expanded", String(isOpen));
  }
  wrap.setAttribute("aria-hidden", String(!isOpen));
};

function renderBriefingAttemptHistory(attempts, maxMarks = 20) {
  const sheet = document.querySelector("#missionBriefingModal .mission-briefing-sheet");
  const wrap = document.getElementById("briefingAttemptHistoryWrap");
  const listEl = document.getElementById("briefingAttemptHistoryList");
  const summaryEl = document.getElementById("briefingHistorySummaryLabel");
  const deltaBadgeEl = document.getElementById("briefingHistoryDeltaBadge");
  const btn = document.getElementById("btnToggleBriefingHistory");
  const countEl = document.getElementById("briefingHistoryBtnCount");
  if (!wrap || !listEl) return;

  sheet?.classList.remove("is-history-open");
  wrap.setAttribute("aria-hidden", "true");
  if (btn) {
    btn.classList.remove("is-active");
    btn.setAttribute("aria-expanded", "false");
  }

  if (!Array.isArray(attempts) || attempts.length < 2) {
    if (btn) btn.style.display = "none";
    listEl.innerHTML = "";
    return;
  }

  const sortedDesc = [...attempts].sort((a, b) => new Date(b.attempt_date || 0) - new Date(a.attempt_date || 0));
  const recent = sortedDesc.slice(0, 8);
  const todayStr = getLocalDateString();
  const fmtNum = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  const bestAttempt = sortedDesc.reduce((best, curr) => {
    if (!best) return curr;
    const bSc = parseFloat(best.score) || 0;
    const cSc = parseFloat(curr.score) || 0;
    if (Math.abs(cSc - bSc) >= 0.01) return cSc > bSc ? curr : best;
    const bTime = Number(best.time_spent_seconds) || Infinity;
    const cTime = Number(curr.time_spent_seconds) || Infinity;
    return cTime < bTime ? curr : best;
  }, null);

  listEl.innerHTML = recent.map((att, idx) => {
    const attemptNum = sortedDesc.length - idx;
    const sc = parseFloat(att.score) || 0;
    const c = Number(att.total_correct) || 0;
    const ic = Number(att.total_incorrect) || 0;
    const attemptedQ = c + ic;
    const acc = attemptedQ > 0 ? Math.round((c / attemptedQ) * 100) : 0;

    const secs = Math.max(0, Number(att.time_spent_seconds) || 0);
    const timeStr = secs > 0 ? `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, "0")}s` : "--";

    const dStr = getAttemptLocalDate(att.attempt_date);
    const dateLabel = dStr === todayStr
      ? "Today"
      : (att.attempt_date ? new Date(att.attempt_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "--");

    const prevAtt = sortedDesc[idx + 1];
    let deltaHtml = `<span class="bh-delta flat">First</span>`;
    if (prevAtt) {
      const diff = Math.round((sc - (parseFloat(prevAtt.score) || 0)) * 100) / 100;
      if (diff > 0) deltaHtml = `<span class="bh-delta up">+${fmtNum(diff)}</span>`;
      else if (diff < 0) deltaHtml = `<span class="bh-delta down">${fmtNum(diff)}</span>`;
      else deltaHtml = `<span class="bh-delta flat">0.0</span>`;
    }

    const isBest = att === bestAttempt;
    return `
      <div class="briefing-history-row ${isBest ? "is-best-attempt" : ""}">
        <span class="bh-left">
          <span class="bh-att-num">#${attemptNum}</span>
          <span>• ${dateLabel}</span>
          ${isBest ? `<span class="bh-best-pill">BEST</span>` : ""}
        </span>
        <span class="bh-right">
          <span class="bh-score">${fmtNum(sc)}/${maxMarks}</span>
          <span>• ${acc}%</span>
          <span>• ${timeStr}</span>
          ${deltaHtml}
        </span>
      </div>
    `;
  }).join("");
  listEl.scrollTop = 0;

  const newestSc = parseFloat(recent[0].score) || 0;
  const oldestShownSc = parseFloat(recent[recent.length - 1].score) || 0;
  const netTrend = Math.round((newestSc - oldestShownSc) * 100) / 100;

  if (summaryEl) {
    summaryEl.innerText = sortedDesc.length > recent.length
      ? `Last ${recent.length} of ${sortedDesc.length}`
      : `${sortedDesc.length} Attempts`;
  }
  if (deltaBadgeEl) {
    if (netTrend > 0) {
      deltaBadgeEl.style.color = "var(--success-dark)";
      deltaBadgeEl.innerText = `+${fmtNum(netTrend)} trend`;
    } else if (netTrend < 0) {
      deltaBadgeEl.style.color = "var(--danger-dark)";
      deltaBadgeEl.innerText = `${fmtNum(netTrend)} trend`;
    } else {
      deltaBadgeEl.style.color = "var(--text-muted)";
      deltaBadgeEl.innerText = "Steady";
    }
  }

  if (countEl) countEl.innerText = String(sortedDesc.length);
  if (btn) {
    btn.style.display = "inline-flex";
    btn.title = `Attempt History (${sortedDesc.length} attempts)`;
  }
}


function getWeakSnapshotUniqueCount(snap) {
  if (!snap) return 0;
  return new Set([...snap.wrongSet, ...snap.skippedSet, ...snap.markedSet]).size;
}

function resetBriefingExamCardState(modal) {
  const examCard = modal?.querySelector(".briefing-mode-card.mode-exam");
  if (!examCard) return;
  examCard.classList.remove("is-scope-locked");
  examCard.style.opacity = "1";
  examCard.style.pointerEvents = "auto";
  examCard.removeAttribute("title");
  const iconBox = examCard.querySelector(".mode-icon-exam");
  if (iconBox) iconBox.innerHTML = getModeSvg("exam", 19);
  const tag = examCard.querySelector(".briefing-mode-tag");
  if (tag) tag.innerText = isSunday() ? "SUNDAY PROTOCOL" : "TCS SIMULATION";
  const cta = examCard.querySelector(".btn-launch-mode");
  if (cta) cta.innerText = "Launch Exam ➔";
}

function syncBriefingScopeUI() {
  const bar = document.getElementById("briefingScopeBar");
  const modal = document.getElementById("missionBriefingModal");
  const meta = activeBriefingScopeMeta;
  if (!bar || !modal || !meta || !meta.options?.length) {
    if (bar) bar.style.display = "none";
    return;
  }

  const activeIdx = Math.max(0, meta.options.findIndex(o => o.key === activeBriefingScope));
  const activeOpt = meta.options[activeIdx] || meta.options[0];
  activeBriefingScope = activeOpt.key;

  const track = bar.querySelector(".mode-switcher-scope-track");
  if (track) {
    track.style.setProperty("--scope-cols", String(meta.options.length));
    track.style.setProperty("--scope-idx", String(activeIdx));
    track.setAttribute("data-active", activeOpt.key === "all" ? "full" : "subset");
    track.setAttribute("data-tone", activeOpt.tone || "");
  }

  bar.querySelectorAll(".btn-scope-opt[data-bscope]").forEach(btn => {
    const isAct = btn.getAttribute("data-bscope") === activeOpt.key;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-pressed", String(isAct));
  });

  const examCard = modal.querySelector(".briefing-mode-card.mode-exam");
  if (examCard) {
    const isLocked = activeOpt.key !== "all";
    examCard.classList.toggle("is-scope-locked", isLocked);
    const iconBox = examCard.querySelector(".mode-icon-exam");
    if (iconBox) {
      iconBox.innerHTML = isLocked
        ? `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`
        : getModeSvg("exam", 19);
    }
    const tagEl = examCard.querySelector(".briefing-mode-tag");
    if (tagEl) {
      tagEl.innerText = isLocked ? "FULL SET ONLY" : (isSunday() ? "SUNDAY PROTOCOL" : "TCS SIMULATION");
    }
    const ctaEl = examCard.querySelector(".btn-launch-mode");
    if (ctaEl) {
      ctaEl.innerText = isLocked ? "Full Set ↺" : "Launch Exam ➔";
    }
  }
}

function renderBriefingScopeBar(testId, totalCount, weakSnap = null) {
  const bar = document.getElementById("briefingScopeBar");
  if (!bar) return;

  const weakCount = getWeakSnapshotUniqueCount(weakSnap);
  const starredCount = (userStarredQuestions || []).filter(s => String(s.test_id) === String(testId)).length;

  if (weakCount <= 0 && starredCount <= 0) {
    activeBriefingScope = "all";
    activeBriefingScopeMeta = null;
    bar.style.display = "none";
    bar.dataset.sig = "";
    resetBriefingExamCardState(document.getElementById("missionBriefingModal"));
    return;
  }


  const options = [
    { key: "all", label: "Full", icon: DRILL_FILTER_SVGS.layers, count: totalCount, cls: "is-full-opt", tone: "" }
  ];
  if (weakCount > 0) {
    options.push({ key: "last_weak", label: "Last Weak", icon: DRILL_FILTER_SVGS.target, count: weakCount, cls: "is-weak", tone: "is-weak" });
  }
  if (starredCount > 0) {
    options.push({ key: "starred", label: "Starred", icon: DRILL_FILTER_SVGS.starred, count: starredCount, cls: "is-starred", tone: "is-starred" });
  }

  if (!options.some(o => o.key === activeBriefingScope)) activeBriefingScope = "all";
  activeBriefingScopeMeta = { options };

  const sig = options.map(o => `${o.key}:${o.count}`).join("|");
  if (bar.dataset.sig !== sig) {
    bar.dataset.sig = sig;
    bar.innerHTML = `
      <div class="mode-switcher-scope-track" role="group" aria-label="Question Scope">
        <span class="scope-sliding-thumb" aria-hidden="true"></span>
        ${options.map(opt => `
          <button type="button" class="btn-scope-opt ${opt.cls}" data-bscope="${opt.key}" onclick="setBriefingScope('${opt.key}')">
            <span class="scope-opt-icon">${opt.icon}</span>
            <span class="scope-opt-label">${opt.label}</span>
            <span class="scope-opt-count">${opt.count}</span>
          </button>
        `).join("")}
      </div>
    `;
  }


  bar.style.display = "flex";
  syncBriefingScopeUI();
}

window.setBriefingScope = function(scopeKey) {
  if (!activeBriefingScopeMeta?.options?.some(o => o.key === scopeKey)) return;
  activeBriefingScope = scopeKey;
  syncBriefingScopeUI();
};

window.openMissionBriefingModal = async function(testId, bypassSundayCheck = false, chunkIndex = 0, topicFilter = "all") {

  if (testId === -3) {
    activeMistakeChunkIndex = typeof chunkIndex === 'number' ? chunkIndex : 0;
  } else if (testId === -4 || testId === -5 || testId === -7) {
    activeStarredChunkIndex = typeof chunkIndex === 'number' ? chunkIndex : 0;
    activeStarredTopicFilter = topicFilter || "all";
  }
  const oldChunkBar = document.getElementById("briefingChunkSelector");
  if (oldChunkBar) oldChunkBar.remove();

const isSun = typeof isSunday === 'function' ? isSunday() : (new Date().getDay() === 0);

  // 👑 Sunday Soft Friction: अनअटेम्प्टेड रेगुलर सेट्स पर जेंटल स्पीडबम्प (रिवीजन प्राथमिकता के लिए)
  if (isSun && testId > 0 && !bypassSundayCheck) {
    const isAtt = userAttemptHistory.some(a => String(a.test_id) === String(testId));
    if (!isAtt) {
      return showAppNoticeModal(
        "Revision Day Alert",
        "Sunday Revision Protocol",
        "Today is dedicated to Sunday Crucible Revision! Are you sure you want to tackle new territory before completing your weekly review?",
        "👑",
        "Back to Crucible",
        () => switchView("viewDashboard"),
        "Continue Anyway",
        () => openMissionBriefingModal(testId, true)
      );
    }
  }

  const scopeSeq = ++_briefingScopeFetchSeq;
  activeBriefingTestId = testId;
  activeBriefingScope = "all";
  activeBriefingScopeMeta = null;
  const modal = document.getElementById("missionBriefingModal");
  if (!modal) return;

  const scopeBarEl = document.getElementById("briefingScopeBar");
  if (scopeBarEl) { scopeBarEl.style.display = "none"; scopeBarEl.dataset.sig = ""; }
  resetBriefingExamCardState(modal);

  renderBriefingAttemptHistory(null);


  const shufToggle = document.getElementById("toggleShuffleMode");
  if (shufToggle) shufToggle.checked = isShuffleEnabled;
  setSprintTimerSetting(selectedSprintSeconds);
  const examTagEl = modal.querySelector(".briefing-mode-card.mode-exam .briefing-mode-tag");
  if (examTagEl && testId !== -1) {
    examTagEl.innerText = isSun ? "SUNDAY PROTOCOL" : "TCS SIMULATION";
  }

  // 🎯 Distinct Theme Toggler for Mistake Bank Modal
  const sheet = modal.querySelector(".mission-briefing-sheet");
  if (testId === -3) {
    if (sheet) sheet.classList.add("theme-mistake-briefing");
  } else {
    if (sheet) sheet.classList.remove("theme-mistake-briefing");
  }

  if (testId === -1) {
    // 🚀 TODAY'S PAYLOAD BOOSTER / SUNDAY CRUCIBLE EXAM
    const todayStr = getLocalDateString();
    const isBoosterAttempted = userAttemptHistory.some(a => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr);
    const poolLimit = isSun ? 100 : 25;
    const boosterQuestions = await compileMasteryBoosterPool(poolLimit);
    const qCount = boosterQuestions.length;

    if (qCount === 0) {
      return showAppNoticeModal(
        "Notice",
        "No Pending Reviews",
        isSun 
          ? "You have zero pending reviews and mistakes from this week! Outstanding job." 
          : "You have no pending mistakes or review questions right now. Attempt new sets from Library to fuel future booster reviews.",
        "🛡️",
        "Dismiss"
      );
    }

    const durationMins = Math.max(3, Math.ceil(qCount * 0.6));
    const mistakeCount = boosterQuestions.filter(q => q.isMistake).length;
    const recallCount = qCount - mistakeCount;
    
    // 🎯 APPROACH 2: DYNAMIC 70% THRESHOLD (MAX 50 Qs)
    const poolSize = qCount;
    const requiredThreshold = Math.min(50, Math.ceil(poolSize * 0.70));
    const sundayBestAtt = isSun
      ? userAttemptHistory
          .filter(a => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr)
          .reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0)
      : 0;
    const isQuotaCompleted = isSun
      ? Boolean(dailyPerf?.is_century_hit || (requiredThreshold > 0 && sundayBestAtt >= requiredThreshold))
      : isBoosterAttempted;

    document.getElementById("briefingSubjectBadge").innerText = isSun ? "SUNDAY CRUCIBLE EXAM" : "BONUS MASTERY BOOSTER";
    const statusBadge = document.getElementById("briefingStatusBadge");
    const examCard = modal.querySelector(".briefing-mode-card.mode-exam");

    if (isQuotaCompleted) {
      statusBadge.className = "briefing-status-tag status-mastered";
      statusBadge.innerText = isSun ? "CRUCIBLE CONQUERED" : "COMPLETED TODAY";
      document.getElementById("briefingScoreMeta").innerText = "Today's quota completed • Practice modes active";
      if (examCard) {
        examCard.style.opacity = "0.45";
        examCard.style.pointerEvents = "none";
        examCard.setAttribute("title", "Exam Mode is locked: Completed for today.");
        const tag = examCard.querySelector(".briefing-mode-tag");
        if (tag) tag.innerText = "LOCKED (COMPLETED)";
      }
    } else {
      statusBadge.className = "briefing-status-tag status-progress";
      statusBadge.innerText = (isSun && sundayBestAtt > 0) ? `${sundayBestAtt}/${requiredThreshold} TARGET` : `${qCount} DUE`;
      
      // 🎯 Display clear target in briefing modal
      if (isSun) {
        document.getElementById("briefingScoreMeta").innerText = sundayBestAtt > 0
          ? `Best: ${sundayBestAtt}/${requiredThreshold} Qs • Retry Exam to secure Streak`
          : `Target: Min ${requiredThreshold} of ${poolSize} Qs for Streak`;
      } else {
        document.getElementById("briefingScoreMeta").innerText = `${mistakeCount} Mistakes • ${recallCount} Recall`;
      }

      if (examCard) {
        examCard.style.opacity = "1";
        examCard.style.pointerEvents = "auto";
        examCard.removeAttribute("title");
        const tag = examCard.querySelector(".briefing-mode-tag");
        if (tag) tag.innerText = "TCS SIMULATION";
      }
    }
    
    document.getElementById("briefingSetTitle").innerText = isSun ? "Weekly Mastery & Retention Crucible" : "Mistakes & Active Retention Booster";
    document.getElementById("briefingDurationMeta").innerHTML = `${clockSvg} ${durationMins}m`;
    document.getElementById("briefingQuestionsMeta").innerHTML = `${docSvg} ${qCount} Qs`;

  } else if (testId === -3) {
    // 🎯 DEDICATED SUBJECT MISTAKE BANK PRE-FLIGHT BRIEFING (DUE QUESTIONS ONLY)
    const telemetry = getSubjectMistakeTelemetry(activeSubject);

    if (telemetry.inReviewCount === 0) {
      return showAppNoticeModal("Notice", "Zero Leaks", `No active mistakes found in ${activeSubject}.`, "🛡️", "Dismiss");
    }

    if (telemetry.dueCount === 0) {
      return showAppNoticeModal("All Caught Up", "0 Due Today", `Today's review quota for ${activeSubject} is completed. New questions will be scheduled tomorrow!`, "🛡️", "Dismiss");
    }

    const pool = telemetry.dueMistakes;
    const CHUNK_SIZE = 25;
    const totalChunks = Math.max(1, Math.ceil(pool.length / CHUNK_SIZE));
    const safeChunkIdx = Math.min(activeMistakeChunkIndex, totalChunks - 1);
    const startIdx = safeChunkIdx * CHUNK_SIZE;
    const chunkQs = pool.slice(startIdx, startIdx + CHUNK_SIZE);
    const qCount = chunkQs.length;
    const durationMins = Math.max(3, Math.ceil(qCount * 0.6));
    const setNum = safeChunkIdx + 1;
    const chunkTitle = totalChunks > 1 
      ? `${activeSubject} Mistake Drill - Set ${setNum}` 
      : `${activeSubject} Error Rehabilitation Node`;

    document.getElementById("briefingSubjectBadge").innerText = `${activeSubject.toUpperCase()} MISTAKE VAULT`;
    const statusBadge = document.getElementById("briefingStatusBadge");
    const examCard = modal.querySelector(".briefing-mode-card.mode-exam");

    statusBadge.className = "briefing-status-tag status-progress";
    statusBadge.innerText = `${qCount} DUE`;
    document.getElementById("briefingQuestionsMeta").innerHTML = `${docSvg} ${qCount} Qs (Set ${setNum} of ${totalChunks})`;
    document.getElementById("briefingScoreMeta").innerText = `4-Stage Spaced Repetition Loop`;
    if (examCard) {
      examCard.style.opacity = "1";
      examCard.style.pointerEvents = "auto";
      examCard.removeAttribute("title");
      const tag = examCard.querySelector(".briefing-mode-tag");
      if (tag) tag.innerText = "TCS SIMULATION";
    }

    document.getElementById("briefingSetTitle").innerText = chunkTitle;
    document.getElementById("briefingDurationMeta").innerHTML = `${clockSvg} ${durationMins}m`;
  } else if (testId === -4 || testId === -5 || testId === -7) {
    const isTopicScoped = testId === -5;
    const isCrossSubject = testId === -7;
    const pool = isCrossSubject
      ? [...(userStarredQuestions || [])]
      : getStarredTelemetry(activeSubject, activeStarredTopicFilter).filteredStarred;
    if (!pool.length) {
      return showAppNoticeModal("No Starred Questions", "Empty Starred Deck", "Tap ☆ on any question while studying to save it here.", "⭐", "Dismiss");
    }

    const CHUNK_SIZE = 25;
    const totalChunks = Math.max(1, Math.ceil(pool.length / CHUNK_SIZE));
    const safeChunkIdx = Math.min(activeStarredChunkIndex, totalChunks - 1);
    const chunkQs = pool.slice(safeChunkIdx * CHUNK_SIZE, (safeChunkIdx + 1) * CHUNK_SIZE);
    const qCount = chunkQs.length;
    const durationMins = Math.max(3, Math.ceil(qCount * 0.6));
    const setNum = safeChunkIdx + 1;
    const scopeLabel = isCrossSubject
      ? "Cross-Subject"
      : (isTopicScoped ? activeStarredTopicFilter : (activeStarredTopicFilter !== "all" ? activeStarredTopicFilter : activeSubject));
    const chunkTitle = totalChunks > 1
      ? `${scopeLabel} Starred - Set ${setNum}`
      : `${scopeLabel} Starred Questions`;

    document.getElementById("briefingSubjectBadge").innerText = isCrossSubject
      ? "CROSS-SUBJECT STARRED BANK"
      : (isTopicScoped ? "TOPIC STARRED BANK" : `${activeSubject.toUpperCase()} STARRED VAULT`);
    const statusBadge = document.getElementById("briefingStatusBadge");

    statusBadge.className = "briefing-status-tag status-progress";
    statusBadge.innerText = isCrossSubject ? `${pool.length} TOTAL` : `${qCount} STARRED`;
    document.getElementById("briefingQuestionsMeta").innerHTML = `${docSvg} ${qCount} Qs (Set ${setNum} of ${totalChunks})`;
    document.getElementById("briefingScoreMeta").innerText = isCrossSubject
      ? `${new Set(pool.map(s => (s.subject || "General Studies").trim())).size} Subjects • High-Yield Revision`
      : `High-Yield Revision • Zero Vault Conflict`;
    document.getElementById("briefingSetTitle").innerText = chunkTitle;
    document.getElementById("briefingDurationMeta").innerHTML = `${clockSvg} ${durationMins}m`;

    if (totalChunks > 1) {
      const titleGroup = modal.querySelector(".briefing-title-group");
      if (titleGroup) {
        const pillsHtml = Array.from({ length: totalChunks }, (_, idx) => {
          const cnt = Math.min(CHUNK_SIZE, pool.length - (idx * CHUNK_SIZE));
          return `<button type="button" class="briefing-chunk-pill ${idx === safeChunkIdx ? "active" : ""}" onclick="openMissionBriefingModal(${testId}, false, ${idx}, '${String(activeStarredTopicFilter || "all").replace(/'/g, "\\'")}')">Set ${idx + 1} (${cnt})</button>`;
        }).join("");
        titleGroup.insertAdjacentHTML("beforeend", `<div id="briefingChunkSelector" class="briefing-chunk-pills">${pillsHtml}</div>`);
      }
    }
  } else {
    // 📁 REGULAR CATALOG QUESTION SET
    const meta = getSetScoreMeta(testId);
    const setCat = meta.setCat;
    if (!setCat) return;

    const { qCount, duration: durationMins, attempts, isAtt, bestScore, maxMarks, bestPct: pct } = meta;

    document.getElementById("briefingSubjectBadge").innerText = (setCat.subject || activeSubject || "GENERAL STUDIES").toUpperCase();
    
    const statusBadge = document.getElementById("briefingStatusBadge");
    if (!isAtt) {
      statusBadge.className = "briefing-status-tag status-unattempted";
      statusBadge.innerText = "UNATTEMPTED";
    } else if (pct >= 100) {
      statusBadge.className = "briefing-status-tag status-mastered";
      statusBadge.innerText = `MASTERED ${bestScore}/${maxMarks}`;
    } else {
      statusBadge.className = "briefing-status-tag status-progress";
      statusBadge.innerText = `IN PROGRESS (${bestScore}/${maxMarks})`;
    }

    document.getElementById("briefingSetTitle").innerText = setCat.test_title || "Question Set";
    document.getElementById("briefingDurationMeta").innerHTML = `${clockSvg} ${durationMins}m`;
    document.getElementById("briefingQuestionsMeta").innerHTML = `${docSvg} ${qCount} Qs`;
    document.getElementById("briefingScoreMeta").innerText = isAtt 
      ? `★ Best: ${bestScore}/${maxMarks} (${Math.round(pct)}%)`
      : `★ Best: Untested`;
    renderBriefingAttemptHistory(attempts, maxMarks);

    const tidKey = String(testId);
    let resolvedSnap = lastAttemptWeakCache.get(tidKey) || null;
    if (isAtt && !lastAttemptWeakCache.has(tidKey)) {
      const fetchPromise = fetchLatestWeakSnapshot(testId);
      const raced = await Promise.race([
        fetchPromise.then(snap => ({ done: true, snap })),
        new Promise(resolve => setTimeout(() => resolve({ done: false, snap: null }), 180))
      ]);
      if (scopeSeq !== _briefingScopeFetchSeq || String(activeBriefingTestId) !== tidKey) return;
      if (raced.done) {
        resolvedSnap = raced.snap;
      } else {
        fetchPromise.then(snap => {
          if (scopeSeq !== _briefingScopeFetchSeq || String(activeBriefingTestId) !== tidKey) return;
          if (snap) renderBriefingScopeBar(testId, qCount, snap);
        });
      }
    }
    renderBriefingScopeBar(testId, qCount, resolvedSnap);
  }

  modal.style.setProperty("display", "flex", "important");
  modal.style.pointerEvents = "auto";
};

window.closeMissionBriefingModal = function(preserveSprint = false) {
  _briefingScopeFetchSeq++;
  activeBriefingScope = "all";
  activeBriefingScopeMeta = null;
  if (!preserveSprint) setSprintTimerSetting(0);
  const scopeBarEl = document.getElementById("briefingScopeBar");
  if (scopeBarEl) { scopeBarEl.style.display = "none"; scopeBarEl.dataset.sig = ""; }
  renderBriefingAttemptHistory(null);
  const modal = document.getElementById("missionBriefingModal");
  if (modal) {
    modal.style.setProperty("display", "none", "important");
    modal.style.pointerEvents = "none";
    modal.querySelector(".mission-briefing-sheet")?.classList.remove("theme-mistake-briefing");
    resetBriefingExamCardState(modal);
  }
  activeBriefingTestId = null;
};

window.executeBriefingMode = function(mode) {
  const tId = activeBriefingTestId;
  const chosenScope = activeBriefingScope || "all";
  const normalizedMode = (mode === 'flashcard' || mode === 'flashcards') ? 'flashcards' : mode;

  if (tId > 0 && normalizedMode === 'exam' && chosenScope !== "all") {
    setBriefingScope("all");
    return;
  }

  closeMissionBriefingModal(normalizedMode === 'exam');
  if (tId === null || tId === undefined) return;
  
  if (tId === -1) {
    launchBoosterMode(normalizedMode);
  } else if (tId === -3) {
    launchSubjectMistakeMode(normalizedMode);
  } else if (tId === -4 || tId === -5 || tId === -7) {
    launchStarredBankMode(normalizedMode, tId === -5, tId === -7);
  } else {
    if (normalizedMode === 'exam') {
      launchAssessment(tId);
    } else {
      launchPracticeMode(tId, normalizedMode, null, chosenScope);
    }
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

function orderStageItems(items, isToday, filterKey, sortKey) {
  const filtered = (items || []).filter(i => {
    if (filterKey === "all") return true;
    if (isToday) {
      return filterKey === "done_today" ? isSetAttemptedToday(i.test_id) : !isSetAttemptedToday(i.test_id);
    }
    return getSetScoreMeta(i.test_id).status === filterKey;
  });
  const sorted = sortStageSetEntries(filtered, sortKey, i => i.test_id);
  const byPin = (arr) => [
    ...arr.filter(i => isSetPinned(i.test_id)),
    ...arr.filter(i => !isSetPinned(i.test_id))
  ];
  return isToday
    ? [
        ...byPin(sorted.filter(i => !isSetAttemptedToday(i.test_id))),
        ...byPin(sorted.filter(i => isSetAttemptedToday(i.test_id)))
      ]
    : byPin(sorted);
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

function syncStageFilterControlsUI(stageEl, filterKey, sortKey) {
  if (!stageEl) return;
  stageEl.querySelectorAll(".yt-stage-filter-chips .yt-chip[data-filter]").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-filter") === filterKey);
  });
  const sortBtn = stageEl.querySelector(".btn-yt-sort-pill");
  if (sortBtn) {
    sortBtn.classList.toggle("has-active-sort", sortKey !== "default");
    const labelSpan = sortBtn.querySelector("span");
    if (labelSpan) labelSpan.innerText = getSortPillLabel(sortKey);
  }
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
function renderStagingDomainScroller() {
  const scroller = document.getElementById("stagingDomainScroller");
  if (!scroller) return;

  const sortedSubjects = getSortedCatalogSubjects();
  let html = "";
  sortedSubjects.forEach(sub => {
    const isActive = sub.toLowerCase() === (activeSubject || "").toLowerCase();
    const count = catalogBySubjectMap.get(sub.toLowerCase())?.length || 0;
    html += `
      <button type="button" class="staging-domain-chip ${isActive ? 'active' : ''}" onclick="switchStagingSubject('${sub.replace(/'/g, "\\'")}')">
        <span>${sub}</span>
        <span class="chip-count">${count}</span>
      </button>
    `;
  });


  scroller.innerHTML = html;
  scroller.style.display = librarySelectionMode ? "flex" : "none";
}

window.switchStagingSubject = function(subName) {
  activeSubject = (subName || "General Studies").trim();
  const tEl = document.getElementById("explorerSubjectTitle");
  if (tEl) tEl.innerText = activeSubject;
  const sEl = document.getElementById("explorerSubjectStats");
  
  const stats = getSubjectMasteryStats(activeSubject);
  if (sEl) sEl.innerText = `${stats.totalSets} Sets • ${stats.masteredCount} Mastered`;

  renderStagingDomainScroller();
  renderTopicSets();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

function updateStagingDockUI() {
  const dock = document.getElementById("libraryFloatingDock");
  const scroller = document.getElementById("stagingDomainScroller");
  if (!dock) return;
  if (!librarySelectionMode || !targetPlaylistForSelection) {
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
  if (nameEl) nameEl.innerText = targetPlaylistForSelection.name;

  const stagedItems = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(targetPlaylistForSelection.id));
  let totalQs = 0;
  stagedItems.forEach(item => {
    const c = catalogMap.get(String(item.test_id));
    totalQs += c ? (c.total_questions || 10) : 10;
  });

  const counterEl = document.getElementById("dockStagedCounter");
  if (counterEl) {
    counterEl.innerText = `${stagedItems.length} Sets Selected (${totalQs} Qs)`;
  }
}

window.enableLibrarySelectionMode = function(pId, pName) { 
  librarySelectionMode = true; 
  targetPlaylistForSelection = { id: pId, name: pName }; 
  hubSubjectSearchQuery = "";
  hubSubjectFilter = "all";
  
  document.body.classList.add("staging-active");

  switchView('viewLibrary'); 
  updateBottomNav(document.getElementById('navLibraryBtn')); 

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");
  toggleMastheadSearch(false);
  if (exp) exp.style.display = "none";
  if (hub) hub.style.display = "block";

  const scroller = document.getElementById("stagingDomainScroller");
  if (scroller) scroller.style.display = "none";

  renderSubjectHubGrid();
  updateStagingDockUI();

  window.scrollTo({ top: 0, behavior: 'instant' });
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

const STAGE_SORT_OPTIONS = [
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

const sortArrowsSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15l5 5 5-5"></path><path d="M7 9l5-5 5 5"></path></svg>`;

function getSortPillLabel(sortKey) {
  const found = STAGE_SORT_OPTIONS.find(o => o.key === sortKey);
  return found && found.key !== "default" ? found.shortLabel : "Sort";
}

function sortStageSetEntries(entries, sortKey, getTestIdFn) {
  const list = [...(entries || [])];
  if (!sortKey || sortKey === "default") return list;

  const numCmp = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
  const metaMap = new Map();
  list.forEach(item => {
    const id = getTestIdFn(item);
    const key = String(id);
    if (!metaMap.has(key)) metaMap.set(key, getSetScoreMeta(id));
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

window.openStageSortSheet = function(scope = "dashboard") {
  activeSortSheetScope = scope;
  const activeKey = scope === "library" ? libStageSort : ytStageSort;
  const { overlay, sheet } = openBottomSheetDrawer("stageSortBottomSheetOverlay", "stageSortBottomSheet", closeStageSortSheet);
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
      ${STAGE_SORT_OPTIONS.map(opt => {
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

  showBottomSheetDrawer(overlay, sheet);
};

window.closeStageSortSheet = () => closeBottomSheetDrawer("stageSortBottomSheetOverlay", "stageSortBottomSheet");

window.applyStageSortOption = function(sortKey) {
  closeStageSortSheet();
  if (activeSortSheetScope === "library") {
    libStageSort = sortKey || "default";
    if (!updateLibStageInPlace()) renderTopicSets();
  } else {
    ytStageSort = sortKey || "default";
    if (!updateDashboardStageInPlace()) renderHomePlaylists();
  }
};


const STAGE_SEARCH_CONFIG = {
  dashboard: {
    getOpen: () => isYtStageSearchOpen,
    setOpen: (v) => { isYtStageSearchOpen = v; },
    getQuery: () => ytStageSearchQuery,
    setQuery: (v) => { ytStageSearchQuery = v; },
    wrapId: "ytStageSearchWrap",
    triggerId: "btnYtStageSearchOpen",
    mobInputId: "ytStageSearchInput",
    deskInputId: "ytDeskStageSearchInput",
    deskClearId: "btnYtDeskSearchClear",
    gridSelector: ".yt-playlist-stage .yt-stage-grid",
    cardSelector: ".swipe-item-wrapper",
    emptyId: "ytStageSearchEmpty",
    getEmptyAnchor: (grid) => grid.querySelector("#ytTodayDoneGroup") || grid.querySelector(".btn-create-playlist-trigger") || null,
    matchCard: (wrapper, q) => {
      const tid = wrapper.getAttribute("data-test-id");
      const cat = catalogMap.get(String(tid));
      const title = (wrapper.querySelector(".set-tile-title")?.innerText || cat?.test_title || "").toLowerCase();
      const subj = (cat?.subject || "").toLowerCase();
      const topic = (cat?.topic || "").toLowerCase();
      return !q || title.includes(q) || subj.includes(q) || topic.includes(q);
    }
  },
  library: {
    getOpen: () => isLibTopicSearchOpen,
    setOpen: (v) => { isLibTopicSearchOpen = v; },
    getQuery: () => libTopicSearchQuery,
    setQuery: (v) => { libTopicSearchQuery = v; },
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

function toggleStageSearchByScope(scope, openState) {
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

function clearDeskStageSearchByScope(scope) {
  const cfg = STAGE_SEARCH_CONFIG[scope];
  if (!cfg) return;
  const deskInp = document.getElementById(cfg.deskInputId);
  if (deskInp) {
    deskInp.value = "";
    deskInp.focus();
  }
  filterStageSetsByScope(scope, "");
}

function filterStageSetsByScope(scope, rawQuery) {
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
  grid.querySelectorAll(cfg.cardSelector).forEach(el => {
    const matched = cfg.matchCard(el, q);
    el.style.display = matched ? "" : "none";
    if (matched) visible++;
  });

  if (scope === "dashboard") {
    const doneGroup = grid.querySelector("#ytTodayDoneGroup");
    if (doneGroup) {
      const doneCards = Array.from(doneGroup.querySelectorAll(cfg.cardSelector));
      const doneVisible = doneCards.filter(el => el.style.display !== "none").length;
      const cntEl = doneGroup.querySelector("#ytTodayDoneCount");
      if (cntEl) cntEl.innerText = String(q ? doneVisible : doneCards.length);
      if (q) {
        doneGroup.style.display = doneVisible > 0 ? "" : "none";
        if (doneVisible > 0) doneGroup.classList.remove("is-collapsed");
      } else {
        doneGroup.style.display = "";
        doneGroup.classList.toggle("is-collapsed", isTodayCompletedCollapsed);
      }
    }
  }

  let emptyEl = document.getElementById(cfg.emptyId);
  if (q && visible === 0) {
    if (!emptyEl) {
      emptyEl = document.createElement("div");
      emptyEl.id = cfg.emptyId;
      emptyEl.style.cssText = "text-align:center; padding:26px 14px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;";
      grid.insertBefore(emptyEl, cfg.getEmptyAnchor(grid));
    }
    emptyEl.innerText = `No sets found matching "${normalized.trim()}"`;
  } else if (emptyEl) {
    emptyEl.remove();
  }
}

function buildStageTopBarHtml({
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

function buildStageFilterBarHtml({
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

function buildCatalogSetCardHtml(testId, options = {}) {
  const {
    fallbackSubject = "",
    isRollover = false,
    playlistContext = null,
    isStagingQueue = false,
    isTodayChecklist = false,
    isSelectionMode = false,
    showDomainTag = false
  } = options;


  const meta = getSetScoreMeta(testId);
  if (!meta.setCat) return "";

  const subj = (meta.setCat.subject || fallbackSubject || "GEN").trim();
  const topicLabel = (meta.setCat.topic || "").trim();
  const domainCrumbHtml = showDomainTag
    ? `<div class="set-domain-crumb" title="${subj}${topicLabel ? " › " + topicLabel : ""}">${subj}${topicLabel ? " › " + topicLabel : ""}</div>`
    : "";
  const subCode = subj.substring(0, 4).toUpperCase();

  if (isSelectionMode) {
    const inTarget = targetPlaylistForSelection && userPlaylistItems.some(
      pi => String(pi.playlist_id) === String(targetPlaylistForSelection.id) && String(pi.test_id) === String(testId)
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

  const isPinned = isSetPinned(testId);
  const thumbPinBadge = isPinned
    ? `<span class="yt-media-pin-badge" title="Pinned to Top">${getPinnedRedSvg(10, 1.3)}</span>`
    : "";
  const metaPinTag = isPinned
    ? `<span class="set-meta-pin-tag" title="Pinned to Top">${getPinnedRedSvg(11, 1.3)} Pinned</span>`
    : "";
  const doneToday = isTodayChecklist && isSetAttemptedToday(testId);
  const rolloverTagHtml = (!doneToday && isRollover) ? `<span class="set-rollover-tag">⚠️ ROLLOVER</span>` : "";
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
    scoreLine = `<span class="set-best-score" style="color:${meta.bestPct >= 100 ? 'var(--success-dark)' : 'var(--warning-dark)'}; font-weight:700;">★ ${fmtBest}/${meta.maxMarks} (${Math.round(meta.bestPct)}%)</span><span class="set-att-pill" title="${attTitle}">${attCount} att</span>`;
  }


  const starredPl = getSystemPlaylist("Starred Sets");
  const isStarred = starredPl && userPlaylistItems.some(pi => String(pi.playlist_id) === String(starredPl.id) && String(pi.test_id) === String(testId));
  const pNameSafe = playlistContext ? playlistContext.name.replace(/'/g, "\\'") : "";
  const threeDotsOnclick = playlistContext
    ? `openThreeDotsMenu(event, ${testId}, '${playlistContext.id}', '${pNameSafe}')`
    : `openThreeDotsMenu(event, ${testId}, null, null)`;

  const ctaLabel = (isTodayChecklist && (doneToday || meta.isAtt))
    ? "Revise →"
    : (meta.isAtt ? "Retake →" : "Start →");
  const footerRight = (playlistContext && isStagingQueue)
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

function renderStageSetCardHtml(item, pName, isStagingQueue = false, isTodayChecklist = false) {
  return buildCatalogSetCardHtml(item.test_id, {
    fallbackSubject: "GEN",
    isRollover: Boolean(item.is_rollover),
    playlistContext: { id: item.playlist_id, name: pName },
    isStagingQueue,
    isTodayChecklist
  });
}


window.cancelLibrarySelectionMode = async function() { 
  const targetName = targetPlaylistForSelection?.name || "Playlist";
  const targetId = targetPlaylistForSelection?.id;
  const stagedCount = userPlaylistItems.filter(pi => String(pi.playlist_id) === String(targetId)).length;
  librarySelectionMode = false; 
  targetPlaylistForSelection = null; 
  hubSubjectSearchQuery = "";

  const dock = document.getElementById("libraryFloatingDock"); 
  if (dock) dock.style.display = "none"; 
  const scroller = document.getElementById("stagingDomainScroller"); 
  if (scroller) scroller.style.display = "none";

  const toast = document.getElementById("selectionToast");
  if (toast) {
    toast.classList.remove("show");
    toast.style.display = "none";
  }

  document.body.classList.remove("staging-active");
  renderSubjectHubGrid();
  switchView('viewDashboard');
  updateBottomNav(document.getElementById('navHomeBtn'));

  if (stagedCount > 0) {
    showSelectionToast(`✓ ${targetName} updated (${stagedCount} Sets ready)`);
  } else {
    showSelectionToast(`✓ ${targetName} queue updated`);
  }

  await fetchPlaylistsAndCheckRollover();
  if (activeSubject) libraryExplorerDirty = true;
  if (!autoExpandPlaylistCard(targetName)) await renderHomePlaylists();
};

window.toggleDirectStaging = async function(testId, btnEl = null) {
  if (!librarySelectionMode || !targetPlaylistForSelection || !currentCandidate) return;
  const pId = targetPlaylistForSelection.id;
  const pName = targetPlaylistForSelection.name;
  const roll = currentCandidate.roll_number;

  const inTarget = userPlaylistItems.some(pi => String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId));
  const btn = btnEl || document.getElementById(`btnStage_${testId}`);
    if (inTarget) {
    userPlaylistItems = userPlaylistItems.filter(pi => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId)));
    if (btn) {
      btn.classList.remove("saved");
      btn.innerHTML = `${bookmarkOutlineSvg} <span class="stage-label">Save to playlist</span>`;
    }
    appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);
    showSelectionToast(`Removed from "${pName}"`);
    try {
      const { error } = await supabaseClient.from("playlist_items").delete().eq("playlist_id", pId).eq("test_id", testId).eq("student_roll", roll);
      if (error) throw error;
    } catch (err) {
      console.error("Remove from playlist error:", err);
      userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
      appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);
      if (btn) {
        btn.classList.add("saved");
        btn.innerHTML = `${bookmarkFilledSvg} <span class="stage-label">Saved to playlist</span>`;
      }
      updateStagingDockUI();
      showSelectionToast("Network sync failed. Reverted.");
    }
  } else {
    userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
    appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);
    if (btn) {
      btn.classList.add("saved");
      btn.innerHTML = `${bookmarkFilledSvg} <span class="stage-label">Saved to playlist</span>`;
    }
    showSelectionToast(`Added to "${pName}"`);
    try {
      const { error } = await supabaseClient.from("playlist_items").insert({ playlist_id: pId, test_id: testId, student_roll: roll });
      if (error) throw error;
    } catch (err) {
      console.error("Add to playlist error:", err);
      userPlaylistItems = userPlaylistItems.filter(pi => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId)));
      appStorage.setJSON("cache_playlist_items_" + roll, userPlaylistItems);
      if (btn) {
        btn.classList.remove("saved");
        btn.innerHTML = `${bookmarkOutlineSvg} <span class="stage-label">Save to playlist</span>`;
      }
      updateStagingDockUI();
      showSelectionToast("Network sync failed. Reverted.");
    }
  }

  updateStagingDockUI();
};

let currentThreeDotsPlaylistContext = null, currentThreeDotsWrapper = null;

window.openThreeDotsMenu = function(event, testId, playlistId = null, playlistName = null) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  currentThreeDotsTestId = testId; 
  currentThreeDotsPlaylistContext = (playlistId && playlistName) ? { playlistId, playlistName } : null;
  currentThreeDotsWrapper = event?.target?.closest('.swipe-item-wrapper') || null;
  closePlaylistActionMenu();
  const menu = document.getElementById("threeDotsMenu"), overlay = document.getElementById("threeDotsMenuOverlay"); 
  if (!menu || !overlay) return;

  const labelPinSet = document.getElementById("labelPopupPinSet");
  const iconPinSet = document.getElementById("iconPopupPinSet");
  const pinnedNow = isSetPinned(testId);
  if (labelPinSet) labelPinSet.innerText = pinnedNow ? "Unpin Set" : "Pin to Top";
  if (iconPinSet) {
    iconPinSet.innerHTML = getPinOutlineSvg(15, pinnedNow);
  }
  const btnRemove = document.getElementById("btnPopupRemoveFromPlaylist"), labelRemove = document.getElementById("labelPopupRemoveFromPlaylist");
  if (btnRemove && labelRemove) {
    if (currentThreeDotsPlaylistContext) {
      const friendlyNames = { 'Today': "Today's Payload", 'Tomorrow': "Tomorrow's Queue", 'This Week': "This Week Backlog", 'Starred Sets': "Starred Sets" };
      labelRemove.innerText = `Remove from ${friendlyNames[playlistName] || playlistName}`;
      btnRemove.style.display = "flex";
    } else { btnRemove.style.display = "none"; }
  }

  openAnchoredPopupMenu(event.currentTarget, menu, overlay, 190, currentThreeDotsPlaylistContext ? 112 : 76);
};

window.closeThreeDotsMenu = function() {
  closeAnchoredPopupMenu("threeDotsMenu", "threeDotsMenuOverlay");
  currentThreeDotsPlaylistContext = null;
  currentThreeDotsWrapper = null;
};

window.triggerPinSetFromMenu = function() {
  const tId = currentThreeDotsTestId;
  closeThreeDotsMenu();
  if (tId !== null && tId !== undefined) togglePinSet(tId);
};

window.triggerBottomSheetFromMenu = function() { 
  const tId = currentThreeDotsTestId; closeThreeDotsMenu(); if (tId) openPlaylistBottomSheet(tId); 
};

window.triggerRemoveFromPlaylistFromMenu = function(event) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  if (!currentThreeDotsTestId || !currentThreeDotsPlaylistContext) return;
  const { playlistId, playlistName } = currentThreeDotsPlaylistContext, testId = currentThreeDotsTestId, wrapper = currentThreeDotsWrapper;
  closeThreeDotsMenu();
  executeSwipeRemove(playlistId, testId, playlistName, wrapper);
};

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

function renderMatrixCompilingState(isCompact = true) {
  const skeletonsHtml = Array.from({ length: 6 }, () => isCompact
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

// 🚀 SUBJECT MASTERY STATS HELPER (DRY COMPILER)
function getSubjectMasteryStats(subName) {
  const clean = (subName || "General Studies").trim().toLowerCase();
  const subSets = catalogBySubjectMap.get(clean) || [];
  let masteredCount = 0;
  let totalAtt = 0;
  let sumPct = 0;
  let attemptedSets = 0;

  subSets.forEach(setItem => {
    const meta = getSetScoreMeta(setItem.test_id);
    if (meta.isAtt) {
      totalAtt += meta.attempts.length;
      attemptedSets++;
      sumPct += meta.bestPct;
      if (meta.status === 'mastered') masteredCount++;
    }
  });

  const totalSets = subSets.length;
  const remaining = totalSets - masteredCount;
  const attemptedPct = totalSets > 0 ? Math.round((attemptedSets / totalSets) * 100) : 0;
  const progPct = totalSets > 0 ? Math.round((masteredCount / totalSets) * 100) : 0;
  const avgAcc = attemptedSets > 0 ? Math.round(sumPct / attemptedSets) : 0;

  return { subSets, totalSets, attemptedSets, attemptedPct, masteredCount, remaining, progPct, avgAcc, totalAtt };
}

// 🚀 SUBJECT & SUBTOPIC 3-DOTS ACTION MENU CONTROLLER (PIN / UNPIN)
window.openSubjectActionMenu = function(event, subName) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  closeAllOverlaysAndPopups();
  activeSubjectMenuTarget = { type: "subject", subName };

  const menu = document.getElementById("subjectActionMenu");
  const overlay = document.getElementById("subjectActionMenuOverlay");
  const labelPin = document.getElementById("labelSubjectPin");
  const iconPin = document.getElementById("iconSubjectPin");
  if (!menu) return;

  const isPinned = isSubjectPinned(subName);
  if (labelPin) labelPin.innerText = isPinned ? "Unpin Subject" : "Pin to Top";
  if (iconPin) iconPin.innerHTML = getPinOutlineSvg(15, isPinned);

  openAnchoredPopupMenu(event.currentTarget, menu, overlay, 145, 36, 4, 12);
};

window.openSubtopicActionMenu = function(event, subName, topicName) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  closeAllOverlaysAndPopups();
  activeSubjectMenuTarget = { type: "subtopic", subName, topicName };

  const menu = document.getElementById("subjectActionMenu");
  const overlay = document.getElementById("subjectActionMenuOverlay");
  const labelPin = document.getElementById("labelSubjectPin");
  const iconPin = document.getElementById("iconSubjectPin");
  if (!menu) return;

  const isPinned = isSubtopicPinned(subName, topicName);
  if (labelPin) labelPin.innerText = isPinned ? "Unpin Subtopic" : "Pin to Top";
  if (iconPin) iconPin.innerHTML = getPinOutlineSvg(15, isPinned);

  openAnchoredPopupMenu(event.currentTarget, menu, overlay, 150, 36, 4, 12);
};

window.closeSubjectActionMenu = function() {
  closeAnchoredPopupMenu("subjectActionMenu", "subjectActionMenuOverlay");
  activeSubjectMenuTarget = null;
};

window.togglePinSubjectFromMenu = function() {
  const target = activeSubjectMenuTarget;
  closeSubjectActionMenu();
  if (!target) return;

  if (target.type === "subtopic") {
    window.togglePinSubtopic(target.subName, target.topicName);
    return;
  }

  const subName = typeof target === "string" ? target : target.subName;
  const idx = pinnedState.subjects.indexOf(subName);
  if (idx > -1) {
    pinnedState.subjects.splice(idx, 1);
    showSelectionToast(`Unpinned "${subName}"`);
  } else {
    pinnedState.subjects.unshift(subName);
    showSelectionToast(`📌 Pinned "${subName}" to top`);
  }

  saveCandidatePinnedState();
  renderSubjectHubGrid();
};
function getSubjectHubViewMode() {
  const saved = appStorage.get("subject_hub_view_mode");
  if (saved === "compact" || saved === "grid") return saved;
  return window.innerWidth <= 768 ? "compact" : "grid";
}

window.setSubjectHubViewMode = function(mode) {
  const next = mode === "compact" ? "compact" : "grid";
  appStorage.set("subject_hub_view_mode", next);
  renderSubjectHubGrid(true);
};

window.toggleSubjectHubViewMode = function() {
  setSubjectHubViewMode(getSubjectHubViewMode() === "compact" ? "grid" : "compact");
};


window.setHubSubjectFilter = function(filterKey) {
  hubSubjectFilter = filterKey || "all";
  renderSubjectHubGrid(true);
};

let _hubSearchDebounce = null;
let _hubSearchBlurTimer = null;

window.filterHubSubjects = function(rawQuery, immediate = false) {
  hubSubjectSearchQuery = String(rawQuery || "");
  const clearBtn = document.getElementById("btnHubSearchClear");
  const isFocused = document.getElementById("subjectHubControlBar")?.classList.contains("is-search-focused");
  if (clearBtn) clearBtn.style.display = (hubSubjectSearchQuery.trim() || isFocused) ? "inline-flex" : "none";

  if (_hubSearchDebounce) clearTimeout(_hubSearchDebounce);
  if (immediate || !hubSubjectSearchQuery.trim()) {
    renderSubjectHubGrid(true);
  } else {
    _hubSearchDebounce = setTimeout(() => renderSubjectHubGrid(true), 120);
  }
};

window.clearHubSubjectSearch = function() {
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
};

window.setHubSearchFocusState = function(isFocused) {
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
};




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

function getCustomMockPoolStats(subName, poolFilter = "all") {
  const clean = (subName || "General Studies").trim().toLowerCase();
  if (poolFilter === "starred") {
    const starredItems = (userStarredQuestions || []).filter(
      s => (s.subject || "General Studies").trim().toLowerCase() === clean
    );
    const distinctSets = new Set(starredItems.map(s => String(s.test_id || "")).filter(Boolean));
    return {
      matchingSets: [],
      starredItems,
      setCount: distinctSets.size,
      totalQuestions: starredItems.length
    };
  }
    const allSets = catalogBySubjectMap.get(clean) || [];
    const matchingSets = allSets.filter(s => {
    const isAtt = getSetScoreMeta(s.test_id).isAtt;
    if (poolFilter === "unattempted") return !isAtt;
    if (poolFilter === "attempted") return isAtt;
    return true;
  });
  const totalQuestions = matchingSets.reduce((sum, s) => sum + (s.total_questions || 10), 0);
  return { matchingSets, setCount: matchingSets.length, totalQuestions };
}

window.openCustomMockModal = function() {
  if (!catalogData.length) {
    return showAppNoticeModal("Catalog Loading", "Please Wait", "Subject catalog is still loading. Try again in a moment.", "⏳", "Dismiss");
  }

  const subjects = getSortedCatalogSubjects();
  Object.keys(customMockConfig.selectedSubjects).forEach(k => {
    if (!subjects.includes(k)) delete customMockConfig.selectedSubjects[k];
  });

  let modal = document.getElementById("customMockModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "customMockModal";
    modal.className = "tcs-modal-overlay";
    modal.style.zIndex = "3250";
    modal.onclick = (e) => { if (e.target === modal) closeCustomMockModal(); };
    document.body.appendChild(modal);
  }

  modal.style.setProperty("display", "flex", "important");
  modal.style.pointerEvents = "auto";
  renderCustomMockModalBody();
};

window.closeCustomMockModal = function() {
  const modal = document.getElementById("customMockModal");
  if (modal) {
    modal.style.setProperty("display", "none", "important");
    modal.style.pointerEvents = "none";
  }
};

window.setCustomMockPoolFilter = function(poolKey) {
  customMockConfig.poolFilter = poolKey || "all";
  renderCustomMockModalBody();
};

window.setCustomMockOrderMode = function(orderKey) {
  customMockConfig.orderMode = orderKey || "mixed";
  renderCustomMockModalBody();
};

window.toggleCustomMockSubject = function(subName) {
  if (customMockConfig.selectedSubjects[subName]) {
    delete customMockConfig.selectedSubjects[subName];
  } else {
    const activeCount = Object.keys(customMockConfig.selectedSubjects).length;
    if (activeCount >= 6) {
      return showSelectionToast("⚠️ Maximum 6 subjects allowed per mock");
    }
    customMockConfig.selectedSubjects[subName] = 25;
  }
  renderCustomMockModalBody();
};

window.updateCustomMockSubjectCount = function(subName, countVal) {
  const num = parseInt(countVal, 10) || 25;
  customMockConfig.selectedSubjects[subName] = num;
  renderCustomMockModalBody();
};

function renderCustomMockModalBody() {
  const modal = document.getElementById("customMockModal");
  if (!modal || modal.style.display === "none") return;

  const subjects = getSortedCatalogSubjects();

  let selectedSubCount = 0;
  let totalTargetQs = 0;

  const rowsHtml = subjects.map(subName => {
    const safeSub = subName.replace(/'/g, "\\'");
    const poolStats = getCustomMockPoolStats(subName, customMockConfig.poolFilter);
    const isSelected = Boolean(customMockConfig.selectedSubjects[subName]);
    const chosenCount = customMockConfig.selectedSubjects[subName] || 25;
    const effectiveQs = Math.min(chosenCount, poolStats.totalQuestions);

    if (isSelected && effectiveQs > 0) {
      selectedSubCount++;
      totalTargetQs += effectiveQs;
    }

    const countOptions = [10, 15, 20, 25, 30, 40, 50].map(val =>
      `<option value="${val}" ${chosenCount === val ? "selected" : ""}>${val} Qs</option>`
    ).join("");

    return `
      <div class="custom-mock-sub-row ${isSelected ? "is-selected" : ""}">
        <div class="custom-mock-sub-left" onclick="toggleCustomMockSubject('${safeSub}')">
          <span class="custom-mock-check">${isSelected ? "✓" : ""}</span>
          <div class="custom-mock-sub-info">
            <span class="custom-mock-sub-title">${subName}</span>
            <span class="custom-mock-sub-meta">${customMockConfig.poolFilter === "starred" ? `${poolStats.totalQuestions} Starred Qs available` : `${poolStats.setCount} Sets • ${poolStats.totalQuestions} Qs available`}</span>
          </div>
        </div>
        <select class="custom-mock-q-select" ${!isSelected || poolStats.totalQuestions === 0 ? "disabled" : ""} onchange="updateCustomMockSubjectCount('${safeSub}', this.value)">
          ${countOptions}
        </select>
      </div>
    `;
  }).join("");

  const durationMins = Math.max(5, Math.ceil(totalTargetQs * 0.6));
  const minRequiredQs = customMockConfig.poolFilter === "starred" ? 4 : 5;
  const canLaunch = selectedSubCount >= 1 && totalTargetQs >= minRequiredQs;

  let sheet = modal.querySelector(".custom-mock-sheet");
  if (!sheet) {
    modal.innerHTML = `<div class="custom-mock-sheet"></div>`;
    sheet = modal.querySelector(".custom-mock-sheet");
  }

  const prevScrollTop = sheet.querySelector(".custom-mock-subjects-list")?.scrollTop || 0;
  const mockLayersSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
  const subLabel = selectedSubCount === 1 ? "Subject" : "Subjects";
  const footerHint = selectedSubCount === 0
    ? "Select 1+ subject"
    : (selectedSubCount === 1 ? "All-topics sectional mix" : "Multi-subject full paper");

  sheet.innerHTML = `
    <div class="bottom-sheet-drag-handle hide-on-desktop" onclick="closeCustomMockModal()"></div>
    <div class="custom-mock-header">
      <div class="bottom-sheet-title-group">
        <span class="bottom-sheet-badge">SECTIONAL & FULL-PAPER SIMULATOR</span>
        <h4 class="bottom-sheet-title" style="display:flex; align-items:center; gap:7px;">${mockLayersSvg}<span>Custom Mock Builder</span></h4>
      </div>
      <button type="button" class="btn-close-sheet" onclick="closeCustomMockModal()">✕</button>
    </div>
    <div class="custom-mock-controls">
      <div class="custom-mock-control-row">
        <span class="custom-mock-control-label">Question Pool:</span>
        <div class="audit-filter-chips">
          <button type="button" class="yt-chip ${customMockConfig.poolFilter === "all" ? "active" : ""}" onclick="setCustomMockPoolFilter('all')">All Sets</button>
          <button type="button" class="yt-chip ${customMockConfig.poolFilter === "unattempted" ? "active" : ""}" onclick="setCustomMockPoolFilter('unattempted')">⚡ Unattempted</button>
          <button type="button" class="yt-chip ${customMockConfig.poolFilter === "attempted" ? "active" : ""}" onclick="setCustomMockPoolFilter('attempted')">🔄 Attempted</button>
          <button type="button" class="yt-chip ${customMockConfig.poolFilter === "starred" ? "active" : ""}" onclick="setCustomMockPoolFilter('starred')">⭐ Starred Only</button>
        </div>
      </div>
      <div class="custom-mock-control-row">
        <span class="custom-mock-control-label">Paper Order:</span>
        <div class="audit-filter-chips">
          <button type="button" class="yt-chip ${customMockConfig.orderMode === "mixed" ? "active" : ""}" onclick="setCustomMockOrderMode('mixed')">🔀 Mixed Shuffle</button>
          <button type="button" class="yt-chip ${customMockConfig.orderMode === "sections" ? "active" : ""}" onclick="setCustomMockOrderMode('sections')">📑 Subject Sections</button>
        </div>
      </div>
    </div>
    <div class="custom-mock-subjects-list">${rowsHtml}</div>
    <div class="custom-mock-footer">
      <div class="custom-mock-summary-stack">
        <span class="custom-mock-total-val">${selectedSubCount} ${subLabel} • ${totalTargetQs} Qs</span>
        <span class="custom-mock-total-sub">⏱️ ${durationMins}m Duration • ${footerHint}</span>
      </div>
      <button type="button" class="btn-primary" id="btnLaunchCustomMock" ${!canLaunch ? "disabled style='opacity:0.5; cursor:not-allowed;'" : ""} onclick="launchCustomMultiSubjectMock()">
        Launch Mock ➔
      </button>
    </div>
  `;

  const updatedListEl = sheet.querySelector(".custom-mock-subjects-list");
  if (updatedListEl && prevScrollTop > 0) {
    updatedListEl.scrollTop = prevScrollTop;
  }
}

// 🔀 TOPIC-BALANCED ROUND-ROBIN PICKER (ENSURES WIDE TOPIC COVERAGE)
function pickBalancedByTopic(items, limit, getTopicFn) {
  if (!Array.isArray(items) || items.length <= limit) return shuffleArray(items || []);
  const buckets = new Map();
  items.forEach(item => {
    const key = String(getTopicFn(item) || "General").trim().toLowerCase();
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  });
  const topicQueues = shuffleArray(Array.from(buckets.values()).map(arr => shuffleArray(arr)));
  const picked = [];
  let round = 0;
  while (picked.length < limit) {
    let addedInRound = false;
    for (let i = 0; i < topicQueues.length && picked.length < limit; i++) {
      if (round < topicQueues[i].length) {
        picked.push(topicQueues[i][round]);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round++;
  }
  return shuffleArray(picked);
}

window.launchCustomMultiSubjectMock = async function() {
  const launchBtn = document.getElementById("btnLaunchCustomMock");
  if (launchBtn) {
    launchBtn.innerText = "Compiling Paper...";
    launchBtn.disabled = true;
  }

  try {
    const subjects = getSortedCatalogSubjects();

    let compiledQuestions = [];
    const sectionsMeta = [];
    const seenQIds = new Set();

    if (customMockConfig.poolFilter === "starred") {
      const starredPlan = [];
      const allPickedMeta = [];
      subjects.forEach(subName => {
        if (!customMockConfig.selectedSubjects[subName]) return;
        const targetCount = customMockConfig.selectedSubjects[subName] || 25;
        const poolStats = getCustomMockPoolStats(subName, "starred");
        if (!poolStats.starredItems?.length) return;
        const picked = pickBalancedByTopic(poolStats.starredItems, targetCount, m => m.topic);
        starredPlan.push({ subName, picked });
        allPickedMeta.push(...picked);
      });

      if (starredPlan.length < 1) {
        throw new Error("Please select at least 1 subject with starred questions.");
      }

      await hydrateStarredQuestionIds(allPickedMeta.map(m => m.question_id));

      starredPlan.forEach(({ subName, picked }) => {
        const subQuestions = [];
        picked.forEach((meta, i) => {
          const qIdStr = String(meta.question_id);
          if (seenQIds.has(qIdStr)) return;
          const qData = _questionHydrationCache.get(qIdStr);
          if (!qData) return;
          seenQIds.add(qIdStr);
          const opts = parseQuestionOptions(qData.options);
          subQuestions.push({
            qNum: i + 1,
            id: String(qData.id),
            subject: subName,
            topic: meta.topic || "",
            testId: meta.test_id || "",
            testTitle: meta.test_title || "",
            content: qData.content,
            options: opts,
            correctAnswer: getNormalizedCorrectAnswerId(qData.correct_answer, opts),
            explanation: qData.explanation
          });
        });

        if (subQuestions.length > 0) {
          sectionsMeta.push({
            name: subName,
            startIndex: compiledQuestions.length,
            count: subQuestions.length
          });
          compiledQuestions = compiledQuestions.concat(subQuestions);
        }
      });

      if (compiledQuestions.length < 4) {
        throw new Error("Not enough valid starred questions found for this selection.");
      }
    } else {
      const activeSelectedCount = subjects.filter(s => Boolean(customMockConfig.selectedSubjects[s])).length;
      const isSingleSubject = activeSelectedCount === 1;
      const maxSetsPerSubject = isSingleSubject ? 12 : Math.max(4, Math.floor(24 / Math.max(1, activeSelectedCount)));
      const plan = [];
      const pickedTestMetaMap = new Map();

      subjects.forEach(subName => {
        if (!customMockConfig.selectedSubjects[subName]) return;
        const targetCount = customMockConfig.selectedSubjects[subName] || 25;
        const poolStats = getCustomMockPoolStats(subName, customMockConfig.poolFilter);
        if (!poolStats.matchingSets.length) return;

        // Round-robin across topics so single-subject & multi-subject mocks cover diverse chapters
        const topicBuckets = new Map();
        poolStats.matchingSets.forEach(s => {
          const tKey = (s.topic || "Core Practice").trim().toLowerCase();
          if (!topicBuckets.has(tKey)) topicBuckets.set(tKey, []);
          topicBuckets.get(tKey).push(s);
        });
        const topicQueues = shuffleArray(Array.from(topicBuckets.values()).map(arr => shuffleArray(arr)));

        const chosenSets = [];
        let accumulated = 0;
        const desiredAccum = isSingleSubject
          ? Math.max(targetCount * 2, targetCount + 25)
          : targetCount + 15;
        let round = 0;

        while (chosenSets.length < maxSetsPerSubject && chosenSets.length < poolStats.matchingSets.length) {
          let addedInRound = false;
          for (let i = 0; i < topicQueues.length && chosenSets.length < maxSetsPerSubject; i++) {
            if (round < topicQueues[i].length) {
              const s = topicQueues[i][round];
              chosenSets.push(s);
              pickedTestMetaMap.set(String(s.test_id), s);
              accumulated += (s.total_questions || 10);
              addedInRound = true;
              // Round 0 mein har topic se kam se kam 1 set lene ki koshish karein (within cap)
              if (round > 0 && accumulated >= desiredAccum) break;
            }
          }
          if (!addedInRound || (round > 0 && accumulated >= desiredAccum)) break;
          if (round === 0 && accumulated >= desiredAccum && chosenSets.length >= Math.min(topicQueues.length, maxSetsPerSubject)) break;
          round++;
        }

        plan.push({ subName, targetCount, chosenSets });
      });

      if (plan.length < 1) {
        throw new Error("Please select at least 1 subject with available questions.");
      }

      const allTestIds = Array.from(pickedTestMetaMap.keys());
      const { data: sectionsData, error: secErr } = await supabaseClient
        .from("test_sections")
        .select("id, test_id")
        .in("test_id", allTestIds);
      if (secErr || !sectionsData?.length) {
        throw new Error("Could not load test sections for selected subjects.");
      }

      const sectionToTestId = new Map();
      const seenTestIds = new Set();
      sectionsData.forEach(sec => {
        const tid = String(sec.test_id);
        if (!seenTestIds.has(tid)) {
          seenTestIds.add(tid);
          sectionToTestId.set(String(sec.id), tid);
        }
      });

      const sectionIds = Array.from(sectionToTestId.keys());
      const qRows = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data: chunk, error: qErr } = await supabaseClient
          .from("test_section_questions")
          .select(`section_id, question_number, questions (id, content, options, correct_answer, explanation)`)
          .in("section_id", sectionIds)
          .order("section_id", { ascending: true })
          .order("question_number", { ascending: true })
          .range(from, from + step - 1);
        if (qErr) {
          throw new Error("Could not load questions from selected sets.");
        }
        if (!chunk || chunk.length === 0) break;
        qRows.push(...chunk);
        if (chunk.length < step) break;
        from += step;
      }
      if (!qRows.length) {
        throw new Error("Could not load questions from selected sets.");
      }


      const questionsByTestId = new Map();
      qRows.forEach(row => {
        const tid = sectionToTestId.get(String(row.section_id));
        if (!tid) return;
        const q = Array.isArray(row.questions) ? row.questions[0] : row.questions;
        if (!q) return;
        if (!questionsByTestId.has(tid)) questionsByTestId.set(tid, []);
        questionsByTestId.get(tid).push({ qNumRaw: row.question_number, q });
      });

      plan.forEach(({ subName, targetCount, chosenSets }) => {
        const subPool = [];
        chosenSets.forEach(catSet => {
          const tid = String(catSet.test_id);
          const rows = questionsByTestId.get(tid) || [];
          rows.forEach(({ qNumRaw, q }) => {
            const qIdStr = String(q.id);
            if (seenQIds.has(qIdStr)) return;
            seenQIds.add(qIdStr);
            const opts = parseQuestionOptions(q.options);
            subPool.push({
              qNum: qNumRaw,
              id: q.id,
              subject: subName,
              topic: (catSet.topic || "").trim(),
              testId: tid,
              testTitle: catSet.test_title || "",
              content: q.content,
              options: opts,
              correctAnswer: getNormalizedCorrectAnswerId(q.correct_answer, opts),
              explanation: q.explanation
            });
          });
        });

        const pickedForSubject = pickBalancedByTopic(subPool, targetCount, q => q.topic);
        if (pickedForSubject.length > 0) {
          sectionsMeta.push({
            name: subName,
            startIndex: compiledQuestions.length,
            count: pickedForSubject.length
          });
          compiledQuestions = compiledQuestions.concat(pickedForSubject);
        }
      });

      if (compiledQuestions.length < 5) {
        throw new Error("Not enough unique questions found for this selection.");
      }
    }

    const isMultiSubject = sectionsMeta.length > 1;
    const isSectionsOrder = isMultiSubject && customMockConfig.orderMode === "sections";
    if (!isSectionsOrder) {
      compiledQuestions = shuffleArray(compiledQuestions);
    }
    compiledQuestions.forEach((q, idx) => { q.qNum = idx + 1; });

    const totalQs = compiledQuestions.length;
    const durationMins = Math.max(5, Math.ceil(totalQs * 0.6));
    const subSummary = sectionsMeta.map(s => s.name).join(" • ");
    const mockTitle = isMultiSubject
      ? (customMockConfig.poolFilter === "starred"
          ? `Starred Mock (${sectionsMeta.length} Subjects)`
          : `Custom Mock (${sectionsMeta.length} Subjects)`)
      : (customMockConfig.poolFilter === "starred"
          ? `${sectionsMeta[0].name} Starred Mock`
          : `${sectionsMeta[0].name} Mixed Mock`);
    const defaultSectionLabel = isMultiSubject
      ? (isSectionsOrder ? sectionsMeta[0].name : "Mixed Multi-Subject")
      : `${sectionsMeta[0].name} (All Topics)`;

    closeCustomMockModal();
    setSprintTimerSetting(0);
    mountExamSession({
      id: -6,
      title: mockTitle,
      subject: subSummary,
      sections: isSectionsOrder ? sectionsMeta : null,
      total_duration_minutes: durationMins
    }, compiledQuestions, defaultSectionLabel);
  } catch (err) {
    showAppNoticeModal("Custom Mock Error", "Could Not Build Paper", err.message, "⚠️", "Dismiss");
  } finally {
    if (launchBtn) {
      launchBtn.innerText = "Launch Mock ➔";
      launchBtn.disabled = false;
    }
  }
};

function renderSubjectHubGrid(preserveSearchFocus = false) {
  libraryHubDirty = false;
  const container = document.getElementById("subjectHubContainer"); 
  if (!container) return;
  if (!catalogData.length) return;

  const pinnedSet = new Set(pinnedState.subjects);
  const viewMode = getSubjectHubViewMode();

  const allSorted = getSortedCatalogSubjects();
  const subjects = [
    ...allSorted.filter(s => pinnedSet.has(s)),
    ...allSorted.filter(s => !pinnedSet.has(s))
  ];


  // 1. Pre-compute status & metrics for accurate filter chip counts
  let inProgCnt = 0, untestedCnt = 0, masteredCnt = 0;
  const enriched = subjects.map(subName => {
    const stats = getSubjectMasteryStats(subName);
    const isPinned = pinnedSet.has(subName);
    let statusKey = "untested";
    let sClass = "pill-untested", sText = "Untested";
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

  // 2. Mount or update Subject Hub Control Bar (Search + Compact/Grid Toggle + Filter Chips)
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
    ].map(c => `<button type="button" class="yt-chip ${hubSubjectFilter === c.key ? "active" : ""}" onclick="setHubSubjectFilter('${c.key}')">${c.label}</button>`).join("");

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
            <button type="button" class="btn-my-notes-trigger" onclick="openMyNotesModal()" title="Open All Subject Notes & Rules">${noteIconSvg}<span>Notes</span><span id="hubMyNotesCount" class="notes-hub-count-badge" style="display:${userNotesRecordsMap.size > 0 ? "inline-flex" : "none"};">${userNotesRecordsMap.size}</span></button>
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
      : '';

    const el = document.createElement("div");

    if (viewMode === "compact") {
      const monoCode = subName.replace(/[^a-zA-Z0-9]/g, "").substring(0, 2).toUpperCase() || "GS";
      const monoStatusCls = statusKey === "mastered" ? "st-mastered" : (statusKey === "progress" ? "st-progress" : "");
      el.className = `subject-compact-row ${isPinned ? 'is-pinned-subject' : ''}`;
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
          <span class="compact-mast-tag ${stats.masteredCount === 0 ? 'is-zero' : ''}" title="Mastered Sets">🏆${stats.masteredCount}</span>
          <span class="compact-acc-tag" title="Avg Accuracy">${stats.avgAcc > 0 ? stats.avgAcc + '%' : '--'}</span>
          <button type="button" class="btn-three-dots btn-subject-dots" onclick="openSubjectActionMenu(event, '${subName.replace(/'/g, "\\'")}')" title="Subject Options">${threeDotsSvg}</button>
        </div>
      `;
    } else {
      el.className = `subject-mastery-tile ${isPinned ? 'is-pinned-subject' : ''}`;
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
          <div class="tile-metric-item"><span class="tile-metric-label">Accuracy</span><span class="tile-metric-value">${stats.avgAcc > 0 ? stats.avgAcc + '%' : '--'}</span></div>
        </div>
        <div class="mobile-bento-stats-row">
          <div class="bento-stat-group">
            <span>✓ ${stats.attemptedSets}/${stats.totalSets}</span>
            <span class="bento-mast-chip ${stats.masteredCount === 0 ? 'is-zero' : ''}">🏆${stats.masteredCount}</span>
          </div>
          <span class="bento-acc-val">${stats.avgAcc > 0 ? stats.avgAcc + '%' : '--'}</span>
        </div>
        <div class="tile-action-footer"><span style="color:var(--text-muted); font-size:11px; font-weight:600;">${stats.totalAtt} Attempts Logged</span><span>Explore Sets ➔</span></div>
      `;
    }

    el.onclick = (e) => {
      if (e.target.closest('.btn-subject-dots')) return;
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

  // 🌐 GLOBAL CROSS-SUBJECT SEARCH MODE (WHEN QUERY IS NON-EMPTY)
  if (q) {
    container.classList.remove("is-compact-view");
    container.classList.add("is-global-search");

    const isMultiWord = q.includes(" ");
    const matchedSubjects = enriched.filter(item => item.subName.toLowerCase().includes(q));

    const topicMap = new Map();
    catalogData.forEach(r => {
      const subName = (r.subject || "General Studies").trim();
      const topicName = (r.topic || "Core Practice").trim();
      const key = makeSubtopicPinKey(subName, topicName);
      if (!topicMap.has(key)) {
        topicMap.set(key, { subName, topicName, sets: [] });
      }
      topicMap.get(key).sets.push(r);
    });

    const matchedTopics = Array.from(topicMap.values())
      .filter(t => isMultiWord
        ? `${t.subName} ${t.topicName}`.toLowerCase().includes(q)
        : t.topicName.toLowerCase().includes(q)
      )
      .sort((a, b) => a.topicName.localeCompare(b.topicName, undefined, { numeric: true, sensitivity: "base" }));

    const allMatchedSets = catalogData
      .filter(r => isMultiWord
        ? `${r.subject} ${r.topic} ${r.test_title}`.toLowerCase().includes(q)
        : (r.test_title || "").toLowerCase().includes(q)
      )
      .sort((a, b) => String(a.test_title || "").localeCompare(String(b.test_title || ""), undefined, { numeric: true, sensitivity: "base" }));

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
      matchedSubjects.forEach(item => listWrap.appendChild(buildSubjectHubCardEl(item)));
      sec.appendChild(listWrap);
      container.appendChild(sec);
    }

    if (matchedTopics.length > 0) {
      const visibleTopics = matchedTopics.slice(0, 12);
      const topicsHtml = visibleTopics.map(t => {
        let masteredCnt = 0;
        t.sets.forEach(s => { if (getSetScoreMeta(s.test_id).status === "mastered") masteredCnt++; });
        const pct = t.sets.length > 0 ? Math.round((masteredCnt / t.sets.length) * 100) : 0;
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
              <div class="yt-folder-meta">${masteredCnt}/${t.sets.length} Mastered • ${pct}%</div>
            </div>
          </div>
        `;
      }).join("");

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
      const setsHtml = visibleSets.map(s => buildCatalogSetCardHtml(s.test_id, {
        fallbackSubject: s.subject || "GEN",
        isSelectionMode: librarySelectionMode,
        showDomainTag: true
      })).join("");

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

  // 📚 DEFAULT SUBJECT HUB VIEW (EMPTY SEARCH)
  container.classList.remove("is-global-search");
  container.classList.toggle("is-compact-view", viewMode === "compact");

  const visibleSubjects = enriched.filter(item => {
    return hubSubjectFilter === "all" || item.statusKey === hubSubjectFilter;
  });

  if (visibleSubjects.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:13px; font-weight:600; grid-column:1 / -1;">No subjects match this filter.</div>`;
    return;
  }

  visibleSubjects.forEach(item => container.appendChild(buildSubjectHubCardEl(item)));
}


window.toggleMastheadSearch = function(isOpen) {
  const def = document.getElementById("mastheadDefaultBar"), bar = document.getElementById("mastheadSearchBar"), inp = document.getElementById("topicSearchInput");
  if (isOpen) { 
    if (def) def.style.display = "none"; 
    if (bar) { bar.style.display = "flex"; if (inp) { inp.value = ""; inp.focus(); } } 
  } else { 
    if (bar) bar.style.display = "none"; 
    if (def) def.style.display = "flex"; 
    if (inp) { inp.value = ""; if (document.getElementById("setsExplorerStage")?.style.display === "block") renderTopicSets(); } 
  }
};

function scrollLibraryViewportTop() {
  const vp = document.querySelector("#viewLibrary .catalog-viewport");
  if (vp) vp.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: "instant" });
}

window.handleLibFolderRowClick = function(el) {
  const encoded = el?.getAttribute("data-topic-enc");
  if (!encoded) return;
  const topicKey = decodeURIComponent(encoded);
  if (el.hasAttribute("data-from-search")) {
    toggleMastheadSearch(false);
  }
  selectLibTopic(topicKey);
};

window.selectLibTopic = function(topicKey) {
  if (activeLibTopicKey !== topicKey) {
    libStageFilter = "all";
    libStageSort = "default";
    libTopicSearchQuery = "";
    isLibTopicSearchOpen = false;
  }
  activeLibTopicKey = topicKey;
  if (window.innerWidth <= 768) {
    openMobileLibTopicStage(topicKey, true);
  } else {
    renderTopicSets();
  }
};

window.openMobileLibTopicStage = function(topicKey, pushHistory = true) {
  if (activeLibTopicKey !== topicKey) {
    libStageFilter = "all";
    libStageSort = "default";
    libTopicSearchQuery = "";
    isLibTopicSearchOpen = false;
  }
  activeLibTopicKey = topicKey;
  isMobileLibTopicOpen = true;
  animateNextMobileLibEntry = true;
  document.body.classList.add("mobile-lib-topic-active");
  renderTopicSets();
  scrollLibraryViewportTop();
  if (pushHistory) {
    history.pushState({ page: "lib-topic", view: "viewLibrary", subView: "setsExplorer", subject: activeSubject, topic: topicKey }, "", "#topic_" + encodeURIComponent(topicKey));
  }
};

window.closeMobileLibTopicStage = function(fromPopState = false) {
  if (!fromPopState && history.state?.page === "lib-topic") {
    return history.back();
  }
  isMobileLibTopicOpen = false;
  libTopicSearchQuery = "";
  activeNotesSearchQuery = "";
  isLibTopicSearchOpen = false;
  document.body.classList.remove("mobile-lib-topic-active");
  renderTopicSets();
  scrollLibraryViewportTop();
};

function buildLibTopicSetsGridHtml(topicName, topicSets) {
  const safeName = topicName.replace(/'/g, "\\'");
  const topicStarPool = !librarySelectionMode ? getStarredTelemetry(activeSubject, topicName).filteredStarred : [];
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

  const visibleSets = orderStageItems(topicSets, false, libStageFilter, libStageSort);
  return (topicStarCardHtml || visibleSets.length > 0)
    ? `${topicStarCardHtml}${visibleSets.map(s => renderLibrarySetRowHtml(s)).join("")}`
    : `<div style="text-align:center; padding:28px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;">No sets match this filter.</div>`;
}

function updateLibStageInPlace() {
  if (!activeSubject || !activeLibTopicKey || activeLibTopicKey.startsWith("__")) return false;
  const stageEl = document.getElementById("ytLibStage");
  const gridEl = stageEl?.querySelector(".yt-stage-grid");
  if (!stageEl || !gridEl) return false;

  const topicKey = `${activeSubject.trim().toLowerCase()}::${activeLibTopicKey.trim().toLowerCase()}`;
  const sets = [...(catalogByTopicMap.get(topicKey) || [])]
    .sort((a, b) => String(a.test_title || "").trim().localeCompare(String(b.test_title || "").trim(), undefined, { numeric: true, sensitivity: "base" }));

  syncStageFilterControlsUI(stageEl, libStageFilter, libStageSort);
  gridEl.innerHTML = buildLibTopicSetsGridHtml(activeLibTopicKey, sets);
  if (libTopicSearchQuery) filterLibTopicStageSets(libTopicSearchQuery);
  return true;
}

window.setLibStageFilter = function(filterKey) {
  const next = filterKey || "all";
  if (libStageFilter === next) return;
  libStageFilter = next;
  if (!updateLibStageInPlace()) renderTopicSets();
};


window.toggleLibTopicSearch = (openState) => {
  toggleStageSearchByScope("library", openState);
  if (activeLibTopicKey === "__notes__" && !isLibTopicSearchOpen && activeNotesSearchQuery) {
    filterSubjectNotesSearch("");
  }
};
window.clearDeskLibTopicSearch = () => clearDeskStageSearchByScope("library");
window.filterLibTopicStageSets = (rawQuery) => {
  if (activeLibTopicKey === "__notes__") return filterSubjectNotesSearch(rawQuery);
  return filterStageSetsByScope("library", rawQuery);
};

window.startNextInLibTopic = function(topicKey) {
  if (topicKey === "__vault__") {
    return openMissionBriefingModal(-3, false, 0);
  }
  const topicMapKey = `${(activeSubject || "").trim().toLowerCase()}::${String(topicKey || "Core Practice").trim().toLowerCase()}`;
  const sets = [...(catalogByTopicMap.get(topicMapKey) || [])]
    .sort((a, b) => String(a.test_title || "").localeCompare(String(b.test_title || ""), undefined, { numeric: true, sensitivity: "base" }));
  if (!sets.length) return;
  const filteredPool = orderStageItems(sets, false, libStageFilter, libStageSort);
  const pool = filteredPool.length ? filteredPool : orderStageItems(sets, false, "all", libStageSort);
  const nextSet = libStageSort === "default"
    ? (pool.find(s => !getSetScoreMeta(s.test_id).isAtt) || pool[0])
    : pool[0];
  openMissionBriefingModal(nextSet.test_id);
};

function renderLibrarySetRowHtml(setItem) {
  return buildCatalogSetCardHtml(setItem.test_id, {
    fallbackSubject: activeSubject || "GEN",
    isSelectionMode: librarySelectionMode
  });
}

window.drillDownToSubject = function(subName, pushHistory = true) {
  activeSubject = (subName || "General Studies").trim();
  activeLibTopicKey = null;
  activeStarredTopicFilter = "all";
  activeNotesTagFilter = "all";
  activeNotesTopicFilter = "all";
  activeNotesSearchQuery = "";
  isMobileLibTopicOpen = false;
  libStageFilter = "all";
  libStageSort = "default";
  libTopicSearchQuery = "";
  isLibTopicSearchOpen = false;
  document.body.classList.remove("mobile-lib-topic-active");

  const hub = document.getElementById("subjectHubStage");
  const exp = document.getElementById("setsExplorerStage");
  const tEl = document.getElementById("explorerSubjectTitle");
  const sEl = document.getElementById("explorerSubjectStats");

  const stats = getSubjectMasteryStats(activeSubject);
  if (tEl) tEl.innerText = activeSubject;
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
    history.pushState({ page: "sets-explorer", view: "viewLibrary", subView: "setsExplorer", subject: activeSubject }, "", "#subject_" + encodeURIComponent(activeSubject));
  }
};

window.returnToSubjectHub = function(fromPopState = false) {
  if (!fromPopState && history.state?.subView === "setsExplorer") return history.back();

  isMobileLibTopicOpen = false;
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
  if (scroller) scroller.style.display = librarySelectionMode ? "flex" : "none";

  renderSubjectHubGrid();
  if (librarySelectionMode) updateStagingDockUI();

  scrollLibraryViewportTop();
  if (!fromPopState) {
    history.replaceState({ page: "main-tab", view: "viewLibrary", subView: "hub" }, "", "#viewLibrary");
  }
};

function renderTopicSets() {
  libraryExplorerDirty = false;
  const container = document.getElementById("topicsContainer");
  if (!container) return;

  updateStagingDockUI();

  const subjectSearch = (document.getElementById("topicSearchInput")?.value || "").trim().toLowerCase();
  const filtered = catalogBySubjectMap.get((activeSubject || "").trim().toLowerCase()) || [];

  const grouped = {};
  filtered.forEach(item => {
    const k = (item.topic || "Core Practice").trim();
    if (!grouped[k]) grouped[k] = [];
    if (!grouped[k].some(x => String(x.test_id) === String(item.test_id))) {
      grouped[k].push(item);
    }
  });

  const topicEntries = Object.entries(grouped)
    .sort((a, b) => {
      const aPin = isSubtopicPinned(activeSubject, a[0]);
      const bPin = isSubtopicPinned(activeSubject, b[0]);
      if (aPin && !bPin) return -1;
      if (!aPin && bPin) return 1;
      return a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" });
    })
    .map(([topicName, sets]) => {
      sets.sort((a, b) => String(a.test_title || "").trim().localeCompare(String(b.test_title || "").trim(), undefined, { numeric: true, sensitivity: "base" }));
      let masteredCnt = 0, unattCnt = 0, revCnt = 0, totalQs = 0;
      sets.forEach(s => {
        const m = getSetScoreMeta(s.test_id);
        totalQs += m.qCount;
        if (!m.isAtt) unattCnt++;
        else if (m.status === "mastered") masteredCnt++;
        else revCnt++;
      });
      const pct = sets.length > 0 ? Math.round((masteredCnt / sets.length) * 100) : 0;
      return { topicName, sets, masteredCnt, unattCnt, revCnt, totalQs, pct };
    });

  const pinGlyphSvg = getPinOutlineSvg(14, false);
  const safeSubEsc = activeSubject.replace(/'/g, "\\'");

  if (subjectSearch) {
    isMobileLibTopicOpen = false;
    document.body.classList.remove("mobile-lib-topic-active");

    const matchingTopics = topicEntries.filter(t => t.topicName.toLowerCase().includes(subjectSearch));
    const matchingSets = [];
    topicEntries.forEach(t => {
      t.sets.forEach(s => {
        if ((s.test_title || "").toLowerCase().includes(subjectSearch)) {
          matchingSets.push(s);
        }
      });
    });

    const topicsHtml = matchingTopics.map(t => {
      const isTopicPinned = isSubtopicPinned(activeSubject, t.topicName);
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
    }).join("");

    const setsHtml = matchingSets.map(s => renderLibrarySetRowHtml(s)).join("");

    container.innerHTML = `
      ${matchingTopics.length ? `<div class="yt-lib-search-group"><div class="yt-lib-search-group-title">Matching Sub-Topics (${matchingTopics.length})</div><div class="yt-folder-list">${topicsHtml}</div></div>` : ""}
      ${matchingSets.length ? `<div class="yt-lib-search-group"><div class="yt-lib-search-group-title">Matching Question Sets (${matchingSets.length})</div><div class="sets-card-grid">${setsHtml}</div></div>` : ""}
      ${(!matchingTopics.length && !matchingSets.length) ? `<div style="text-align:center; padding:36px 16px; color:var(--text-muted); font-size:13px; font-weight:600;">No sub-topics or sets found matching "${subjectSearch}"</div>` : ""}
    `;
    return;
  }

  const showUtilities = !librarySelectionMode;
  const tel = showUtilities ? getSubjectMistakeTelemetry(activeSubject) : { inReviewCount: 0, clearedCount: 0, dueCount: 0, freshCount: 0, loopCount: 0, dueMistakes: [] };
  const starTel = showUtilities ? getStarredTelemetry(activeSubject, activeStarredTopicFilter) : { totalCount: 0, filteredCount: 0, filteredStarred: [], topicCounts: [] };
  const subNotesTel = showUtilities ? getSubjectNotesTelemetry(activeSubject) : { allNotes: [], totalCount: 0, ruleCount: 0, qNoteCount: 0, topicCounts: [] };
  const validKeys = [
    ...(showUtilities ? ["__vault__", "__starred__", "__notes__"] : []),
    ...topicEntries.map(t => t.topicName)
  ];

  if (!validKeys.includes(activeLibTopicKey)) {
    activeLibTopicKey = topicEntries[0]?.topicName || (showUtilities ? "__notes__" : null);
  }

  let utilityStripHtml = "";
  if (showUtilities) {
    const shieldSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>${tel.dueCount > 0 ? `<line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>` : `<polyline points="9 12 11 14 15 10"></polyline>`}</svg>`;
    const starUtilSvg = `<svg viewBox="0 0 24 24" fill="${starTel.totalCount > 0 ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
    const notesUtilSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`;

    const isVaultDue = tel.dueCount > 0;
    const isVaultClean = !isVaultDue && (tel.clearedCount > 0 || tel.inReviewCount > 0);

    utilityStripHtml = `
      <div class="lib-utility-strip" role="group" aria-label="${escapeHtmlText(activeSubject)} Revision Tools">
        <button type="button" id="libUtilTileVault" class="lib-utility-tile util-vault ${isVaultDue ? "is-alert" : (isVaultClean ? "is-clean" : "is-muted")} ${activeLibTopicKey === "__vault__" ? "active-utility" : ""}" onclick="selectLibTopic('__vault__')" title="${activeSubject} Mistake Vault (${tel.dueCount} Due)">
          ${isVaultDue ? `<span class="lib-util-alert-dot" aria-hidden="true"></span>` : ""}
          <div class="lib-util-metric-row">
            <span class="lib-util-icon">${shieldSvg}</span>
            <span class="lib-util-count" id="libUtilVaultCount">${tel.dueCount}</span>
            ${isVaultDue ? `<span class="lib-util-unit">due</span>` : ""}
          </div>
          <span class="lib-util-label">Mistakes</span>
        </button>

        <button type="button" id="libUtilTileStarred" class="lib-utility-tile util-starred ${starTel.totalCount === 0 ? "is-muted" : ""} ${activeLibTopicKey === "__starred__" ? "active-utility" : ""}" onclick="selectLibTopic('__starred__')" title="${activeSubject} Starred Questions (${starTel.totalCount})">
          <div class="lib-util-metric-row">
            <span class="lib-util-icon">${starUtilSvg}</span>
            <span class="lib-util-count" id="libUtilStarredCount">${starTel.totalCount}</span>
          </div>
          <span class="lib-util-label">Starred</span>
        </button>

        <button type="button" id="libUtilTileNotes" class="lib-utility-tile util-notes ${subNotesTel.totalCount === 0 ? "is-muted" : ""} ${activeLibTopicKey === "__notes__" ? "active-utility" : ""}" onclick="selectLibTopic('__notes__')" title="${activeSubject} Notes & Rules (${subNotesTel.totalCount})">
          <div class="lib-util-metric-row">
            <span class="lib-util-icon">${notesUtilSvg}</span>
            <span class="lib-util-count" id="libUtilNotesCount">${subNotesTel.totalCount}</span>
          </div>
          <span class="lib-util-label">Notes</span>
        </button>
      </div>
    `;

  }


  const starCountByTopicMap = new Map(
    (starTel.topicCounts || []).map(tc => [tc.topic.toLowerCase(), tc.count])
  );
  const topicRowsHtml = topicEntries.map(t => {
    const isDone = t.sets.length > 0 && t.pct >= 100;
    const isActive = activeLibTopicKey === t.topicName;
    const isTopicPinned = isSubtopicPinned(activeSubject, t.topicName);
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
  }).join("");
  const searchSvg = getSearchIconSvg(17);
  const isNotesTab = activeLibTopicKey === "__notes__";
  const stageTopBarHtml = buildStageTopBarHtml({
    isOpen: isLibTopicSearchOpen,
    wrapId: "ytLibTopicSearchWrap",
    inputId: "ytLibTopicSearchInput",
    openBtnId: "btnYtLibTopicSearchOpen",
    placeholder: isNotesTab ? `Search ${activeSubject} notes...` : "Search sets in this sub-topic...",
    query: isNotesTab ? activeNotesSearchQuery : libTopicSearchQuery,
    backOnclick: "closeMobileLibTopicStage()",
    backTitle: "Back to Sub-Topics",
    oninputFn: "filterLibTopicStageSets",
    closeOnclick: "toggleLibTopicSearch(false)",
    openOnclick: "toggleLibTopicSearch(true)"
  });


  let stageContentHtml = "";
  if (activeLibTopicKey === "__vault__" && showUtilities) {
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
        const chunkFresh = chunkQs.filter(q => (q.mastery_streak || 0) === 0).length;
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
            <h3 class="yt-stage-title">${activeSubject} Mistake Vault</h3>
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
  } else if (activeLibTopicKey === "__starred__" && showUtilities) {
    const CHUNK_SIZE = 25;
    const pool = starTel.filteredStarred || [];
    const totalChunks = pool.length > 0 ? Math.ceil(pool.length / CHUNK_SIZE) : 0;
    const safeFilterEsc = activeStarredTopicFilter.replace(/'/g, "\\'");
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
              <div class="set-score-info" style="margin:0;"><span style="color:var(--warning-dark); font-weight:700;">⭐ ${activeStarredTopicFilter === "all" ? "All Topics" : activeStarredTopicFilter}</span></div>
              <span class="yt-quiet-cta" style="color:var(--warning-dark);">Practice →</span>
            </div>
          </div>
        </div>
      `;
    }

    const topicChipsHtml = starTel.topicCounts.map(tc => {
      const isChipActive = activeStarredTopicFilter.toLowerCase() === tc.topic.toLowerCase();
      return `<button type="button" class="yt-chip ${isChipActive ? "active" : ""}" onclick="setStarredVaultTopicFilter('${tc.topic.replace(/'/g, "\\'")}')">${tc.topic} (${tc.count})</button>`;
    }).join("");

    stageContentHtml = `
      ${stageTopBarHtml}
      <div class="yt-watchlater-hero hero-starred">
        <div class="yt-stage-hero-left">
          <div class="yt-hero-artwork" style="background:linear-gradient(135deg, #92400e, #f59e0b);">⭐</div>
          <div class="yt-stage-title-stack">
            <span class="yt-stage-eyebrow">CURATED BOOKMARKS</span>
            <h3 class="yt-stage-title">${activeSubject} Starred Vault</h3>
            <span class="yt-stage-sub">${starTel.filteredCount} Starred Questions${totalChunks > 0 ? ` • ${totalChunks} ${totalChunks > 1 ? "Sets" : "Set"}` : ""}</span>
          </div>
        </div>
        ${pool.length > 0 ? `<div class="yt-stage-actions"><button type="button" class="btn-yt-play-all" onclick="openMissionBriefingModal(-4, false, 0, '${safeFilterEsc}')">▶ Drill Starred</button></div>` : ""}
      </div>
      ${starTel.totalCount > 0 ? `
        <div class="yt-stage-filter-bar">
          <div class="yt-stage-filter-chips">
            <button type="button" class="yt-chip ${activeStarredTopicFilter === "all" ? "active" : ""}" onclick="setStarredVaultTopicFilter('all')">All (${starTel.totalCount})</button>
            ${topicChipsHtml}
          </div>
        </div>
      ` : ""}
      <div class="yt-stage-grid sets-card-grid">
        ${starTilesHtml || `<div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;">No starred questions in <strong>${escapeHtmlText(activeSubject)}</strong> yet. Tap <strong>☆</strong> (or double-tap) on any question while studying to bookmark it here.</div>`}
      </div>
    `;

  } else if (activeLibTopicKey === "__notes__" && showUtilities) {
    stageContentHtml = buildSubjectNotesStageHtml(activeSubject, stageTopBarHtml);
  } else {
    const activeTopic = topicEntries.find(t => t.topicName === activeLibTopicKey) || topicEntries[0];
    if (activeTopic) {
      const isDone = activeTopic.sets.length > 0 && activeTopic.pct >= 100;
      const safeName = activeTopic.topicName.replace(/'/g, "\\'");
      const isTopicPinnedNow = isSubtopicPinned(activeSubject, activeTopic.topicName);
      const setsHtml = buildLibTopicSetsGridHtml(activeTopic.topicName, activeTopic.sets);

      stageContentHtml = `
        ${stageTopBarHtml}
        <div class="yt-watchlater-hero ${isDone ? "hero-topic-done" : "hero-topic"}">
          <div class="yt-stage-hero-left">
            <div class="yt-hero-artwork" style="background:${isDone ? "linear-gradient(135deg, #14532d, #16a34a)" : "linear-gradient(135deg, #1e3a8a, #2563eb)"};">${isDone ? "🏆" : "📁"}</div>
            <div class="yt-stage-title-stack">
              <span class="yt-stage-eyebrow">${activeSubject.toUpperCase()}</span>
              <h3 class="yt-stage-title">${activeTopic.topicName}</h3>
              <span class="yt-stage-sub">${activeTopic.sets.length} Sets • ${activeTopic.totalQs} Questions</span>
              <div class="yt-hero-telemetry-row">
                <span class="yt-hero-status-pill ${isDone ? "pill-ready" : ""}">${activeTopic.masteredCnt}/${activeTopic.sets.length} Mastered (${activeTopic.pct}%)</span>
                <div class="yt-hero-progress-track"><div class="yt-hero-progress-fill" style="width:${activeTopic.pct}%;"></div></div>
              </div>
            </div>
          </div>
          ${!librarySelectionMode ? `<div class="yt-stage-actions"><button type="button" class="btn-yt-play-all" onclick="startNextInLibTopic('${safeName}')">▶ Start Next</button><button type="button" class="btn-hero-pin-topic ${isTopicPinnedNow ? "pinned" : ""}" onclick="togglePinSubtopic('${safeSubEsc}', '${safeName}')" title="${isTopicPinnedNow ? "Unpin Subtopic" : "Pin Subtopic to Top & Home"}" aria-label="${isTopicPinnedNow ? "Unpin Subtopic" : "Pin Subtopic"}">${isTopicPinnedNow ? getPinnedRedSvg(15, 1.3) : pinGlyphSvg}</button></div>` : ""}
        </div>
        ${buildStageFilterBarHtml({
          scope: "library",
          sortKey: libStageSort,
          filterKey: libStageFilter,
          filterFnName: "setLibStageFilter",
          counts: { all: activeTopic.sets.length, unattempted: activeTopic.unattCnt, revise: activeTopic.revCnt, mastered: activeTopic.masteredCnt },
          searchQuery: libTopicSearchQuery,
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

  const isMobileTopicNow = isMobileLibTopicOpen && window.innerWidth <= 768;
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


  if (libTopicSearchQuery) filterLibTopicStageSets(libTopicSearchQuery);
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


window.launchSubjectMistakeMode = function(mode = 'quiz') {
  const telemetry = getSubjectMistakeTelemetry(activeSubject);

  if (!telemetry.allMistakes.length) {
    return showAppNoticeModal("Mistake Bank Cleared", "Zero Active Leaks! 🎉", `All flagged questions for ${activeSubject} have been mastered.`, "🏆", "Explore Sets");
  }

  if (mode === 'exam' && !telemetry.dueMistakes.length) {
    return showAppNoticeModal("Exam Mode Locked", "0 Due Today", "All due mistakes for today have already been attempted. You can use Flashcard, Quiz, or Read mode to practice anytime!", "🛡️", "Dismiss");
  }

  // 🚀 Exam drills only due questions. Practice/Quiz/Read/Flashcards allow drilling all pipeline questions anytime!
  const isCaughtUp = (telemetry.dueCount === 0);
  const fullList = (mode === 'exam' || !isCaughtUp) ? telemetry.dueMistakes : telemetry.allMistakes;

  // 🚀 25-Question Chunk Partitioning
  const CHUNK_SIZE = 25;
  const totalChunks = Math.max(1, Math.ceil(fullList.length / CHUNK_SIZE));
  const safeChunkIdx = Math.min(activeMistakeChunkIndex, totalChunks - 1);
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

  if (isShuffleEnabled) {
    qList = shuffleArray(qList);
    qList.forEach((q, idx) => { q.qNum = idx + 1; });
  }

  const qCount = qList.length;

  if (mode === 'exam') {
    mountExamSession({
      id: -3,
      title: `${activeSubject} Mistake Exam${setSuffix}`,
      subject: activeSubject,
      total_duration_minutes: Math.max(3, Math.ceil(qCount * 0.6))
    }, qList, 'Weak Area Clearance');
  } else {
    currentPracticeContext = { type: 'mistake_bank' };
    practiceQuestions = qList;

    const tEl = document.getElementById("practiceSetTitle");
    const subEl = document.getElementById("practiceMetaSub");
    const mbTitle = `${activeSubject} Mistake Bank${setSuffix}`;

    if (tEl) {
      tEl.innerText = mbTitle;
      tEl.title = mbTitle;
    }
    if (subEl) {
      subEl.innerText = `${activeSubject} • ${qCount} Questions (Set ${setNum} of ${totalChunks})`;
    }

    switchView("viewPractice", true);
    window.setPracticeMode(mode);
  }
};

window.launchStarredBankMode = async function(mode = "read", isTopicScoped = false, isCrossSubject = false) {
  const pool = isCrossSubject
    ? [...(userStarredQuestions || [])]
    : getStarredTelemetry(activeSubject, activeStarredTopicFilter).filteredStarred;
  if (!pool.length) {
    return showAppNoticeModal("No Starred Questions", "Empty Starred Deck", "Tap ☆ on any question while studying to add it here.", "⭐", "Dismiss");
  }

  const CHUNK_SIZE = 25;
  const totalChunks = Math.max(1, Math.ceil(pool.length / CHUNK_SIZE));
  const safeChunkIdx = Math.min(activeStarredChunkIndex, totalChunks - 1);
  const targetMetaList = pool.slice(safeChunkIdx * CHUNK_SIZE, (safeChunkIdx + 1) * CHUNK_SIZE);
  const setNum = safeChunkIdx + 1;
  const scopeLabel = isCrossSubject
    ? "Cross-Subject"
    : (isTopicScoped ? activeStarredTopicFilter : (activeStarredTopicFilter !== "all" ? activeStarredTopicFilter : activeSubject));
  const deckTitle = totalChunks > 1 ? `${scopeLabel} Starred - Set ${setNum}` : `${scopeLabel} Starred Questions`;
  const virtualTestId = isCrossSubject ? -7 : (isTopicScoped ? -5 : -4);
  const isExamMode = mode === "exam";

  // 1. Turant Target Screen khol kar Quantum Loader dikhayein
  if (isExamMode) {
    isExamFinished = false;
    switchView("viewExam", true);
    const pLine = document.getElementById("examProgressLine");
    const cBox = document.getElementById("questionContent");
    const optBox = document.getElementById("optionsContainer");
    const rEl = document.getElementById("examCandidateRoll");
    if (pLine) pLine.style.width = "0%";
    if (cBox) cBox.innerText = "Configuring starred assessment runtime...";
    if (optBox) optBox.innerHTML = "";
    if (rEl) rEl.innerText = currentCandidate?.roll_number || "---";
  } else {
    currentPracticeContext = { type: "starred_bank", isTopicScoped, isCrossSubject };
    switchView("viewPractice", true);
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
    await hydrateStarredQuestionIds(targetMetaList.map(m => m.question_id));

    // Cached state mein bhi smooth 240ms loader transition rakhein
    const elapsed = Date.now() - loadStartTime;
    if (elapsed < 240) {
      await new Promise(resolve => setTimeout(resolve, 240 - elapsed));
    }

    let qList = targetMetaList.map((meta, i) => {
      const qData = _questionHydrationCache.get(String(meta.question_id));
      if (!qData) return null;
      const opts = parseQuestionOptions(qData.options);
      return {
        qNum: i + 1,
        id: String(qData.id),
        subject: meta.subject || activeSubject,
        topic: meta.topic || activeStarredTopicFilter,
        testId: meta.test_id || "",
        testTitle: meta.test_title || "",
        content: qData.content,
        options: opts,
        correctAnswer: getNormalizedCorrectAnswerId(qData.correct_answer, opts),
        explanation: qData.explanation
      };
    }).filter(Boolean);

    if (!qList.length) {
      throw new Error("These starred questions were removed or updated in the master bank.");
    }

    if (isShuffleEnabled) {
      qList = shuffleArray(qList);
      qList.forEach((q, idx) => { q.qNum = idx + 1; });
    }

    const qCount = qList.length;
    if (isExamMode) {
      mountExamSession({
        id: virtualTestId,
        title: deckTitle,
        subject: isCrossSubject ? "Cross-Subject Starred" : activeSubject,
        topic: isTopicScoped ? activeStarredTopicFilter : "",
        total_duration_minutes: Math.max(3, Math.ceil(qCount * 0.6))
      }, qList, "Starred Revision");
    } else {
      practiceQuestions = qList;
      const tEl = document.getElementById("practiceSetTitle");
      const subEl = document.getElementById("practiceMetaSub");
      if (tEl) { tEl.innerText = deckTitle; tEl.title = deckTitle; }
      if (subEl) { subEl.innerText = `${isCrossSubject ? "Cross-Subject" : activeSubject} • ${qCount} Starred (Set ${setNum} of ${totalChunks})`; }
      window.setPracticeMode(mode);
    }
  } catch (err) {
    if (isExamMode) {
      showAppNoticeModal("Assessment Error", "Cannot Launch Starred Exam", err.message, "⚠️", "Back to Library", () => switchView("viewLibrary"));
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
};

// 🚀 UNIFIED QUESTION SET LOADER (SHARED BY EXAM & PRACTICE ENGINES)
async function fetchTestQuestionsPayload(testId) {
  const setCat = catalogMap.get(String(testId));
  let tInfo = setCat ? { id: testId, title: setCat.test_title, total_duration_minutes: setCat.total_duration_minutes } : null;
  if (!tInfo) {
    const { data: fetchedTest, error: tErr } = await supabaseClient.from("tests").select("id, title, total_duration_minutes").eq("id", testId).maybeSingle();
    if (tErr || !fetchedTest) throw new Error("Test details missing.");
    tInfo = fetchedTest;
  }

  const testSubject = (setCat?.subject || activeSubject || "General Studies").trim();
  const testTopic = (setCat?.topic || "").trim();
  const { data: sections, error: sErr } = await supabaseClient.from("test_sections").select("id, section_name").eq("test_id", testId).limit(1);
  if (sErr || !sections?.length) throw new Error("Sections not configured.");

  const { data: qData, error: qErr } = await supabaseClient
    .from("test_section_questions")
    .select(`question_number, questions (id, content, options, correct_answer, explanation)`)
    .eq("section_id", sections[0].id)
    .order("question_number", { ascending: true });
  if (qErr || !qData?.length) throw new Error("Questions payload empty.");

  let questions = qData.map(item => {
    const q = Array.isArray(item.questions) ? item.questions[0] : item.questions;
    if (!q) return null;
    const opts = parseQuestionOptions(q.options);
    return {
      qNum: item.question_number,
      id: q.id,
      subject: testSubject,
      topic: testTopic,
      testId: testId,
      testTitle: tInfo.title || "",
      content: q.content,
      options: opts,
      correctAnswer: getNormalizedCorrectAnswerId(q.correct_answer, opts),
      explanation: q.explanation
    };
  }).filter(Boolean);

  if (isShuffleEnabled) {
    questions = shuffleArray(questions);
  }
  questions.forEach((q, idx) => { q.qNum = idx + 1; });
  return { testInfo: tInfo, subject: testSubject, topic: testTopic, sectionName: sections[0].section_name || "General", questions };
}

let _examLaunchSeq = 0;

window.launchAssessment = async function(testId) {
  const launchSeq = ++_examLaunchSeq;
  recordSetHistory(testId, "exam");
  isExamFinished = false;
  switchView("viewExam", true);
  const pLine = document.getElementById("examProgressLine"), cBox = document.getElementById("questionContent"), rEl = document.getElementById("examCandidateRoll");
  if (pLine) pLine.style.width = "0%";
  if (cBox) cBox.innerText = "Configuring assessment runtime...";
  if (rEl) rEl.innerText = currentCandidate?.roll_number || "---";

  try {
    const payload = await fetchTestQuestionsPayload(testId);
    if (launchSeq !== _examLaunchSeq || document.getElementById("viewExam")?.style.display !== "flex") return;
    mountExamSession({
      id: payload.testInfo.id,
      title: payload.testInfo.title || "Assessment",
      subject: payload.subject,
      topic: payload.topic,
      total_duration_minutes: payload.testInfo.total_duration_minutes || 15
    }, payload.questions, payload.sectionName);
  } catch (err) {
    if (launchSeq !== _examLaunchSeq || document.getElementById("viewExam")?.style.display !== "flex") return;
    showAppNoticeModal("Assessment Error", "Cannot Launch Exam", err.message, "⚠️", "Back to Home", () => switchView("viewDashboard"));
  }
};

window.abortExamSession = () => toggleModalDOM("abortExamModal", true);
window.closeAbortExamModal = () => toggleModalDOM("abortExamModal", false);

window.executeAbortExam = function() { 
  closeAbortExamModal(); 
  if (timerInterval) clearInterval(timerInterval); 
  isExamFinished = true; 
  setSprintTimerSetting(0);
  userResponses = {};
  activeTest = null;
  history.back(); 
};

function updateExamTimerDisplay() {
  const f = `${String(Math.floor(timeRemaining / 60)).padStart(2, "0")}:${String(timeRemaining % 60).padStart(2, "0")}`;
  const dEl = document.getElementById("timerDisplay");
  if (dEl) dEl.innerText = f;
  const mEl = document.getElementById("mobileTimerDisplay");
  if (mEl) mEl.innerText = f;

  if (activeTest?.sprintSeconds > 0 && sprintQuestionMaxSeconds > 0) {
    const fill = document.getElementById("sprintTimerFill");
    if (fill) {
      const pct = Math.max(0, Math.min(100, (timeRemaining / sprintQuestionMaxSeconds) * 100));
      fill.style.width = `${pct}%`;
      fill.classList.toggle("sprint-warn", pct <= 45 && pct > 25);
      fill.classList.toggle("sprint-danger", pct <= 25);
    }
  }
}

function renderQuestion(index, resetSprintTimer = true) {
  if (!testQuestions[index]) return;
  if (activeTest?.sprintSeconds > 0 && userResponses[index]?.locked) return;
  currentIndex = index;
  const q = testQuestions[index], st = userResponses[index]; 
  if (st.status === 0) st.status = 1;

  const bufTag = document.getElementById("sprintReadBufferTag");
  if (activeTest?.sprintSeconds > 0) {
    const dur = getSprintQuestionDuration(q, activeTest.sprintSeconds);
    if (resetSprintTimer) {
      sprintQuestionMaxSeconds = dur.totalSeconds;
      timeRemaining = dur.totalSeconds;
    }
    if (bufTag) {
      if (dur.bufferSeconds > 0) {
        bufTag.innerText = `+${dur.bufferSeconds}s Read`;
        bufTag.style.display = "inline-flex";
      } else {
        bufTag.style.display = "none";
      }
    }
    updateExamTimerDisplay();
  } else if (bufTag) {
    bufTag.style.display = "none";
  }
  const pLine = document.getElementById("examProgressLine"); 
  if (pLine) pLine.style.width = `${((index + 1) / testQuestions.length) * 100}%`;
  if (activeTest?.id === -6 && q.subject) {
    const bc = document.getElementById("subjectLabelBreadcrumb");
    if (bc) bc.innerText = q.subject;
    if (activeTest.sections && activeTest.sections.length > 1) {
      const tabs = document.querySelectorAll("#sectionTabs .section-tab");
      tabs.forEach((tab, sIdx) => {
        const sec = activeTest.sections[sIdx];
        const isCurrent = sec && index >= sec.startIndex && index < (sec.startIndex + sec.count);
        tab.classList.toggle("active-section-tab", Boolean(isCurrent));
      });
    }
  }
  document.getElementById("qDisplayNumber").innerText = q.qNum;
  const qTotalEl = document.getElementById("qTotalNumber");
  if (qTotalEl) qTotalEl.innerText = `/${testQuestions.length}`;
  document.getElementById("questionContent").innerText = getLocalizedText(q.content);
  const optBox = document.getElementById("optionsContainer"); 
  if (!optBox) return; 
  optBox.innerHTML = "";
  (q.options || []).forEach(opt => {
    const row = document.createElement("label"); 
    row.className = "option-row";
    const radio = document.createElement("input"); 
    radio.type = "radio"; 
    radio.name = "currentOpt"; 
    radio.value = String(opt.id);
    if (st.selected === String(opt.id)) radio.checked = true;
    radio.onchange = () => { userResponses[currentIndex].selected = String(opt.id); };
    const span = document.createElement("span"); 
    span.innerText = getLocalizedText({ en: opt.en || opt.text, hi: opt.hi });
    row.appendChild(radio); 
    row.appendChild(span); 
    optBox.appendChild(row);
  });
  renderPaletteGrid(); 
  updateStatusMatrix();
  if (window.innerWidth <= 768) { 
    document.querySelector(".tcs-side-panel")?.classList.remove("open"); 
    const ov = document.getElementById("paletteOverlay"); 
    if (ov) { ov.classList.remove("open"); ov.style.pointerEvents = "none"; } 
  }
}

function advanceNextQuestion() {
  if (currentIndex + 1 < testQuestions.length) {
    renderQuestion(currentIndex + 1);
  } else if (activeTest?.sprintSeconds > 0) {
    if (timerInterval) clearInterval(timerInterval);
    renderPaletteGrid();
    updateStatusMatrix();
    showExamSummaryModal();
  } else {
    renderPaletteGrid(); 
    updateStatusMatrix(); 
    document.querySelector(".tcs-side-panel")?.classList.add("open");
    const ov = document.getElementById("paletteOverlay"); 
    if (ov && window.innerWidth <= 768) { 
      ov.classList.add("open"); 
      ov.style.pointerEvents = "auto"; 
    }
  }
}

function updateStatusMatrix() {
  let ans = 0, nAns = 0, nVis = 0, rev = 0, aRev = 0;
  Object.values(userResponses).forEach(r => { 
    if (r.status === 0) nVis++; 
    else if (r.status === 1) nAns++; 
    else if (r.status === 2) ans++; 
    else if (r.status === 3) rev++; 
    else if (r.status === 4) aRev++; 
  });
  ["cntAnswered", "cntNotAnswered", "cntNotVisited", "cntReview", "cntAnsReview"].forEach((id, i) => { 
    const el = document.getElementById(id); 
    if (el) el.innerText = [ans, nAns, nVis, rev, aRev][i]; 
  });
}

function startExamTimer() {
  if (timerInterval) clearInterval(timerInterval);
  updateExamTimerDisplay(); 
  timerInterval = setInterval(() => { 
    if (timeRemaining <= 0) {
      if (activeTest?.sprintSeconds > 0) {
        const resp = userResponses[currentIndex];
        if (resp) {
          resp.status = (resp.selected !== null) ? (resp.status === 4 ? 4 : 2) : 1;
          resp.locked = true;
        }
        if (currentIndex + 1 < testQuestions.length) {
          renderQuestion(currentIndex + 1);
        } else {
          clearInterval(timerInterval);
          renderPaletteGrid();
          updateStatusMatrix();
          showExamSummaryModal();
        }
        return;
      }
      clearInterval(timerInterval); 
      showExamSummaryModal(); 
      return; 
    } 
    timeRemaining--; 
    updateExamTimerDisplay(); 
  }, 1000);
}

window.closeExamModal = function() { 
  const m = document.getElementById("submitModalContainer"); 
  if (m) { m.className = ""; m.innerHTML = ""; m.style.cssText = "display: none !important;"; } 
};

window.showExamSummaryModal = function() {
  let ans = 0, nAns = 0, nVis = 0, rev = 0, aRev = 0;
  Object.values(userResponses).forEach(r => { 
    if (r.status === 0) nVis++; 
    else if (r.status === 1) nAns++; 
    else if (r.status === 2) ans++; 
    else if (r.status === 3) rev++; 
    else if (r.status === 4) aRev++; 
  });
  const isSprintDone = activeTest?.sprintSeconds > 0 && Object.values(userResponses).every(r => r.locked);
  let modal = document.getElementById("submitModalContainer");
  if (!modal) { 
    modal = document.createElement("div"); 
    modal.id = "submitModalContainer"; 
    document.body.appendChild(modal); 
  }
  modal.className = "tcs-modal-overlay"; 
  modal.style.setProperty("display", "flex", "important");
  modal.innerHTML = `
    <div class="tcs-modal-box">
      <div class="tcs-modal-header">${isSprintDone ? `Sprint Completed (${activeTest.sprintSeconds}s/Q)` : "Exam Final Summary"}</div>
      <div class="tcs-modal-body">
        ${activeTest?.sprintSeconds > 0 ? `<div style="font-size:11.5px; color:var(--tcs-blue-accent); background:var(--tcs-blue-bg-subtle); border:1px solid var(--tcs-blue-border-subtle); padding:7px 10px; border-radius:6px; text-align:center; font-weight:700; margin-bottom:12px;">⚡ Sprint Mode Active • Mistake Vault Shielded</div>` : ""}
        <table class="modal-summary-table">
          <thead><tr><th>Status Category</th><th>Total Count</th></tr></thead>
          <tbody>
            <tr><td>Total Questions</td><td>${testQuestions.length}</td></tr>
            <tr><td>Answered</td><td style="color:var(--success-dark); font-weight:bold;">${ans}</td></tr>
            <tr><td>Not Answered</td><td style="color:var(--danger-dark); font-weight:bold;">${nAns}</td></tr>
            <tr><td>Marked for Review</td><td style="color:var(--c-review); font-weight:bold;">${rev}</td></tr>
            <tr><td>Answered & Marked for Review</td><td style="color:var(--c-review); font-weight:bold;">${aRev}</td></tr>
            <tr><td>Not Visited</td><td>${nVis}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tcs-modal-footer">
        ${isSprintDone ? "" : `<button type="button" class="tcs-btn btn-secondary" onclick="closeExamModal()">Back to Exam</button>`}
        <button type="button" class="tcs-btn btn-submit" id="btnConfirmSubmit" onclick="confirmAndFinishExam()">Confirm & Submit</button>
      </div>
    </div>`;
};

window.confirmAndFinishExam = function() { 
  const btn = document.getElementById("btnConfirmSubmit"); 
  if (btn) { btn.innerText = "Submitting..."; btn.disabled = true; } 
  if (timerInterval) clearInterval(timerInterval); 
  renderScorecard(); 
};

// 🚀 CRITICAL FIX: INSTANT IN-MEMORY TELEMETRY RECORDING & ZERO-LAG UNIQUE ATTEMPT SYNC
function renderScorecard() {
  if (isExamFinished) return;
  isExamFinished = true;
  let correct = 0, incorrect = 0, unattempted = 0, statsPayload = [];
  const starredCorrectIds = [];
  const wrongQuestionIds = [];
  const skippedQuestionIds = [];
  const markedQuestionIds = [];
  testQuestions.forEach((q, idx) => {
    const uAns = userResponses[idx]?.selected, st = userResponses[idx]?.status;
    const qSubj = q.subject || activeTest?.subject || activeSubject || "General Studies";
    if (q.id && (st === 3 || st === 4)) markedQuestionIds.push(String(q.id));

    if (!uAns) { 
      unattempted++; 
      if (q.id) skippedQuestionIds.push(String(q.id));
      // ⏭️ Skipped सवालों को Mistake Bank में नहीं भेजेंगे (Zero Flood & Streak Safe)
    } else if (isOptionMatching(uAns, q.correctAnswer)) { 
      correct++; 
      if (q.id && isQuestionStarred(q.id)) starredCorrectIds.push(String(q.id));
      statsPayload.push({ student_roll: currentCandidate.roll_number, subject: qSubj, question_id: q.id, question_data: q, isCorrect: true }); 
    } else {
      incorrect++; 
      if (q.id) wrongQuestionIds.push(String(q.id));
      statsPayload.push({ student_roll: currentCandidate.roll_number, subject: qSubj, question_id: q.id, question_data: q, isCorrect: false }); 
    }
  });
  const weakSnapshot = activeTest.id > 0 ? { w: wrongQuestionIds, s: skippedQuestionIds, m: markedQuestionIds } : null;

  if (activeTest.id > 0) {
    lastAttemptWeakCache.set(String(activeTest.id), normalizeWeakSnapshot(weakSnapshot));
  }
  window._pendingExamMasteredStarIds = Array.from(new Set(starredCorrectIds));

  const isSprintSession = Boolean(activeTest?.sprintSeconds > 0);
  setSprintTimerSetting(0);
  const actuallyAttemptedThisExam = correct + incorrect;
  const score = (correct * 2.00) - (incorrect * 0.50);
  const tSecs = isSprintSession
    ? Math.max(1, Math.round((Date.now() - examStartTimestamp) / 1000))
    : Math.max(0, ((activeTest.total_duration_minutes || 15) * 60) - timeRemaining);
  const tMins = Math.ceil(tSecs / 60);
  const nowIso = new Date().toISOString();

  const localAttemptRecord = {
    test_id: activeTest.id,
    score: score,
    total_correct: correct,
    total_incorrect: incorrect,
    time_spent_seconds: tSecs,
    attempt_date: nowIso
  };
  userAttemptHistory.unshift(localAttemptRecord);
  if (currentCandidate?.roll_number) {
    appStorage.setJSON("cache_attempt_history_" + currentCandidate.roll_number, userAttemptHistory);
  }
  rebuildDataIndexes();

  const isSun = isSunday();
  const isCrucible = (activeTest.id === -1);
  const isRegular = (activeTest.id > 0 || activeTest.id === -6);

  let hit = false;
  let shouldIncrementStreak = false;
  let requiredSundayAttempts = 0;

  // 🚀 0ms SYNCHRONOUS UNIQUE TELEMETRY UPDATE
  if (activeTest.id > 0 || activeTest.id === -6 || (activeTest.id === -1 && isSun)) {
    const todayStr = getLocalDateString();
    const prevAttemptsOfThisSetToday = userAttemptHistory.filter(a => 
      String(a.test_id) === String(activeTest.id) && 
      getAttemptLocalDate(a.attempt_date) === todayStr
    );
    const isRetakeToday = (activeTest.id > 0 || (activeTest.id === -1 && isSun)) && prevAttemptsOfThisSetToday.length > 1;

    let incrementalAttempted = actuallyAttemptedThisExam;
    let incrementalCorrect = correct;

    if (isRetakeToday) {
      const prevBestAttempted = Math.max(...prevAttemptsOfThisSetToday.slice(1).map(a => (a.total_correct || 0) + (a.total_incorrect || 0)), 0);
      const prevBestCorrect = Math.max(...prevAttemptsOfThisSetToday.slice(1).map(a => (a.total_correct || 0)), 0);

      incrementalAttempted = Math.max(0, actuallyAttemptedThisExam - prevBestAttempted);
      incrementalCorrect = Math.max(0, correct - prevBestCorrect);
    }

    dailyPerf.total_questions_attempted = (dailyPerf.total_questions_attempted || 0) + incrementalAttempted;
    dailyPerf.total_correct = (dailyPerf.total_correct || 0) + incrementalCorrect;
    
    // 🎯 APPROACH 2: 70% POOL THRESHOLD WITH 50-Q FATIGUE CAP
    if (isSun) {
      const poolSize = testQuestions.length || 0;
      requiredSundayAttempts = poolSize > 0 ? Math.min(50, Math.ceil(poolSize * 0.70)) : 0;
      hit = isCrucible && (actuallyAttemptedThisExam >= requiredSundayAttempts) && (requiredSundayAttempts > 0);
    } else {
      hit = isRegular && (dailyPerf.total_questions_attempted >= 100);
    }

    if (hit && !dailyPerf.is_century_hit) {
      dailyPerf.streak_count = (dailyPerf.streak_count || 0) + 1;
      dailyPerf.is_century_hit = true;
      shouldIncrementStreak = true;
    }

    if (activeTest.id > 0 && score >= (testQuestions.length * 2) && isSetPinned(activeTest.id)) {
      togglePinSet(activeTest.id, true);
      setTimeout(() => showSelectionToast("🏆 100% Mastered • Set auto-unpinned"), 600);
    }

    appStorage.setJSON("cache_daily_perf_" + currentCandidate.roll_number, dailyPerf);
  }
  cachedBoosterPool = null;

  let modal = document.getElementById("submitModalContainer");
  if (!modal) { 
    modal = document.createElement("div"); 
    modal.id = "submitModalContainer"; 
    document.body.appendChild(modal); 
  }
  modal.className = "tcs-modal-overlay"; 
  modal.style.setProperty("display", "flex", "important");
  modal.innerHTML = `
    <div class="tcs-modal-box">
      <div class="tcs-modal-header" style="background:var(--success-dark);">Assessment Scorecard & Analysis</div>
      <div class="tcs-modal-body">
        <div class="score-highlight-card">
          <h2 class="score-highlight-title">Score: ${score.toFixed(2)} / ${(testQuestions.length * 2)}</h2>
          <p>Time Taken: ${Math.floor(tSecs / 60)}m ${tSecs % 60}s | Marking: +2.00 | -0.50</p>
        </div>
        <table class="modal-summary-table">
          <tbody>
            <tr><td>Correct Answers</td><td style="color:var(--success-dark); font-weight:bold;">${correct} (+${(correct * 2).toFixed(2)})</td></tr>
            <tr><td>Incorrect Answers</td><td style="color:var(--danger-dark); font-weight:bold;">${incorrect} (-${(incorrect * 0.50).toFixed(2)})</td></tr>
            <tr><td>Unattempted</td><td>${unattempted}</td></tr>
            <tr><td>Accuracy</td><td>${actuallyAttemptedThisExam > 0 ? (((correct / actuallyAttemptedThisExam) * 100).toFixed(1)) : 0}%</td></tr>
          </tbody>
        </table>
        ${window._pendingExamMasteredStarIds.length > 0 ? `<div id="examUnstarMasteredBar" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; margin-bottom:8px; border-radius:8px; background:var(--warning-bg-subtle); border:1px solid var(--warning-border);"><span style="font-size:11.5px; font-weight:700; color:var(--text-main);">⭐ <strong>${window._pendingExamMasteredStarIds.length}</strong> starred ${window._pendingExamMasteredStarIds.length === 1 ? "question" : "questions"} solved right</span><button type="button" id="btnExamUnstarMastered" onclick="triggerExamUnstarMastered()" style="height:28px; padding:0 11px; border-radius:6px; border:1px solid var(--success-border); background:var(--success-bg-subtle); color:var(--success-dark); font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap;">Unstar Mastered</button></div>` : ""}
        ${isSprintSession ? `<div style="font-size:11px; color:var(--tcs-blue-accent); background:var(--tcs-blue-bg-subtle); border:1px solid var(--tcs-blue-border-subtle); padding:6px 10px; border-radius:6px; text-align:center; font-weight:700; margin-bottom:6px;">⚡ Sprint Mode (${activeTest.sprintSeconds}s/Q) • Mistake Vault Shielded</div>` : ""}
        <div id="syncStatusMsg" style="font-size:12px; color:var(--tcs-blue-accent); text-align:center; font-weight:600; margin-top:8px;">Syncing results to database...</div>
      </div>
      <div class="tcs-modal-footer">
        <button type="button" class="tcs-btn btn-secondary" onclick="openSolutionsView()">View Detailed Solutions</button>
        <button type="button" class="tcs-btn btn-primary" onclick="closeExamAndReload()">Return to Home</button>
      </div>
    </div>`;

  _activeScoreSyncPromise = (async () => {
    try {
      // 🚀 FIX: attempt_date + weak_snapshot passed to Supabase (with column-missing fallback)
      const attemptInsertPayload = {
        student_roll: currentCandidate.roll_number, 
        test_id: activeTest.id, 
        score, 
        total_correct: correct, 
        total_incorrect: incorrect, 
        time_spent_seconds: tSecs,
        attempt_date: nowIso,
        ...(activeTest.id > 0 ? { weak_snapshot: weakSnapshot } : {})
      };
      let { error: insErr } = await supabaseClient.from("test_attempts").insert(attemptInsertPayload);
      if (insErr && /weak_snapshot|column .* does not exist/i.test(insErr.message || "")) {
        delete attemptInsertPayload.weak_snapshot;
        ({ error: insErr } = await supabaseClient.from("test_attempts").insert(attemptInsertPayload));
      }
      if (insErr) throw insErr;

      const sMsg = document.getElementById("syncStatusMsg"); 
      if (sMsg) { 
        sMsg.style.color = "var(--success-dark)"; 
        sMsg.innerText = "✔ Progress & Metrics Synced Successfully"; 
      }

      if (activeTest.id > 0 || activeTest.id === -6 || (activeTest.id === -1 && isSun)) {
        if (shouldIncrementStreak) {
          if (isSun) {
            showAppNoticeModal(
              "Sunday Crucible",
              "Crucible Milestone Met! 👑",
              `Sunday Crucible completed (${actuallyAttemptedThisExam}/${testQuestions.length} Qs attempted • Min target was ${requiredSundayAttempts}). Streak +1 secured!`,
              "🎉",
              "View Dashboard"
            );
          } else {
            showAppNoticeModal(
              "Daily Milestone",
              "Baseline Target Hit! 🔥",
              "You completed your 100-Question Target for today! Streak +1 secured.",
              "🎉",
              "Keep Going"
            );
          }
        } else if (isSun && isCrucible && !dailyPerf.is_century_hit) {
          showAppNoticeModal(
            "Crucible Incomplete",
            "Target Not Reached ⚠️",
            `Aapne ${actuallyAttemptedThisExam} questions attempt kiye. Sunday streak ke liye kam se kam ${requiredSundayAttempts} questions attempt karna zaroori tha. Streak update nahi hui.`,
            "⏳",
            "Dismiss"
          );
        }

        const todayStr = getLocalDateString();
        // 🚀 FIX: Upsert by (student_roll, target_date) so it never fails even if id is null
        const { data: upsertedPerf } = await supabaseClient.from("daily_performance").upsert({ 
          student_roll: currentCandidate.roll_number,
          target_date: todayStr,
          total_questions_attempted: dailyPerf.total_questions_attempted, 
          is_century_hit: dailyPerf.is_century_hit, 
          streak_count: dailyPerf.streak_count 
        }, { onConflict: "student_roll,target_date" }).select().single();
        
        if (upsertedPerf) dailyPerf = upsertedPerf;
      }

      const today = getLocalDateString();
      const { data: att } = await supabaseClient.from("daily_attendance").select("id, total_minutes_spent").eq("student_roll", currentCandidate.roll_number).eq("study_date", today).maybeSingle();
      if (att) await supabaseClient.from("daily_attendance").update({ total_minutes_spent: att.total_minutes_spent + tMins }).eq("id", att.id);
      else await supabaseClient.from("daily_attendance").insert({ student_roll: currentCandidate.roll_number, study_date: today, total_minutes_spent: tMins });

      if (activeTest.id !== -4 && activeTest.id !== -5 && activeTest.id !== -7 && !isSprintSession && statsPayload.length) await syncMistakeBank(statsPayload);
    } catch (e) { 
      console.error("Score Sync Error:", e); 
      const sMsg = document.getElementById("syncStatusMsg"); 
      if (sMsg) { 
        sMsg.style.color = "var(--danger-dark)"; 
        sMsg.innerText = "⚠ Saved in local session (Cloud sync failed)"; 
      }
    }
  })();
}

// 🚀 INSTANT 0ms OPTIMISTIC RETURN TO HOME
window.closeExamAndReload = function() { 
  closeExamModal(); 
  isExamFinished = true; 

  // 1. 0ms पर तुरंत डैशबोर्ड / खोली हुई प्लेलिस्ट पर लौटें
  updateHeaderBadges();
  renderRecentHistoryShelf();
  renderHomePlaylists();
  libraryHubDirty = true;
  if (activeSubject) libraryExplorerDirty = true;
  if (isMobilePlaylistStageOpen && window.innerWidth <= 768 && activeDashboardPlaylistId) {
    renderViewDOM('viewDashboard');
    document.body.classList.add("mobile-playlist-active");
    history.replaceState({ page: "playlist-detail", view: "viewDashboard", playlistId: String(activeDashboardPlaylistId) }, "", "#playlist_" + encodeURIComponent(String(activeDashboardPlaylistId)));
  } else {
    switchView('viewDashboard');
  }

  // 2. बैकग्राउंड में फ्रेश डेटा सिंक करें (पहले पेंडिंग स्कोर राइट पूरा होने का इंतज़ार करें)
  (async () => {
    try {
      if (_activeScoreSyncPromise) {
        await _activeScoreSyncPromise;
        _activeScoreSyncPromise = null;
      }
      await syncAttemptHistory(true);
      await fetchPlaylistsAndCheckRollover();
      await renderHomePlaylists();
      
      // 🚀 Background Sync: Analytics DOM को ताज़ा स्टेट के साथ तैयार रखें
      fetchStudentAnalytics(false);
    } catch (e) { 
      console.error("Background sync after exam:", e); 
    }
  })();
};

// ==========================================================================
// 🚀 EXAM SOLUTIONS VIEW WITH 3-WAY SMART FILTER (ALL, PRIORITY, MISTAKES)
// ==========================================================================
let currentSolutionsFilter = "all";

window.openSolutionsView = function() {
  closeExamModal();
  const examTitleEl = document.getElementById("solExamTitle");
  if (examTitleEl) examTitleEl.innerText = activeTest?.title || "Assessment";
  
  switchView("viewSolutions", false);
  history.replaceState({ view: 'viewSolutions' }, "", "#viewSolutions");
  
  currentSolutionsFilter = "all";
  renderSolutionsUI();
};

function centerFilterChipHorizontally(chipEl) {
  if (!chipEl) return;
  const strip = chipEl.closest(".quiz-filter-strip, .solutions-filter-strip, .read-filter-strip");
  if (!strip) return;

  requestAnimationFrame(() => {
    const stripRect = strip.getBoundingClientRect();
    const chipRect = chipEl.getBoundingClientRect();
    const chipCenterInStrip = (chipRect.left - stripRect.left) + strip.scrollLeft + (chipRect.width / 2);
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const targetLeft = Math.min(maxScroll, Math.max(0, chipCenterInStrip - (strip.clientWidth / 2)));

    strip.scrollTo({ left: targetLeft, behavior: "smooth" });
  });
}

function animateFilterCardsSlide(targetEl, delta) {
  if (!targetEl || !delta) return;
  const animClass = delta > 0 ? "tab-slide-left" : "tab-slide-right";
  targetEl.classList.remove("tab-slide-left", "tab-slide-right");
  void targetEl.offsetWidth;
  targetEl.classList.add(animClass);
}

window.filterSolutionsView = function(filterType) {
  const tabs = ["all", "priority", "wrong", "skipped", "marked"];
  const delta = tabs.indexOf(filterType) - tabs.indexOf(currentSolutionsFilter);
  currentSolutionsFilter = filterType;
  renderSolutionsUI();
  animateFilterCardsSlide(document.getElementById("solutionsContainer"), delta);
  centerFilterChipHorizontally(document.querySelector("#solutionsFixedFilterBar .sol-filter-btn.active"));
};
const DRILL_FILTER_SVGS = {
  layers: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`,
  starred: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`,
  target: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="4"></circle><circle cx="12" cy="12" r="1" fill="currentColor"></circle></svg>`,
  wrong: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`,
  skipped: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19"></line></svg>`,
  marked: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`
};

function buildWeakBreakdownHtml(w = 0, s = 0, m = 0) {
  const parts = [];
  if (w) parts.push(`<span class="rd-w">${w}W</span>`);
  if (s) parts.push(`<span class="rd-s">${s}S</span>`);
  if (m) parts.push(`<span class="rd-m">${m}M</span>`);
  return parts.join(`<span class="rd-dot">·</span>`);
}

const SOLUTIONS_FILTER_META = {
  priority: { label: "Priority", icon: DRILL_FILTER_SVGS.target, tone: "is-weak" },
  wrong: { label: "Mistakes", icon: DRILL_FILTER_SVGS.wrong, tone: "is-weak" },
  skipped: { label: "Skipped", icon: DRILL_FILTER_SVGS.skipped, tone: "is-skipped" },
  marked: { label: "Marked", icon: DRILL_FILTER_SVGS.marked, tone: "is-marked" }
};


function getSolutionsSubsetQuestions(filterType) {
  const list = [];
  (testQuestions || []).forEach((q, idx) => {
    const resp = userResponses?.[idx];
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
        origQNum: q.origQNum || q.qNum || (idx + 1),
        qNum: list.length + 1
      });
    }
  });
  return list;
}

function reindexPracticeQuestions(list, applyShuffle = false) {
  const ordered = applyShuffle ? shuffleArray(list || []) : [...(list || [])];
  return ordered.map((q, idx) => ({
    ...q,
    origQNum: q.origQNum || q.qNum || (idx + 1),
    qNum: idx + 1
  }));
}

window.startSolutionsSubsetDrill = function(filterType, targetMode) {
  const meta = SOLUTIONS_FILTER_META[filterType];
  if (!meta) return;

  let subset = getSolutionsSubsetQuestions(filterType);
  if (!subset.length) {
    return showSelectionToast(`No ${meta.label.toLowerCase()} questions to drill`);
  }

  subset = reindexPracticeQuestions(subset, isShuffleEnabled);

  const fullCount = (testQuestions || []).length;
  const subTitle = activeTest?.title || "Exam Solutions";
  const subLabel = activeTest?.subject || activeSubject || "Assessment";

  currentPracticeContext = {
    type: "solutions_drill",
    sourceFilter: filterType,
    id: activeTest?.id || null
  };
  practiceFullQuestions = (testQuestions || []).map((q, idx) => ({
    ...q,
    origQNum: q.origQNum || q.qNum || (idx + 1)
  }));
  practiceQuestions = subset;
  practiceBaseMetaSub = `${subLabel} • ${fullCount} Questions`;
  activePracticeSubset = {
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

  switchView("viewPractice", true);
  history.replaceState({ page: "practice-subset", view: "viewPractice", filter: filterType }, "", "#practice_subset");
  window.setPracticeMode(targetMode, { preserveSubset: true });
};

function renderSolutionsUI() {
  const container = document.getElementById("solutionsContainer");

  if (!container) return;
  container.innerHTML = "";

  const totalCount = testQuestions.length;
  let wrongCount = 0;
  let skippedCount = 0;
  let markedCount = 0;
  let priorityCount = 0;

  // 1. Calculate Mistakes, Skipped, Marked & Unified Priority Counts (No Double Counting)
  testQuestions.forEach((q, idx) => {
    const resp = userResponses[idx];
    const uAns = resp ? resp.selected : null;
    const isMarked = Boolean(resp && (resp.status === 3 || resp.status === 4));
    const isWrong = Boolean(uAns && !isOptionMatching(uAns, q.correctAnswer));
    const isSkipped = Boolean(!uAns);

    if (isWrong) wrongCount++;
    if (isSkipped) skippedCount++;
    if (isMarked) markedCount++;
    if (isWrong || isSkipped || isMarked) priorityCount++;
  });

  // 2. Fixed Sub-Header Dock (4 Compact Pills fit smoothly in 1 row)
  let filterToolbar = document.getElementById("solutionsFixedFilterBar");
  if (!filterToolbar) {
    filterToolbar = document.createElement("div");
    filterToolbar.id = "solutionsFixedFilterBar";
    filterToolbar.className = "solutions-filter-strip";
    container.parentNode.insertBefore(filterToolbar, container);
  }

  filterToolbar.innerHTML = `
    <button type="button" class="sol-filter-btn btn-all ${currentSolutionsFilter === 'all' ? 'active' : ''}" onclick="filterSolutionsView('all')">
      <span>All</span>
      <span class="filter-badge">${totalCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-priority ${currentSolutionsFilter === 'priority' ? 'active' : ''}" onclick="filterSolutionsView('priority')" title="Mistakes, Skipped & Marked for Review">
      <span>Priority</span>
      <span class="filter-badge">${priorityCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-wrong ${currentSolutionsFilter === 'wrong' ? 'active' : ''}" onclick="filterSolutionsView('wrong')" title="Incorrect Answers Only">
      <span>Mistakes</span>
      <span class="filter-badge">${wrongCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-skipped ${currentSolutionsFilter === 'skipped' ? 'active' : ''}" onclick="filterSolutionsView('skipped')" title="Unattempted / Skipped Questions">
      <span>Skipped</span>
      <span class="filter-badge">${skippedCount}</span>
    </button>
    <button type="button" class="sol-filter-btn btn-marked ${currentSolutionsFilter === 'marked' ? 'active' : ''}" onclick="filterSolutionsView('marked')" title="Questions Marked for Review">
      <span>Marked</span>
      <span class="filter-badge">${markedCount}</span>
    </button>
  `;

  // 3. Mock State for Universal Card Builder
  const mockReviewState = {
    answers: userResponses,
    isFinished: true
  };

  // 4. Render Filtered Question Cards (Single Batched DOM Insert)
  let visibleCount = 0;
  const frag = document.createDocumentFragment();
  testQuestions.forEach((q, idx) => {
    const resp = userResponses[idx];
    const uAns = resp ? resp.selected : null;
    const isWrong = Boolean(uAns && !isOptionMatching(uAns, q.correctAnswer));
    const isSkipped = Boolean(!uAns);
    const isMarked = Boolean(resp && (resp.status === 3 || resp.status === 4));

    if (currentSolutionsFilter === 'wrong' && !isWrong) return;
    if (currentSolutionsFilter === 'skipped' && !isSkipped) return;
    if (currentSolutionsFilter === 'marked' && !isMarked) return;
    if (currentSolutionsFilter === 'priority' && !(isWrong || isSkipped || isMarked)) return;

    visibleCount++;
    frag.appendChild(buildQuestionCardDOM(q, idx, 'review', mockReviewState));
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
      solSwitcherBtn.dataset.breakdownHtml = currentSolutionsFilter === "priority"
        ? buildWeakBreakdownHtml(wrongCount, skippedCount, markedCount)
        : "";
      solSwitcherBtn.dataset.visibleCount = String(visibleCount);
      solSwitcherBtn.dataset.totalCount = String(totalCount);
    } else {
      solSwitcherBtn.style.display = "none";
      solSwitcherBtn.removeAttribute("data-scope-tone");
    }
  }
  if (visibleCount > 0) container.appendChild(frag);


  // 5. Clean Slate Empty Notice
  if (visibleCount === 0) {
    const emptyNotice = document.createElement("div");
    emptyNotice.style.cssText = "text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13.5px; font-weight:700;";
    if (currentSolutionsFilter === 'wrong') {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">🎯</div>
        <strong style="color:var(--success-dark); font-size:15px; display:block;">Zero Mistakes!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">You answered every attempted question correctly in this session.</p>
      `;
    } else if (currentSolutionsFilter === 'skipped') {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">⚡</div>
        <strong style="color:var(--tcs-blue-accent); font-size:15px; display:block;">Zero Skipped Questions!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">You attempted every single question in this assessment.</p>
      `;
    } else if (currentSolutionsFilter === 'marked') {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">🟣</div>
        <strong style="color:var(--c-review); font-size:15px; display:block;">No Marked Questions!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">You did not mark any questions for review during this exam.</p>
      `;
    } else if (currentSolutionsFilter === 'priority') {
      emptyNotice.innerHTML = `
        <div style="font-size:32px; margin-bottom:10px;">🏆</div>
        <strong style="color:var(--success-dark); font-size:15px; display:block;">Flawless Execution!</strong>
        <p style="margin-top:4px; font-weight:500; font-size:12.5px;">Zero mistakes, zero skips, and zero doubtful marked questions.</p>
      `;
    }
    container.appendChild(emptyNotice);
  }
}

const PALETTE_STATUS_CLASSES = ["not-visited", "not-answered", "answered", "review", "ans-review"];

function renderPaletteGrid() {
  const grid = document.getElementById("paletteGrid");
  if (!grid) return;

  if (!grid.dataset.delegated) {
    grid.dataset.delegated = "1";
    grid.addEventListener("click", (e) => {
      const btn = e.target.closest(".palette-btn");
      if (!btn || btn.classList.contains("locked-q")) return;
      const idx = Number(btn.dataset.qIdx);
      if (!Number.isNaN(idx)) renderQuestion(idx);
    });
  }

  const isSprint = Boolean(activeTest?.sprintSeconds > 0);
  const needsRebuild = grid.children.length !== testQuestions.length;

  if (needsRebuild) {
    const frag = document.createDocumentFragment();
    testQuestions.forEach((q, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.qIdx = String(idx);
      btn.textContent = q.qNum;
      frag.appendChild(btn);
    });
    grid.innerHTML = "";
    grid.appendChild(frag);
  }

  for (let idx = 0; idx < testQuestions.length; idx++) {
    const btn = grid.children[idx];
    if (!btn) continue;
    const q = testQuestions[idx];
    const resp = userResponses[idx];
    const stCls = PALETTE_STATUS_CLASSES[resp?.status] || "not-visited";
    const isLocked = isSprint && Boolean(resp?.locked);
    const nextClass = `palette-btn ${stCls}${idx === currentIndex ? " active-q" : ""}${isLocked ? " locked-q" : ""}`;

    if (btn.className !== nextClass) btn.className = nextClass;
    if (btn.textContent !== String(q.qNum)) btn.textContent = q.qNum;
    const nextTitle = isLocked ? "Locked in Sprint Mode" : "";
    if (btn.title !== nextTitle) btn.title = nextTitle;
  }
}

// ==========================================================================
// 10. REFACTORED PERFORMANCE ANALYTICS & TELEMETRY ENGINE
// ==========================================================================

// 📈 DYNAMIC SPARKLINE SVG GENERATOR (SYNTAX FIXED)
function drawSparkline(id, data, color) {
  const el = document.getElementById(id); 
  if (!el) return; 
  if (!data?.length) return el.innerHTML = '';
  const max = Math.max(...data, 1), min = Math.min(...data, 0), range = Math.max(max - min, 1);
  const len = Math.max(data.length - 1, 1);
  const pts = data.map((v, i) => `${(i / len) * 60},${28 - (((v - min) / range) * 22)}`).join(" ");
  el.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 60 30" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// 🚀 8.1: TOP STATS & SPARKLINES RENDERER
function renderAnalyticsTopStats(telemetry) {
  const { accVal, nCorr, nIncorr, streak, avgSpd, accTrends, speedTrends, attMap } = telemetry;

  // 1. Header Badges Sync (Single Source of Truth)
  updateHeaderBadges(streak, accVal);


  // 2. Top Metric Cards
  const eAcc = document.getElementById("statAccuracy"); 
  if (eAcc) eAcc.innerHTML = `<div style="display:flex; align-items:baseline; gap:6px;"><span>${accVal}%</span><span style="font-size:10px; font-weight:700; color:var(--success-dark); font-family:var(--font-family);">+${nCorr}</span><span style="font-size:10px; font-weight:700; color:var(--danger-dark); font-family:var(--font-family);">-${nIncorr}</span></div>`;
  
  const eStr = document.getElementById("statStreak"); 
  if (eStr) eStr.innerHTML = `<div style="display:flex; align-items:baseline; gap:6px;"><span>${streak} 🔥</span><span style="font-size:10px; font-weight:700; color:var(--tcs-blue-accent); font-family:var(--font-family); text-transform:uppercase;">${streak > 2 ? 'Consistent' : 'Starting'}</span></div>`;
  
  const eSpd = document.getElementById("statSpeed"); 
  if (eSpd) eSpd.innerHTML = `<div style="display:flex; align-items:baseline; gap:6px;"><span>${avgSpd}s</span><span style="font-size:10px; font-weight:700; color:var(--tcs-blue-accent); font-family:var(--font-family); text-transform:uppercase;">${avgSpd <= 15 ? 'Rapid' : (avgSpd > 35 ? 'Thorough' : 'Balanced')}</span></div>`;

  // 3. Dynamic Sparklines
  drawSparkline("sparkAccuracy", accTrends.slice(-10), "var(--tcs-blue-accent)");
  drawSparkline("sparkStreak", Object.keys(attMap).sort().slice(-10).map(d => attMap[d] || 0), "var(--warning)");
  drawSparkline("sparkSpeed", speedTrends.slice(-10), "var(--success)");
}

function getTacticalStatsForDate(d, atts = [], attMap = {}) {
  const isToday = (d === getLocalDateString());
  let dCorr = 0;
  let dIncorr = 0;
  let dSecs = 0;
  let dSpecialSessions = 0;
  const dAttemptedTests = new Set();
  const dMasteredTests = new Set();

  (atts || []).forEach((a, idx) => {
    const attDate = getAttemptLocalDate(a.attempt_date);
    if (attDate === d) {
      const c = a.total_correct || 0;
      const ic = a.total_incorrect || 0;
      dCorr += c;
      dIncorr += ic;
      dSecs += (a.time_spent_seconds || 0);

      const tidNum = Number(a.test_id);
      if (tidNum > 0) {
        dAttemptedTests.add(String(tidNum));
        const cat = catalogMap.get(String(tidNum));
        const tQs = cat ? (cat.total_questions || 10) : ((c + ic) || 10);
        const maxM = tQs * 2;
        const pct = maxM > 0 ? (parseFloat(a.score || 0) / maxM) * 100 : 0;
        if (pct >= 100) dMasteredTests.add(String(tidNum));
      } else if (tidNum < 0 && (c + ic) > 0) {
        dSpecialSessions++;
        if (ic === 0 && c > 0) dMasteredTests.add(`sp_${tidNum}_${idx}`);
      }
    }
  });

  const dSetsAttempted = dAttemptedTests.size + dSpecialSessions;
  const dQAttempted = dCorr + dIncorr;
  const dAvgQsPerSet = dSetsAttempted > 0 ? Math.round(dQAttempted / dSetsAttempted) : 0;
  const dGross = dCorr * 2.0;
  const dBleed = Math.round(dIncorr * 0.5 * 100) / 100;
  const dNet = Math.round((dGross - dBleed) * 100) / 100;
  const dAcc = dQAttempted > 0 ? Math.round((dCorr / dQAttempted) * 100) : 0;
  const dAvgPace = dQAttempted > 0 ? Math.round(dSecs / dQAttempted) : 0;

  let dPromoted = 0;
  let dFreshErrors = 0;
  (userWeakQuestions || []).forEach(q => {
    if (getAttemptLocalDate(q.last_attempt_date) === d) {
      if ((q.mastery_streak || 0) > 0) dPromoted++;
      else if ((q.times_wrong || 0) > 0) dFreshErrors++;
    }
  });

  const dMins = attMap[d] || 0;

  return {
    date: d,
    isToday,
    dCorr,
    dIncorr,
    dQAttempted,
    dSetsAttempted,
    dAvgQsPerSet,
    dGross,
    dBleed,
    dNet,
    dAcc,
    dAvgPace,
    dPromoted,
    dFreshErrors,
    dMins,
    dMasteredCount: dMasteredTests.size
  };
}

window.switchTacticalDate = function(targetDate) {
  if (!cachedWeeklyContext || !cachedWeeklyContext.past7.includes(targetDate)) return;
  if (activeTacticalDate === targetDate && document.getElementById("tacticalSheetCard")) return;
  activeTacticalDate = targetDate;
  renderWeeklyConsistencyTrack(cachedWeeklyContext, true);
};

window.stepTacticalDate = function(dir) {
  if (!cachedWeeklyContext) return;
  const { past7 } = cachedWeeklyContext;
  const currIdx = past7.indexOf(activeTacticalDate || past7[0]);
  if (currIdx === -1) return;
  const nextIdx = currIdx - dir;
  if (nextIdx >= 0 && nextIdx < past7.length) {
    window.switchTacticalDate(past7[nextIdx]);
  }
};

function buildTacticalSheetViewData(context, currIdx) {
  const { attMap = {}, past7 = [], atts = [] } = context;
  const canStepBack = currIdx < past7.length - 1;
  const canStepForward = currIdx > 0;

  let dateLabel = "Today";
  if (currIdx === 1) {
    dateLabel = "Yesterday";
  } else if (currIdx > 1) {
    const dObj = new Date(`${activeTacticalDate}T00:00:00`);
    dateLabel = dObj.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  const dStats = getTacticalStatsForDate(activeTacticalDate, atts, attMap);
  const isToday = dStats.isToday;
  const titleText = `🎯 ${isToday ? "Today's" : (currIdx === 1 ? "Yesterday's" : dateLabel)} Balance Sheet`;

  let verdictHtml = "";
  if (dStats.dQAttempted === 0 && dStats.dMins === 0) {
    verdictHtml = `
      <div class="today-tactical-footer">
        <span>🎯 <strong>Ready for Action:</strong> ${isToday ? "No tests attempted today. Launch today's payload to start tracking daily output!" : "No sessions or practice tests logged on this date."}</span>
      </div>
    `;
  } else if (dStats.dBleed === 0 && dStats.dCorr > 0) {
    verdictHtml = `
      <div class="today-tactical-footer verdict-green">
        <span>🏆 <strong>Flawless Precision:</strong> Zero negative penalties ${isToday ? "today" : "on this date"}! 100% score retention across attempted sets.</span>
      </div>
    `;
  } else if (dStats.dGross > 0 && (dStats.dBleed / dStats.dGross) > 0.20) {
    verdictHtml = `
      <div class="today-tactical-footer verdict-red">
        <span>⚠️ <strong>Penalty Warning:</strong> Negative bleed (-${dStats.dBleed.toFixed(1)}) took over 20% of ${isToday ? "today's" : "that day's"} earnings. Curtail 50/50 doubts.</span>
      </div>
    `;
  } else {
    verdictHtml = `
      <div class="today-tactical-footer verdict-blue">
        <span>⚡ <strong>Disciplined Scoring:</strong> +${dStats.dNet.toFixed(1)} net marks realized with ${dStats.dAcc}% strike-rate.</span>
      </div>
    `;
  }

  const formatNetVal = dStats.dNet > 0 ? `+${dStats.dNet.toFixed(1)}` : (dStats.dNet < 0 ? `${dStats.dNet.toFixed(1)}` : `0.0`);
  const netColorStyle = dStats.dNet > 0 ? "color:var(--success-dark);" : (dStats.dNet < 0 ? "color:var(--danger-dark);" : "color:var(--text-main);");
  const accColorStyle = dStats.dAcc >= 80 ? "color:var(--success-dark);" : (dStats.dAcc >= 60 ? "color:var(--warning-dark);" : "color:var(--danger-dark);");

  const bentoHtml = `
    <div class="today-bento-cell">
      <span class="today-bento-label">Sets Attempted</span>
      <strong class="today-bento-value" style="color:var(--tcs-blue-accent);">${dStats.dSetsAttempted} ${dStats.dSetsAttempted === 1 ? 'Set' : 'Sets'}</strong>
      <span class="today-bento-sub">${dStats.dMasteredCount} Mastered • ${dStats.dSetsAttempted > 0 ? `Avg ${dStats.dAvgQsPerSet} Qs/Set` : '0 Avg'}</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Questions Solved</span>
      <strong class="today-bento-value" style="color:var(--text-main);">${dStats.dQAttempted} Qs</strong>
      <span class="today-bento-sub">${dStats.dCorr} Correct • ${dStats.dIncorr} Wrong</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Daily Strike-Rate</span>
      <strong class="today-bento-value" style="${accColorStyle}">${dStats.dAcc}%</strong>
      <span class="today-bento-sub">${dStats.dQAttempted > 0 ? `${dStats.dCorr}/${dStats.dQAttempted} Hit Ratio` : 'No attempts'}</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Net Realized P&L</span>
      <strong class="today-bento-value" style="${netColorStyle}">${formatNetVal}</strong>
      <span class="today-bento-sub">+${dStats.dGross.toFixed(1)} Earned • -${dStats.dBleed.toFixed(1)} Bleed</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Time & Solving Pace</span>
      <strong class="today-bento-value" style="color:var(--tcs-blue-accent);">${dStats.dMins >= 60 ? `${Math.floor(dStats.dMins / 60)}h ${dStats.dMins % 60}m` : `${dStats.dMins}m`}</strong>
      <span class="today-bento-sub">${dStats.dAvgPace > 0 ? `Avg ${dStats.dAvgPace}s/Q` : 'No timer logged'}</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Vault Recovery Delta</span>
      <strong class="today-bento-value" style="color:var(--success-dark);">${dStats.dPromoted > 0 ? `+${dStats.dPromoted}` : '0'} Promoted</strong>
      <span class="today-bento-sub">vs ${dStats.dFreshErrors} New Leaks Flagged</span>
    </div>
  `;

  return { titleText, dateLabel, canStepBack, canStepForward, bentoHtml, verdictHtml };
}

function renderWeeklyConsistencyTrack(context, isDateSwitchOnly = false) {
  const { attMap = {}, past7 = [], todayStr, dailyQuestionsMap = {} } = context;
  const extra = document.getElementById("extraAnalyticsSummary");
  if (!extra || !past7.length) return;

  if (!activeTacticalDate || !past7.includes(activeTacticalDate)) {
    activeTacticalDate = todayStr || past7[0];
  }

  const currIdx = past7.indexOf(activeTacticalDate);
  const sheet = buildTacticalSheetViewData(context, currIdx);

  // 🚀 FAST IN-PLACE UPDATE (ZERO CARD REBUILD & ZERO DUPLICATE LISTENERS)
  if (isDateSwitchOnly && document.getElementById("tacticalSheetCard")) {
    const titleEl = document.getElementById("tacticalSheetTitle");
    const prevBtn = document.getElementById("btnTacticalPrev");
    const nextBtn = document.getElementById("btnTacticalNext");
    const lblEl = document.getElementById("tacticalStepperLabel");
    const gridEl = document.getElementById("tacticalBentoGrid");
    const verdictSlot = document.getElementById("tacticalVerdictSlot");

    if (titleEl) titleEl.innerText = sheet.titleText;
    if (prevBtn) prevBtn.disabled = !sheet.canStepBack;
    if (nextBtn) nextBtn.disabled = !sheet.canStepForward;
    if (lblEl) lblEl.innerText = sheet.dateLabel;
    if (verdictSlot) verdictSlot.innerHTML = sheet.verdictHtml;

    if (gridEl) {
      gridEl.classList.add("shutter-fade");
      gridEl.innerHTML = sheet.bentoHtml;
      void gridEl.offsetWidth;
      gridEl.classList.remove("shutter-fade");
    }

    extra.querySelectorAll(".weekly-node-col[data-date]").forEach(col => {
      col.classList.toggle("node-active-day", col.dataset.date === activeTacticalDate);
    });
    return;
  }

  const dots = past7.slice().reverse().map(d => {
    const mins = attMap[d] || 0;
    const qCount = dailyQuestionsMap[d] || 0;
    const localDateObj = new Date(`${d}T00:00:00`);
    const dayLabel = localDateObj.toLocaleDateString('en-US', { weekday: 'narrow' });
    const dateFormatted = localDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const isActive = (d === activeTacticalDate);

    let nodeClass = "node-tier-inactive";
    let nodeIcon = "•";
    let hoverTitle = `${dateFormatted}: Rest / Inactive`;

    const isThisToday = (d === todayStr);
    const isSundayCentury = isThisToday && isSunday() && dailyPerf?.is_century_hit;

    if (qCount >= 300) {
      nodeClass = "node-tier-crown";
      nodeIcon = `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/></svg>`;
      hoverTitle = `${dateFormatted}: Apex Crucible Conquered (${qCount} Qs • ${Math.floor(mins / 60)}h ${mins % 60}m)`;
    } else if (qCount >= 200) {
      nodeClass = "node-tier-overdrive";
      nodeIcon = `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
      hoverTitle = `${dateFormatted}: Double Century Overdrive (${qCount} Qs • ${Math.floor(mins / 60)}h ${mins % 60}m)`;
    } else if (qCount >= 100 || isSundayCentury) {
      nodeClass = "node-tier-century";
      nodeIcon = "✓";
      hoverTitle = `${dateFormatted}: Daily Milestone Secured (${qCount} Qs • ${Math.floor(mins / 60)}h ${mins % 60}m)`;
    } else if (mins > 0 || qCount > 0) {
      nodeClass = "node-tier-presence";
      nodeIcon = "✓";
      hoverTitle = `${dateFormatted}: Session Logged (${qCount} Qs • ${mins}m)`;
    }

    return `
      <div class="weekly-node-col ${isActive ? 'node-active-day' : ''}" data-date="${d}" onclick="switchTacticalDate('${d}')" title="Tap to view ${dateFormatted} metrics">
        <span class="weekly-node-day">${dayLabel}</span>
        <span class="weekly-track-node ${nodeClass}" title="${hoverTitle}">${nodeIcon}</span>
      </div>
    `;
  }).join("");

  let last7Mins = 0;
  past7.forEach(d => { last7Mins += (attMap[d] || 0); });

  extra.innerHTML = `
    <div class="profile-section-card" id="tacticalSheetCard" style="padding:14px 16px; border-left:4px solid var(--success); display:flex; flex-direction:column; justify-content:space-between; user-select:none;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <h4 id="tacticalSheetTitle" style="font-size:13.5px; font-weight:800; color:var(--tcs-blue-header); margin:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sheet.titleText}</h4>
        <div class="tactical-stepper-wrap">
          <button type="button" id="btnTacticalPrev" class="btn-stepper-nav" onclick="stepTacticalDate(-1)" title="Previous Day" ${sheet.canStepBack ? "" : "disabled"}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <span id="tacticalStepperLabel" class="stepper-date-label">${sheet.dateLabel}</span>
          <button type="button" id="btnTacticalNext" class="btn-stepper-nav" onclick="stepTacticalDate(1)" title="Next Day" ${sheet.canStepForward ? "" : "disabled"}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
      </div>

      <div id="tacticalBentoGrid" class="today-bento-grid tactical-sheet-body">${sheet.bentoHtml}</div>
      <div id="tacticalVerdictSlot" style="margin-top:auto;">${sheet.verdictHtml}</div>
    </div>

    <div class="profile-section-card" style="padding:14px 16px; border-left:4px solid var(--tcs-blue-accent); display:flex; flex-direction:column; justify-content:space-between;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <h4 style="font-size:13.5px; font-weight:800; color:var(--tcs-blue-header); margin:0;">📊 Weekly Consistency Track</h4>
        <span style="font-size:11px; font-weight:700; color:var(--tcs-blue-accent); font-family:var(--font-mono);">${Object.keys(attMap).filter(d => past7.includes(d)).length} / 7 Days Active</span>
      </div>
      <div class="weekly-track-container">${dots}</div>
      <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted); margin-top:auto;">
        <span>Total: <strong style="color:var(--tcs-blue-accent); font-family:var(--font-mono);">${Math.floor(last7Mins / 60)}h ${last7Mins % 60}m</strong></span>
        <span>Daily Pace: <strong style="color:var(--tcs-blue-accent); font-family:var(--font-mono);">${Math.round(last7Mins / 7)}m / day</strong></span>
      </div>
    </div>
  `;

  const cardEl = document.getElementById("tacticalSheetCard");
  if (cardEl && !cardEl.dataset.swipeBound) {
    cardEl.dataset.swipeBound = "1";
    let tStartX = 0, tStartY = 0, tStartTime = 0;

    cardEl.addEventListener("touchstart", (e) => {
      tStartX = e.touches[0].clientX;
      tStartY = e.touches[0].clientY;
      tStartTime = Date.now();
    }, { passive: true });

    cardEl.addEventListener("touchend", (e) => {
      const diffX = e.changedTouches[0].clientX - tStartX;
      const diffY = e.changedTouches[0].clientY - tStartY;
      const duration = Date.now() - tStartTime;

      if (Math.abs(diffX) > 40 && Math.abs(diffX) > Math.abs(diffY) * 1.2 && duration < 500) {
        if (diffX < 0) window.stepTacticalDate(-1);
        else window.stepTacticalDate(1);
      }
    }, { passive: true });
  }
}


// 🚀 8.3: SYLLABUS, DOMAIN INSIGHTS & RADAR VIEW RENDERER
function renderDomainCompetencyMatrix(matrixData) {
  const { subStats, attemptedTests, masteredTests } = matrixData;

  // 1. Dual-Track Syllabus Progress
  const totalCatalogCount = catalogData.length || 1;
  const coveredPct = Math.min(100, Math.round((attemptedTests.size / totalCatalogCount) * 100));
  const masteredPct = Math.min(100, Math.round((masteredTests.size / totalCatalogCount) * 100));

  const eSyl = document.getElementById("syllabusPercentTxt");
  if (eSyl) eSyl.innerText = `${coveredPct}% Covered • ${masteredPct}% Mastered`;
  const attFill = document.getElementById("syllabusAttemptedFill");
  if (attFill) attFill.style.width = coveredPct + "%";
  const masFill = document.getElementById("syllabusLinearFill");
  if (masFill) masFill.style.width = masteredPct + "%";

  const sAttCount = document.getElementById("sylAttemptedCount");
  if (sAttCount) sAttCount.innerText = `${attemptedTests.size}/${totalCatalogCount}`;
  const sMasCount = document.getElementById("sylMasteredCount");
  if (sMasCount) sMasCount.innerText = `${masteredTests.size}/${totalCatalogCount}`;

  const meterBox = document.querySelector("#actionableInsightsCard .linear-meter-box");
  if (meterBox) {
    let paceStrip = document.getElementById("syllabusPaceStrip");
    if (!paceStrip) {
      paceStrip = document.createElement("div");
      paceStrip.id = "syllabusPaceStrip";
      paceStrip.className = "syllabus-pace-strip";
      meterBox.appendChild(paceStrip);
    }

    const rawExamDate = currentCandidate?.target_exam_date || (currentCandidate?.roll_number ? appStorage.get("target_exam_date_" + currentCandidate.roll_number, "") : "");
    const unattemptedSetsCount = Math.max(0, totalCatalogCount - attemptedTests.size);

    if (!rawExamDate) {
      paceStrip.innerHTML = `<span>📅 Set a <strong>Target Exam Date</strong> in Profile to track daily set pace (${unattemptedSetsCount} unattempted sets left).</span>`;
    } else {
      const todayMidnight = new Date(`${getLocalDateString()}T00:00:00`);
      const examMidnight = new Date(`${rawExamDate}T00:00:00`);
      const daysLeft = isNaN(examMidnight.getTime()) ? null : Math.ceil((examMidnight - todayMidnight) / 86400000);

      if (daysLeft === null) {
        paceStrip.innerHTML = `<span>📅 Invalid exam date format.</span>`;
      } else if (daysLeft <= 0) {
        paceStrip.innerHTML = `<span>🏁 <strong>Exam Window Reached</strong> • ${unattemptedSetsCount} unattempted sets remaining</span><span class="syllabus-pace-badge">${daysLeft === 0 ? "TODAY" : "PASSED"}</span>`;
      } else {
        const setsPerDay = unattemptedSetsCount > 0 ? Math.max(1, Math.ceil(unattemptedSetsCount / daysLeft)) : 0;
        const examLabel = (currentCandidate?.target_exam || "Target Exam").trim();
        paceStrip.innerHTML = `<span>🎯 <strong>${examLabel}:</strong> ${daysLeft}d left • ${unattemptedSetsCount} sets left → <strong>${setsPerDay} set${setsPerDay === 1 ? "" : "s"}/day</strong></span><span class="syllabus-pace-badge">${daysLeft} DAYS LEFT</span>`;
      }
    }
  }

  // 2. Strongest & Weakest Domain Insights
  let bestSub = null, worstSub = null;
  Object.entries(subStats).forEach(([name, data]) => {
    const acc = data.max > 0 ? (data.earned / data.max) * 100 : 0;
    const info = { name, acc, ...data };
    if (!bestSub || info.acc > bestSub.acc) bestSub = info; 
    if (!worstSub || info.acc < worstSub.acc) worstSub = info;
  });

  const iS = document.getElementById("insightStrong"); 
  if (iS) iS.innerHTML = bestSub?.sets > 0 
    ? `<div style="display:flex; justify-content:space-between; align-items:center;"><strong>🔥 Strongest Domain: ${bestSub.name}</strong><span style="font-weight:800; font-family:var(--font-mono); color:var(--success-dark);">${Math.round(bestSub.acc)}%</span></div><div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">High strike-rate across ${bestSub.sets} unique sets (${bestSub.correct} correct answers).</div>` 
    : `<strong>🔥 Strongest:</strong> Complete sets to identify your core strength.`;
  
  const iW = document.getElementById("insightWeak"); 
  if (iW) iW.innerHTML = worstSub?.sets > 0 
    ? `<div style="display:flex; justify-content:space-between; align-items:center;"><strong>⚠️ Priority Focus: ${worstSub.name}</strong><span style="font-weight:800; font-family:var(--font-mono); color:var(--danger-dark);">${Math.round(worstSub.acc)}%</span></div><div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">Negative penalty bleed: <strong style="color:var(--danger-dark);">-${(worstSub.incorrect * 0.50).toFixed(1)} Marks</strong> (${worstSub.incorrect} wrong in best attempts). Curtail guesswork here.</div>` 
    : `<strong>⚠️ Priority Focus:</strong> Attempt diagnostic assessments to flag weaker domains.`;

    // 3. Grid Viewport (Uses Phase 1 Pre-Sorted O(1) Subject Index)
  const subList = getSortedCatalogSubjects().map(s => {
    const st = subStats[s] || { earned: 0, max: 0, sets: 0 };
    return { subject: s, pct: st.max > 0 ? Math.max(0, Math.round((st.earned / st.max) * 100)) : 0 };
  });


  const gView = document.getElementById("gridViewport");
  if (gView) { 
    gView.innerHTML = subList.map(item => `
      <div class="micro-domain-chip">
        <div class="micro-chip-top">
          <span class="micro-chip-title" title="${item.subject}">${item.subject}</span>
          <span class="micro-chip-val">${item.pct}%</span>
        </div>
        <div class="micro-chip-bar">
          <div class="micro-chip-fill" style="width: ${item.pct}%;"></div>
        </div>
      </div>
    `).join("");
  }

  // 4. Radar Canvas Drawing
  const isAnalyticsVisible = document.getElementById("viewAnalytics")?.style.display === "flex";
  const rCanvas = document.getElementById("subjectRadarChart");
  if (rCanvas && window.Chart && isAnalyticsVisible) {
    const isDark = document.body.classList.contains("dark-theme"), 
          gColor = isDark ? "rgba(148, 163, 184, 0.15)" : "rgba(15, 23, 42, 0.08)", 
          aColor = isDark ? "#38bdf8" : "#2563eb";

    if (subjectRadarChartInstance) subjectRadarChartInstance.destroy();
    subjectRadarChartInstance = new Chart(rCanvas, {
      type: 'radar',
      data: { 
        labels: subList.map(s => s.subject.length > 12 ? s.subject.substring(0, 10) + ".." : s.subject), 
        datasets: [{ 
          label: 'Competency %', 
          data: subList.map(s => s.pct), 
          backgroundColor: isDark ? "rgba(56, 189, 248, 0.25)" : "rgba(37, 99, 235, 0.18)", 
          borderColor: aColor, 
          borderWidth: 2, 
          pointBackgroundColor: aColor, 
          pointRadius: 3 
        }] 
      },
      options: { 
        responsive: true, 
        maintainAspectRatio: false, 
        plugins: { legend: { display: false } }, 
        scales: { 
          r: { 
            angleLines: { color: gColor }, 
            grid: { color: gColor }, 
            pointLabels: { color: isDark ? "#94a3b8" : "#475569", font: { size: 10, weight: '700' } }, 
            suggestedMin: 0, 
            suggestedMax: 100, 
            ticks: { display: false, stepSize: 25 } 
          } 
        } 
      }
    });
  }
}

window.scrollMasterySlide = function(index) {
  const track = document.getElementById("masteryCarouselTrack");
  if (!track) return;
  track.scrollTo({ left: index * (track.offsetWidth || 1), behavior: 'smooth' });
};

window.scrollBleedSlide = function(index) {
  const track = document.getElementById("bleedCarouselTrack");
  if (!track) return;
  track.scrollTo({ left: index * (track.offsetWidth || 1), behavior: 'smooth' });
};

function initAnalyticsCarousels() {
  const mTrack = document.getElementById("masteryCarouselTrack");
  const mDot0 = document.getElementById("masteryDot0");
  const mDot1 = document.getElementById("masteryDot1");
  if (mTrack && mDot0 && mDot1) {
    mTrack.addEventListener("scroll", () => {
      const width = mTrack.offsetWidth || 1;
      const idx = Math.round(mTrack.scrollLeft / width);
      mDot0.classList.toggle("active", idx === 0);
      mDot1.classList.toggle("active", idx !== 0);
      if (idx === 0 && subjectRadarChartInstance) {
        try { subjectRadarChartInstance.resize(); } catch (e) {}
      }
    }, { passive: true });
  }

  const bTrack = document.getElementById("bleedCarouselTrack");
  const bDot0 = document.getElementById("bleedDot0");
  const bDot1 = document.getElementById("bleedDot1");
  if (bTrack && bDot0 && bDot1) {
    bTrack.addEventListener("scroll", () => {
      const width = bTrack.offsetWidth || 1;
      const idx = Math.round(bTrack.scrollLeft / width);
      bDot0.classList.toggle("active", idx === 0);
      bDot1.classList.toggle("active", idx !== 0);
    }, { passive: true });
  }
}

function renderAuditAndRetentionEngines(totals = {}, subStats = {}) {
  const nCorr = totals.nCorr || 0;
  const nIncorr = totals.nIncorr || 0;
  const totalQ = totals.totalQ || (nCorr + nIncorr);

  let totalMistakes = 0, masteredMistakes = 0, loopMistakes = 0, unaddressedMistakes = 0;
  if (Array.isArray(userWeakQuestions)) {
    for (const q of userWeakQuestions) {
      if ((q.times_wrong || 0) <= 0) continue;
      totalMistakes++;
      const streak = q.mastery_streak || 0;
      if (streak >= 4) masteredMistakes++;
      else if (streak >= 1) loopMistakes++;
      else if (streak === 0) unaddressedMistakes++;
    }
  }
  const recoveryRate = totalMistakes > 0 ? Math.round((masteredMistakes / totalMistakes) * 100) : 0;
  const activePipelineRate = totalMistakes > 0 ? Math.min(100, Math.round(((masteredMistakes + loopMistakes) / totalMistakes) * 100)) : 0;

  const fBadge = document.getElementById("funnelRateBadge");
  if (fBadge) fBadge.innerText = `${recoveryRate}% RECOVERED`;

  const fActiveFill = document.getElementById("funnelActiveFill");
  if (fActiveFill) fActiveFill.style.width = `${activePipelineRate}%`;

  const fMasteredFill = document.getElementById("funnelMasteredFill");
  if (fMasteredFill) fMasteredFill.style.width = `${recoveryRate}%`;

  const fUnaddressed = document.getElementById("funnelUnaddressedVal");
  if (fUnaddressed) fUnaddressed.innerText = unaddressedMistakes;

  const fLoop = document.getElementById("funnelLoopVal");
  if (fLoop) fLoop.innerText = loopMistakes;

  const fCleared = document.getElementById("funnelClearedVal");
  if (fCleared) fCleared.innerText = masteredMistakes;

  const fNote = document.getElementById("funnelFooterNote");
  if (fNote) {
    if (totalMistakes === 0) {
      fNote.style.borderLeftColor = "var(--success)";
      fNote.innerHTML = `🛡️ <strong style="color:var(--success-dark);">Clean Slate:</strong> Zero mistakes logged. All questions attempted accurately!`;
    } else if (recoveryRate >= 75) {
      fNote.style.borderLeftColor = "var(--success)";
      fNote.innerHTML = `🏆 <strong style="color:var(--success-dark);">Exceptional Retention:</strong> ${masteredMistakes} of ${totalMistakes} mistakes permanently mastered into long-term recall.`;
    } else if (loopMistakes > 0) {
      fNote.style.borderLeftColor = "var(--warning)";
      fNote.innerHTML = `⚡ <strong style="color:var(--warning-dark);">${loopMistakes} questions</strong> advancing through the review loop. Clear upcoming Mastery Booster sets to lock them into Streak 4.`;
    } else {
      fNote.style.borderLeftColor = "var(--danger)";
      fNote.innerHTML = `⚠️ <strong style="color:var(--danger-dark);">${unaddressedMistakes} fresh errors</strong> awaiting first review. Launch Mistake Bank or Daily Booster to start the recovery cycle.`;
    }
  }

  const formatScore = (val) => {
    const num = Number(val);
    return Number.isInteger(num) ? num.toString() : num.toFixed(2);
  };

  const grossEarned = nCorr * 2.00;
  const penaltyBleed = nIncorr * 0.50;
  const netRealized = Math.max(0, grossEarned - penaltyBleed);

  let bleedPercentage = "0.0";
  let scoreEfficiency = 0;

  if (grossEarned > 0) {
    bleedPercentage = ((penaltyBleed / grossEarned) * 100).toFixed(1);
    scoreEfficiency = Math.max(0, Math.min(100, Math.round((netRealized / grossEarned) * 100)));
  } else if (penaltyBleed > 0) {
    bleedPercentage = "100.0";
    scoreEfficiency = 0;
  }

  const bBadge = document.getElementById("bleedRatioBadge");
  if (bBadge) {
    bBadge.innerText = penaltyBleed > 0 ? `-${formatScore(penaltyBleed)} MARKS LOST` : `0 MARKS LOST`;
    bBadge.classList.toggle("is-zero", penaltyBleed === 0);
  }

  const bGrossVal = document.getElementById("bleedGrossVal");
  if (bGrossVal) bGrossVal.innerText = `+${formatScore(grossEarned)}`;
  const bGrossSub = document.getElementById("bleedGrossSub");
  if (bGrossSub) bGrossSub.innerHTML = `<span>${nCorr} ✓</span> <small>(+2)</small>`;

  const bPenVal = document.getElementById("bleedPenaltyVal");
  if (bPenVal) bPenVal.innerText = `-${formatScore(penaltyBleed)}`;
  const bPenSub = document.getElementById("bleedPenaltySub");
  if (bPenSub) bPenSub.innerHTML = `<span>${nIncorr} ✗</span> <small>(-0.5)</small>`;

  const bNetVal = document.getElementById("bleedNetVal");
  if (bNetVal) bNetVal.innerText = `${formatScore(netRealized)}`;
  const bNetSub = document.getElementById("bleedNetSub");
  if (bNetSub) bNetSub.innerText = `${scoreEfficiency}% Retained`;

  let regularQuestionsTotal = 0;
  let regularQuestionsAttempted = 0;
  Object.values(subStats || {}).forEach(st => {
    regularQuestionsTotal += (st.max || 0) / 2;
    regularQuestionsAttempted += (st.correct || 0) + (st.incorrect || 0);
  });
  const skippedQuestionsCount = Math.max(0, regularQuestionsTotal - regularQuestionsAttempted);
  const skipRatePct = regularQuestionsTotal > 0 ? ((skippedQuestionsCount / regularQuestionsTotal) * 100).toFixed(1) : "0.0";
  const skipDisciplineLabel = regularQuestionsTotal === 0
    ? "No Data"
    : (parseFloat(skipRatePct) <= 15 ? "High Commitment" : (parseFloat(skipRatePct) <= 35 ? "Selective Skip" : "Heavy Skipping"));

  const bleedMetricsGrid = document.querySelector("#negativeBleedCard .bleed-metrics-grid");
  if (bleedMetricsGrid) {
    let skipStrip = document.getElementById("bleedSkipRateRow");
    if (!skipStrip) {
      skipStrip = document.createElement("div");
      skipStrip.id = "bleedSkipRateRow";
      skipStrip.className = "bleed-skip-strip";
      bleedMetricsGrid.insertAdjacentElement("afterend", skipStrip);
    }
    skipStrip.innerHTML = `<span>⏭️ Skip Discipline: <span class="bleed-skip-val">${skipRatePct}%</span> (${skippedQuestionsCount} skipped)</span><span class="bleed-skip-val">${skipDisciplineLabel}</span>`;
  }

  // 🎯 3. SUBJECT-WISE LEAK MATRIX COMPILER (Multi-Factor Risk & Precision Locked)
  const matrixContainer = document.getElementById("subjectLeakMatrixContainer");
  const subjectList = Object.entries(subStats)
    .map(([name, data]) => {
      const wrong = data.incorrect || 0;
      const correct = data.correct || 0;
      const attempted = correct + wrong;
      // Precision-safe loss calculation (avoid binary floating-point drift)
      const loss = Math.round(wrong * 0.5 * 100) / 100;
      const errorRate = attempted > 0 ? Math.round((wrong / attempted) * 100) : 0;
      return { name, wrong, correct, loss, attempted, errorRate };
    })
    .filter(s => s.attempted > 0)
    .sort((a, b) => {
      // Primary Sort: Sabse zyada marks loss
      if (b.loss !== a.loss) return b.loss - a.loss;
      // Secondary Tie-Breaker: Zyada error rate pehle aayegi
      return b.errorRate - a.errorRate;
    });

  if (matrixContainer) {
    if (subjectList.length === 0) {
      matrixContainer.innerHTML = `<div style="text-align:center; padding:12px; font-size:11px; color:var(--text-muted);">Attempt mock sets to map subject-wise penalties.</div>`;
    } else {
      matrixContainer.innerHTML = subjectList.map(item => {
        let riskClass = "risk-safe";
        let riskLabel = "Safe";

        // Balanced Risk Algorithm considering both absolute bleed and error percentage
        if (item.loss >= 4.0 || (item.attempted >= 4 && item.errorRate >= 35)) {
          riskClass = "risk-high";
          riskLabel = "High Risk";
        } else if (item.loss >= 1.5 || (item.attempted >= 4 && item.errorRate >= 15)) {
          riskClass = "risk-moderate";
          riskLabel = "Moderate";
        }

        return `
          <div class="leak-matrix-row ${riskClass}">
            <div class="leak-row-left">
              <span class="leak-subject-title">${item.name}</span>
              <span class="leak-subject-sub">${item.wrong} wrong out of ${item.attempted} attempts (${item.errorRate}% error rate)</span>
            </div>
            <div class="leak-row-right">
              <span class="leak-marks-tag">-${formatScore(item.loss)}</span>
              <span class="leak-risk-badge">${riskLabel}</span>
            </div>
          </div>
        `;
      }).join("");
    }
  }

  const bNote = document.getElementById("bleedFooterNote");
  if (bNote) {
    if (totalQ === 0) {
      bNote.className = "bleed-verdict-card verdict-neutral";
      bNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill pill-neutral">🛡️ ZERO TELEMETRY</span>
        </div>
        <div class="verdict-body">
          Attempt mock sets to evaluate guesswork penalties and score retention.
        </div>
      `;
    } else if (penaltyBleed === 0) {
      bNote.className = "bleed-verdict-card verdict-success";
      bNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill pill-success">🎯 100% EFFICIENCY</span>
          <span class="verdict-metric-pill pill-metric-success">0.0% BLEED</span>
        </div>
        <div class="verdict-body">
          <strong>Sniper Precision:</strong> Zero negative deductions. Every question attempted was correct!
        </div>
      `;
    } else if (grossEarned === 0 || parseFloat(bleedPercentage) > 20) {
      bNote.className = "bleed-verdict-card verdict-danger";
      bNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill pill-danger">⚠️ ${bleedPercentage}% BLEED</span>
          <span class="verdict-metric-pill pill-metric-danger">-${formatScore(penaltyBleed)} MARKS</span>
        </div>
        <div class="verdict-body">
          Negative deductions are severely eroding your score (${nIncorr} wrong). Practice skipping 50/50 doubts immediately.
        </div>
      `;
    } else if (parseFloat(bleedPercentage) > 10) {
      bNote.className = "bleed-verdict-card verdict-warning";
      bNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill pill-warning">⚡ CONTROLLED BLEED</span>
          <span class="verdict-metric-pill pill-metric-warning">${bleedPercentage}% BLEED</span>
        </div>
        <div class="verdict-body">
          Moderately disciplined scoring with -${formatScore(penaltyBleed)} marks lost. Minimizing doubtful attempts will boost your rank.
        </div>
      `;
    } else {
      bNote.className = "bleed-verdict-card verdict-success";
      bNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill pill-success">🏆 ${scoreEfficiency}% HIGH EFFICIENCY</span>
          <span class="verdict-metric-pill pill-metric-success">${bleedPercentage}% BLEED</span>
        </div>
        <div class="verdict-body">
          <strong>Outstanding Exam Discipline:</strong> Minimal guesswork penalty (${bleedPercentage}% bleed). Examination-ready accuracy.
        </div>
      `;
    }
  }

  const dNote = document.getElementById("bleedDomainVerdictNote");
  if (dNote) {
    const worstSub = subjectList.length > 0 ? subjectList[0] : null;

    if (!worstSub || worstSub.loss === 0) {
      dNote.className = "bleed-verdict-card verdict-success";
      dNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill pill-success">🎯 ALL DOMAINS SAFE</span>
        </div>
        <div class="verdict-body">
          Flawless discipline across all domains. Zero negative marking deductions logged.
        </div>
      `;
    } else {
      const isCritical = worstSub.loss >= 4.0;
      dNote.className = `bleed-verdict-card ${isCritical ? 'verdict-danger' : 'verdict-warning'}`;
      dNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill ${isCritical ? 'pill-danger' : 'pill-warning'}">⚠️ PRIMARY TARGET: ${worstSub.name.toUpperCase()}</span>
          <span class="verdict-metric-pill ${isCritical ? 'pill-metric-danger' : 'pill-metric-warning'}">-${formatScore(worstSub.loss)} MARKS</span>
        </div>
        <div class="verdict-body">
          Biggest score leak is occurring in <strong>${worstSub.name}</strong> (${worstSub.wrong} wrong attempts). Skipping doubtful questions here will instantly improve your net cutoff.
        </div>
      `;
    }
  }
}

// 🚀 LEAN ORCHESTRATOR: FETCH STUDENT ANALYTICS
let _isFetchingStats = false;
window.fetchStudentAnalytics = async function(isSilent = false) {
  if (_isFetchingStats) return; 
  _isFetchingStats = true;

  try {
    const todayStr = getLocalDateString();

    // 1. Parallel Database Retrieval (Reuses Deduplicated Attempt Stream)
    const [histDesc, attendanceRes] = await Promise.all([
      syncAttemptHistory(false),
      supabaseClient
        .from("daily_attendance")
        .select("study_date, total_minutes_spent")
        .eq("student_roll", currentCandidate.roll_number)
    ]);

    const atts = [...(histDesc || [])].reverse();
    const attnd = attendanceRes.data || [];

    // 2. Telemetry Aggregation
    const bestMap = {}; 
    let totalSecs = 0, nCorr = 0, nIncorr = 0;
    const speedTrends = [];
    const accTrends = [];
    const dailyQuestionsMap = {};
    const dailyEfficiencyMap = {};
    const dailyDedupMap = {};

    atts.forEach(a => {
      const c = a.total_correct || 0;
      const ic = a.total_incorrect || 0;
      const secs = a.time_spent_seconds || 0;
      totalSecs += secs; 
      nCorr += c; 
      nIncorr += ic;

      const qInAttempt = c + ic;
      if (qInAttempt > 0) {
        speedTrends.push(Math.round(secs / qInAttempt));
        accTrends.push(Math.max(0, Math.round((c / qInAttempt) * 100)));
      }

      const dStr = getAttemptLocalDate(a.attempt_date);
      const tidNum = Number(a.test_id);
      const isAttSunday = dStr ? (new Date(`${dStr}T00:00:00`).getDay() === 0) : false;

      if (dStr && qInAttempt > 0 && (tidNum > 0 || tidNum === -6 || (tidNum === -1 && isAttSunday))) {
        if (tidNum === -6) {
          dailyQuestionsMap[dStr] = (dailyQuestionsMap[dStr] || 0) + qInAttempt;
          if (!dailyEfficiencyMap[dStr]) dailyEfficiencyMap[dStr] = { qs: 0, correct: 0, secs: 0 };
          dailyEfficiencyMap[dStr].qs += qInAttempt;
          dailyEfficiencyMap[dStr].correct += c;
          dailyEfficiencyMap[dStr].secs += secs;
        } else {
          if (!dailyDedupMap[dStr]) dailyDedupMap[dStr] = new Map();
          const prev = dailyDedupMap[dStr].get(tidNum);
          if (!prev || qInAttempt > prev.qs || (qInAttempt === prev.qs && c > prev.correct)) {
            dailyDedupMap[dStr].set(tidNum, { qs: qInAttempt, correct: c, secs });
          }
        }
      }

      const tid = String(a.test_id); 
      if (!bestMap[tid] || parseFloat(a.score) > parseFloat(bestMap[tid].score)) {
        bestMap[tid] = a;
      }
    });

    Object.entries(dailyDedupMap).forEach(([dStr, perSetMap]) => {
      if (!dailyEfficiencyMap[dStr]) dailyEfficiencyMap[dStr] = { qs: 0, correct: 0, secs: 0 };
      perSetMap.forEach(entry => {
        dailyQuestionsMap[dStr] = (dailyQuestionsMap[dStr] || 0) + entry.qs;
        dailyEfficiencyMap[dStr].qs += entry.qs;
        dailyEfficiencyMap[dStr].correct += entry.correct;
        dailyEfficiencyMap[dStr].secs += entry.secs;
      });
    });

    dailyQuestionsMap[todayStr] = Math.max(dailyQuestionsMap[todayStr] || 0, dailyPerf?.total_questions_attempted || 0);

    // 3. Subject Competency Stats Compilation (Robust Fallback & Portfolio Sync)
    const subStats = {};
    const masteredTests = new Set();
    const attemptedTests = new Set();
    let portfolioCorrect = 0;
    let portfolioIncorrect = 0;

    Object.values(bestMap).forEach(a => {
      if (Number(a.test_id) <= 0) return;

      const cat = catalogMap.get(String(a.test_id));
      const subj = (cat?.subject || a.subject || "General Studies").trim();
      const tQs = cat ? (cat.total_questions || 10) : ((a.total_correct || 0) + (a.total_incorrect || 0) || 10);
      const maxM = tQs * 2;
      const pct = maxM > 0 ? Math.max(0, (parseFloat(a.score || 0) / maxM) * 100) : 0;

      attemptedTests.add(String(a.test_id));
      if (pct >= 100) masteredTests.add(String(a.test_id));

      if (!subStats[subj]) {
        subStats[subj] = { earned: 0, max: 0, correct: 0, incorrect: 0, sets: 0 };
      }
      const cCount = a.total_correct || 0;
      const iCount = a.total_incorrect || 0;

      subStats[subj].earned += parseFloat(a.score || 0); 
      subStats[subj].max += maxM; 
      subStats[subj].correct += cCount; 
      subStats[subj].incorrect += iCount; 
      subStats[subj].sets += 1;

      portfolioCorrect += cCount;
      portfolioIncorrect += iCount;
    });

    const totalQ = nCorr + nIncorr;
    const accVal = totalQ > 0 ? ((nCorr / totalQ) * 100).toFixed(1) : "0.0";
    const avgSpd = totalQ > 0 ? Math.round(totalSecs / totalQ) : 0;
    if (currentCandidate?.roll_number) appStorage.set("cache_accuracy_" + currentCandidate.roll_number, accVal);

    // 5. Attendance & Past 7 Days Mapping
    const attMap = {};
    const past7 = [];
    for (let i = 0; i < 7; i++) { 
      let dt = new Date(); 
      dt.setDate(dt.getDate() - i); 
      past7.push(getLocalDateString(dt)); 
    }
    attnd.forEach(r => { 
      attMap[r.study_date] = r.total_minutes_spent || 0; 
    });

    const streak = dailyPerf?.streak_count || 0;

    cachedWeeklyContext = {
      attMap,
      past7,
      todayStr,
      dailyQuestionsMap,
      atts
    };


    // 🎯 6. DISPATCH TO DEDICATED SUB-ENGINES
    if (isSilent && document.getElementById("viewAnalytics")?.style.display !== "flex") {
      updateHeaderBadges(streak, accVal);
      return;
    }
    renderAnalyticsTopStats({ accVal, nCorr, nIncorr, streak, avgSpd, accTrends, speedTrends, attMap });
    renderWeeklyConsistencyTrack(cachedWeeklyContext);
    renderDomainCompetencyMatrix({ subStats, attemptedTests, masteredTests });
    renderAuditAndRetentionEngines({ nCorr: portfolioCorrect, nIncorr: portfolioIncorrect, totalQ: (portfolioCorrect + portfolioIncorrect) }, subStats);
    // 7. Heatmap
    renderHeatmap(attMap, dailyEfficiencyMap);

  } catch (err) { 
    console.error("Analytics Error:", err); 
  } finally { 
    _isFetchingStats = false; 
  }
};


// 🗓️ 30-DAY VOLUME × EFFICIENCY HEATMAP ENGINE (MULTIPLICATIVE OUTPUT)
function computeDailyEfficiency(dayStat) {
  if (!dayStat || dayStat.qs <= 0) return { effQs: 0, effPct: 0, accPct: 0, paceSec: 0 };
  const accPct = Math.round((dayStat.correct / dayStat.qs) * 100);
  const paceSec = dayStat.secs > 0 ? Math.round(dayStat.secs / dayStat.qs) : 0;

  const accRatio = accPct / 100;
  let paceRatio = 0.75;
  if (paceSec > 0) {
    if (paceSec <= 15) paceRatio = 1.0;
    else if (paceSec >= 60) paceRatio = 0.35;
    else paceRatio = 1.0 - ((paceSec - 15) / 45) * 0.65;
  }

  const rawQuality = (accRatio * 0.75) + (paceRatio * 0.25);
  const effPct = Math.round(rawQuality * 100);
  const qualityMult = 0.35 + (rawQuality * 0.75);
  const effQs = Math.round(dayStat.qs * qualityMult);

  return { effQs, effPct, accPct, paceSec };
}

function renderHeatmap(attMap, dailyEfficiencyMap = {}) {
  const container = document.getElementById("heatmapContainer"); 
  if (!container) return; 
  container.innerHTML = "";
  let tooltip = document.getElementById("heatmapTooltip");
  if (!tooltip) { 
    tooltip = document.createElement("div"); 
    tooltip.id = "heatmapTooltip"; 
    tooltip.className = "custom-heatmap-tooltip"; 
    document.body.appendChild(tooltip); 
  }
  if (!tooltip.dataset.dismissBound) {
    tooltip.dataset.dismissBound = "1";
    const hideTooltip = () => tooltip.classList.remove("show");
    document.addEventListener("touchstart", (e) => {
      if (!e.target.closest(".heatmap-cell")) hideTooltip();
    }, { passive: true });
    document.querySelector(".analytics-viewport")?.addEventListener("scroll", hideTooltip, { passive: true });
    container.closest(".heatmap-scroll-wrapper")?.addEventListener("scroll", hideTooltip, { passive: true });
  }

  let totalMinsMonth = 0;
  let activeDaysMonth = 0;
  let totalQsMonth = 0;
  let effSumMonth = 0;
  let effDaysMonth = 0;
  const today = new Date();

  for (let i = 29; i >= 0; i--) { 
    let d = new Date(today); 
    d.setDate(d.getDate() - i);
    const dateStr = getLocalDateString(d);
    const displayDate = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const mins = attMap[dateStr] || 0;
    const dayStat = dailyEfficiencyMap[dateStr] || { qs: 0, correct: 0, secs: 0 };
    const { effQs, effPct, accPct, paceSec } = computeDailyEfficiency(dayStat);

    if (mins > 0 || dayStat.qs > 0) {
      totalMinsMonth += mins;
      activeDaysMonth++;
    }
    if (dayStat.qs > 0) {
      totalQsMonth += dayStat.qs;
      effSumMonth += effPct;
      effDaysMonth++;
    }

    const cell = document.createElement("div"); 
    cell.className = "heatmap-cell";
    if (dayStat.qs > 0) {
      if (effQs >= 370) cell.classList.add("hm-lvl-5");
      else if (effQs >= 265) cell.classList.add("hm-lvl-4");
      else if (effQs >= 165) cell.classList.add("hm-lvl-3");
      else if (effQs >= 75) cell.classList.add("hm-lvl-2");
      else cell.classList.add("hm-lvl-1");
    } else if (mins > 0) {
      cell.classList.add("hm-lvl-1");
    } else {
      cell.classList.add("absent");
    }
    
    const showCellTooltip = () => {
      const h = Math.floor(mins / 60), rm = mins % 60;
      const timeLabel = mins === 0 ? "0m" : (h > 0 ? `${h}h ${rm}m` : `${rm}m`);

      if (dayStat.qs > 0) {
        const effColor = effQs >= 370 ? "var(--success)" : (effQs >= 165 ? "var(--tcs-blue-accent)" : "var(--warning-dark)");
        tooltip.innerHTML = `
          <div class="hm-tip-date">${displayDate}</div>
          <div class="hm-tip-main" style="color:${effColor};">⚡ ${dayStat.qs} Qs • ${effPct}% Eff</div>
          <div class="hm-tip-sub">${accPct}% Acc • ${paceSec > 0 ? `${paceSec}s/Q` : "--"} • ${timeLabel}</div>
        `;
      } else if (mins > 0) {
        tooltip.innerHTML = `
          <div class="hm-tip-date">${displayDate}</div>
          <div class="hm-tip-main" style="color:var(--tcs-blue-accent);">📖 Study • ${timeLabel}</div>
        `;
      } else {
        tooltip.innerHTML = `
          <div class="hm-tip-date">${displayDate}</div>
          <div class="hm-tip-main" style="color:var(--text-muted); font-weight:700;">No activity</div>
        `;
      }
      tooltip.classList.add("show"); 
      
      const r = cell.getBoundingClientRect(); 
      const tipWidth = tooltip.offsetWidth || 140;
      const tipHeight = tooltip.offsetHeight || 42;
      const halfTip = tipWidth / 2;
      
      let idealLeft = r.left + (r.width / 2);
      if (idealLeft - halfTip < 14) idealLeft = halfTip + 14;
      else if (idealLeft + halfTip > window.innerWidth - 14) idealLeft = window.innerWidth - halfTip - 14;
      
      let idealTop = r.top - tipHeight - 8;
      if (idealTop < 8) idealTop = r.bottom + 8;
      
      tooltip.style.left = `${idealLeft}px`; 
      tooltip.style.top = `${idealTop}px`; 
      tooltip.style.transform = `translate(-50%, 0)`;
    };

    cell.onmouseenter = showCellTooltip;
    cell.onclick = showCellTooltip;
    cell.onmouseleave = () => tooltip.classList.remove("show");
    container.appendChild(cell);
  }

  const statsStrip = document.getElementById("heatmapStatsStrip");
  if (statsStrip) {
    const h = Math.floor(totalMinsMonth / 60);
    const m = totalMinsMonth % 60;
    const avgEff = effDaysMonth > 0 ? Math.round(effSumMonth / effDaysMonth) : 0;
    statsStrip.innerText = effDaysMonth > 0
      ? `${activeDaysMonth}/30 Days • ${totalQsMonth} Qs • Avg ${avgEff}% Eff`
      : `${h}h ${m}m Active • ${activeDaysMonth}/30 Days Logged`;
  }

  // 🚀 ONLY ADDITION: Page load par scroll bar right edge (Today) par dock rahega
  const scrollWrapper = container.closest('.heatmap-scroll-wrapper') || container.parentElement || container;
  if (scrollWrapper) {
    requestAnimationFrame(() => {
      scrollWrapper.scrollLeft = scrollWrapper.scrollWidth;
    });
  }
}
// 📱 MOBILE ANALYTICS SEGMENTED CONTROLLER (PRESERVED)
window.switchAnalyticsTab = function(tabKey) {
  const grid = document.querySelector(".advanced-analytics-grid");
  const btnDomains = document.getElementById("btnAnalyticsTabDomains");
  const btnAudit = document.getElementById("btnAnalyticsTabAudit");

  if (!grid) return;

  if (tabKey === 'audit') {
    grid.classList.remove("show-domains");
    grid.classList.add("show-audit");
    btnDomains?.classList.remove("active");
    btnAudit?.classList.add("active");
  } else {
    grid.classList.remove("show-audit");
    grid.classList.add("show-domains");
    btnAudit?.classList.remove("active");
    btnDomains?.classList.add("active");
  }
};
// ==========================================================================
// 11. MULTI-MODE PRACTICE (READ/FLASHCARD/QUIZ - REFINED TOP BARS)
// ==========================================================================

// 🚀 SMOOTH SCROLL WITH INSTANT TOUCH FOCUS RELEASE
window.scrollToTopOfPractice = function() {
  const btn = document.getElementById("btnScrollTopPractice");
  if (btn) btn.blur(); // 📱 मोबाइल ब्राउज़र से स्टिकी फ़ोकस तुरंत हटाएगा

  const container = document.getElementById("practiceContainer");
  if (container) {
    container.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
};

// 🧭 200px स्क्रॉल के बाद बटन खुद-ब-खुद स्मूथली पॉप-अप होगा
function initPracticeScrollTracker() {
  const container = document.getElementById("practiceContainer");
  const btn = document.getElementById("btnScrollTopPractice");
  if (!container || !btn) return;

  container.addEventListener("scroll", () => {
    if (activePracticeMode === "flashcards") {
      btn.classList.remove("visible");
      return;
    }
    if (container.scrollTop > 200) {
      btn.classList.add("visible");
    } else {
      btn.classList.remove("visible");
    }
  }, { passive: true });
}

// Ensure initialization when app boots
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPracticeScrollTracker);
} else {
  initPracticeScrollTracker();
}

let _practiceLaunchSeq = 0;

window.launchPracticeMode = async function(testId, mode, focusQuestionId = null, initialScope = "all") {
  const launchSeq = ++_practiceLaunchSeq;
  pendingVerifyQuestionId = focusQuestionId ? String(focusQuestionId) : null;
  recordSetHistory(testId, mode);
  // 🚀 Record active context for one-way exam switcher routing
  currentPracticeContext = { type: 'test', id: testId };

  switchView("viewPractice", true);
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
      fetchLatestWeakSnapshot(testId)
    ]);
    if (launchSeq !== _practiceLaunchSeq || document.getElementById("viewPractice")?.style.display !== "flex") return;
    practiceQuestions = payload.questions;
    activeReadWeakSnapshot = weakSnap;
    const setTitle = payload.testInfo.title || "Practice Set";
    if (tEl) {
      tEl.innerText = setTitle;
      tEl.title = setTitle;
    }
    const baseMeta = `${payload.subject} • ${practiceQuestions.length} Questions`;
    if (subEl) {
      subEl.innerText = baseMeta;
    }

    const normMode = (mode === "flashcard" || mode === "flashcards") ? "flashcards" : mode;
    if (initialScope === "starred" || initialScope === "last_weak") {
      if (normMode === "read") {
        window.setPracticeMode("read", { readFilter: initialScope });
      } else {
        practiceFullQuestions = practiceQuestions.map((q, i) => ({
          ...q,
          origQNum: q.origQNum || q.qNum || (i + 1)
        }));
        practiceBaseMetaSub = baseMeta;
        startReadSubsetDrill(initialScope, normMode, { fromBriefing: true });
      }
    } else {
      window.setPracticeMode(normMode);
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
};

function getPracticeSubsetFilterMeta(filterKey) {
  if (SOLUTIONS_FILTER_META[filterKey]) return SOLUTIONS_FILTER_META[filterKey];
  if (filterKey === "last_weak") return { label: "Last Weak", icon: DRILL_FILTER_SVGS.target, tone: "is-weak" };
  if (filterKey === "remaining") return { label: "Remaining", icon: DRILL_FILTER_SVGS.target, tone: "is-weak" };
  return { label: "Starred", icon: DRILL_FILTER_SVGS.starred, tone: "is-starred" };
}

const WEAK_PRIORITY_RANK = { wrong: 0, skipped: 1, marked_right: 2 };

function buildOrigQAnchorHtml(q) {
  if (!activePracticeSubset || !q?.origQNum || Number(q.origQNum) === Number(q.qNum)) return "";
  return `<span class="orig-q-anchor" title="Original Question #${q.origQNum} in this set">#${q.origQNum}</span>`;
}

function buildPrevWeakTagHtml(qId) {
  if (activePracticeSubset?.filter !== "last_weak") return "";
  const st = getReadLastWeakStatus(qId);
  if (!st) return "";
  const cfg = st === "wrong"
    ? { label: "Prev: Wrong", cls: "is-wrong" }
    : (st === "skipped"
      ? { label: "Prev: Skipped", cls: "is-skipped" }
      : { label: "Prev: Marked", cls: "is-marked" });
  return `<span class="prev-weak-tag ${cfg.cls}" title="Your status on this question in the last exam attempt">${cfg.label}</span>`;
}

function buildPracticeSubsetBannerHtml(extraClass = "") {
  if (!activePracticeSubset) return "";
  const meta = getPracticeSubsetFilterMeta(activePracticeSubset.filter);
  const subsetCount = practiceQuestions.length;
  const totalCount = activePracticeSubset.totalCount || practiceFullQuestions.length || subsetCount;
  const returnLabel = activePracticeSubset.returnView === "viewSolutions" ? "Solutions" : "Read";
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
        <button type="button" class="btn-subset-exit is-full" onclick="exitPracticeSubsetDrill(activePracticeMode)" title="Switch to all ${totalCount} questions">All ${totalCount}</button>
      </div>
    </div>
  `;
}

window.startReadSubsetDrill = function(filterType, targetMode, opts = {}) {
  const source = practiceFullQuestions.length ? practiceFullQuestions : (practiceQuestions || []);
  let subset = source.filter(q =>
    filterType === "starred" ? isQuestionStarred(q.id) : Boolean(getReadLastWeakStatus(q.id))
  );

  if (!subset.length) {
    showSelectionToast(filterType === "starred" ? "No starred questions to drill" : "No weak questions to drill");
    if (opts.fromBriefing) window.setPracticeMode(targetMode);
    return;
  }

  if (!isShuffleEnabled && filterType === "last_weak") {
    subset.sort((a, b) => {
      const rA = WEAK_PRIORITY_RANK[getReadLastWeakStatus(a.id)] ?? 3;
      const rB = WEAK_PRIORITY_RANK[getReadLastWeakStatus(b.id)] ?? 3;
      return rA !== rB ? rA - rB : ((a.origQNum || a.qNum || 0) - (b.origQNum || b.qNum || 0));
    });
  }
  subset = reindexPracticeQuestions(subset, isShuffleEnabled);

  const meta = getPracticeSubsetFilterMeta(filterType);
  practiceQuestions = subset;
  activePracticeSubset = {
    filter: filterType,
    label: meta.label,
    totalCount: source.length,
    directLaunch: Boolean(opts.fromBriefing)
  };

  const subEl = document.getElementById("practiceMetaSub");
  if (subEl) {
    const prefix = (practiceBaseMetaSub || subEl.innerText || "Practice").split("•")[0].trim();
    subEl.innerText = `${prefix} • ${meta.label} (${subset.length} of ${source.length})`;
  }

  if (!opts.fromBriefing && history.state?.page !== "practice-subset") {
    history.pushState({ page: "practice-subset", view: "viewPractice", filter: filterType }, "", "#practice_subset");
  }
  window.setPracticeMode(targetMode, { preserveSubset: true });
};


window.startQuizRemainingDrill = function(targetMode = "quiz") {
  if (!practiceQuestions?.length) return;
  const remainingEntries = [];
  practiceQuestions.forEach((q, idx) => {
    const ans = localQuizState.answers[idx];
    if (!ans || !ans.isCorrect) {
      remainingEntries.push({ q, isWrong: Boolean(ans) });
    }
  });

  if (!remainingEntries.length) {
    return showSelectionToast("All questions already answered correctly!");
  }

  let nextList = isShuffleEnabled
    ? shuffleArray(remainingEntries).map(e => e.q)
    : remainingEntries
        .sort((a, b) => (a.isWrong === b.isWrong ? 0 : (a.isWrong ? -1 : 1)))
        .map(e => e.q);

  nextList = reindexPracticeQuestions(nextList, false);

  const totalCount = activePracticeSubset?.totalCount || practiceFullQuestions.length || practiceQuestions.length;
  const returnReadFilter = activePracticeSubset?.returnReadFilter || (
    (activePracticeSubset?.filter === "starred" || activePracticeSubset?.filter === "last_weak")
      ? activePracticeSubset.filter
      : "all"
  );

  practiceQuestions = nextList;
  activePracticeSubset = {
    filter: "remaining",
    label: "Remaining",
    totalCount,
    returnReadFilter,
    returnView: activePracticeSubset?.returnView || null,
    returnSolutionsFilter: activePracticeSubset?.returnSolutionsFilter || null
  };


  const subEl = document.getElementById("practiceMetaSub");
  if (subEl) {
    const prefix = (practiceBaseMetaSub || subEl.innerText || "Practice").split("•")[0].trim();
    subEl.innerText = `${prefix} • Remaining (${nextList.length} of ${totalCount})`;
  }

  if (history.state?.page !== "practice-subset") {
    history.pushState({ page: "practice-subset", view: "viewPractice", filter: "remaining" }, "", "#practice_subset");
  }
  window.setPracticeMode(targetMode, { preserveSubset: true });
};

window.exitPracticeSubsetDrill = function(targetMode = "read", fromPopState = false) {
  if (!fromPopState && history.state?.page === "practice-subset") {
    pendingSubsetExitMode = targetMode;
    history.back();
    return;
  }
  pendingSubsetExitMode = null;
  const prevSubset = activePracticeSubset;
  const returnFilter = targetMode === "read_full"
    ? "all"
    : (prevSubset?.returnReadFilter || (
        (prevSubset?.filter === "starred" || prevSubset?.filter === "last_weak")
          ? prevSubset.filter
          : "all"
      ));
  const restored = (practiceFullQuestions.length ? practiceFullQuestions : (practiceQuestions || [])).map((q, idx) => ({
    ...q,
    qNum: q.origQNum || (idx + 1)
  }));

  practiceQuestions = restored;
  activePracticeSubset = null;

  const subEl = document.getElementById("practiceMetaSub");
  if (subEl && practiceBaseMetaSub) {
    subEl.innerText = practiceBaseMetaSub;
  }

  if (prevSubset?.returnView === "viewSolutions" && targetMode === "read") {
    currentSolutionsFilter = prevSubset.returnSolutionsFilter || "all";
    switchView("viewSolutions", false);
    history.replaceState({ view: "viewSolutions" }, "", "#viewSolutions");
    renderSolutionsUI();
    return;
  }

  if (targetMode === "read" || targetMode === "read_full") {
    if (prevSubset?.returnView === "viewSolutions") {
      history.pushState({ page: "sub-view", view: "viewPractice" }, "", "#viewPractice");
    }
    window.setPracticeMode("read", { preserveSubset: true, readFilter: returnFilter });
  } else {
    if (prevSubset?.returnView === "viewSolutions") {
      history.pushState({ page: "sub-view", view: "viewPractice" }, "", "#viewPractice");
    }
    if (isShuffleEnabled) {
      practiceQuestions = shuffleArray(practiceQuestions).map((q, idx) => ({ ...q, qNum: idx + 1 }));
    }
    window.setPracticeMode(targetMode, { preserveSubset: true });
  }
};

function renderReadUI() {
  const container = document.getElementById("practiceContainer");
  if (!container) return;
  container.innerHTML = "";

  const totalQ = practiceQuestions.length;
  let stCount = 0, weakCount = 0;
  practiceQuestions.forEach(q => {
    if (isQuestionStarred(q.id)) stCount++;
    if (getReadLastWeakStatus(q.id)) weakCount++;
  });

  if (localReadState.filter === "last_weak" && weakCount === 0) {
    localReadState.filter = "all";
  }

  // 🚀 FIXED SUB-HEADER DOCK (Sirf tabhi dikhega jab .show-dock class lagegi)
  let filterToolbar = document.getElementById("readFixedFilterBar");
  if (!filterToolbar) {
    filterToolbar = document.createElement("div");
    filterToolbar.id = "readFixedFilterBar";
    filterToolbar.className = "read-filter-strip";
    container.parentNode.insertBefore(filterToolbar, container);
  }
  filterToolbar.classList.add("show-dock");

  filterToolbar.innerHTML = `
    <button type="button" class="read-filter-btn btn-all ${localReadState.filter === 'all' ? 'active' : ''}" onclick="filterReadMode('all')">
      <span>All</span>
      <span class="filter-badge" id="readTotalBadge">${totalQ}</span>
    </button>
    <button type="button" class="read-filter-btn btn-starred ${localReadState.filter === 'starred' ? 'active' : ''}" onclick="filterReadMode('starred')">
      <span>Starred</span>
      <span class="filter-badge" id="readStarredBadge">${stCount}</span>
    </button>
    ${weakCount > 0 ? `
      <button type="button" class="read-filter-btn btn-last-weak ${localReadState.filter === 'last_weak' ? 'active' : ''}" onclick="filterReadMode('last_weak')" title="Wrong, Skipped & Marked questions from your last exam attempt">
        <span>Last Weak</span>
        <span class="filter-badge" id="readWeakBadge">${weakCount}</span>
      </button>
    ` : ""}
  `;

  let renderedCount = 0;
  const frag = document.createDocumentFragment();
  practiceQuestions.forEach((q, idx) => {
    if (localReadState.filter === 'starred' && !isQuestionStarred(q.id)) return;
    if (localReadState.filter === 'last_weak' && !getReadLastWeakStatus(q.id)) return;
    renderedCount++;
    frag.appendChild(buildQuestionCardDOM(q, idx, 'read', localReadState));
  });

  container.appendChild(frag);
  syncPracticeModeSwitcherBadge();


  if (renderedCount === 0 && localReadState.filter === 'starred') {
    const emptyNotice = document.createElement("div");
    emptyNotice.style.cssText = "text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13.5px; font-weight:700;";
    emptyNotice.innerHTML = `
      <div style="font-size:32px; margin-bottom:10px;">⭐</div>
      <strong style="color:var(--warning-dark); font-size:15px; display:block;">No Starred Questions!</strong>
      <p style="margin-top:4px; font-weight:500; font-size:12.5px;">Click ☆ on any question above to star it for quick revision.</p>
    `;
    container.appendChild(emptyNotice);
  }

  if (pendingVerifyQuestionId) {
    const targetQid = pendingVerifyQuestionId;
    pendingVerifyQuestionId = null;
    requestAnimationFrame(() => {
      const targetCard = container.querySelector(`.btn-flag-q[data-flag-qid="${targetQid}"]`)?.closest(".solution-card");
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
        targetCard.classList.add("verify-target-highlight");
        setTimeout(() => targetCard.classList.remove("verify-target-highlight"), 2200);
      }
    });
  }
}


window.filterReadMode = function(t) {
  const tabs = getActiveReadFilterTabs();
  const delta = tabs.indexOf(t) - tabs.indexOf(localReadState.filter);
  localReadState.filter = t;
  renderReadUI();
  animateFilterCardsSlide(document.getElementById("practiceContainer"), delta);
  centerFilterChipHorizontally(document.querySelector("#readFixedFilterBar .read-filter-btn.active"));
};


function renderQuizUI() {
  const container = document.getElementById("practiceContainer");
  if (!container) return;
  const isMB = currentPracticeContext?.type === "mistake_bank";
  let existingBanner = localQuizState.isFinished ? container.querySelector(".quiz-score-banner") : null;

  if (!existingBanner) {
    container.innerHTML = "";
    if (activePracticeSubset) {
      container.insertAdjacentHTML("beforeend", buildPracticeSubsetBannerHtml());
    }
  }

  if (localQuizState.isFinished) {
    const totalQ = practiceQuestions.length;
    const maxMarks = totalQ * 2;
    const attCount = Object.keys(localQuizState.answers).length;
    const unattCount = totalQ - attCount;
    let corrCount = 0, wrCount = 0;
    Object.values(localQuizState.answers).forEach(a => { if (a.isCorrect) corrCount++; else wrCount++; });
    const score = (corrCount * 2.00) - (wrCount * 0.50);
    const acc = attCount > 0 ? Math.round((corrCount / attCount) * 100) : 0;
    const attRate = totalQ > 0 ? Math.round((attCount / totalQ) * 100) : 0;
    const stCount = practiceQuestions.filter(q => isQuestionStarred(q.id)).length;

    let priorityCount = 0;
    practiceQuestions.forEach((q, idx) => {
      const isAns = localQuizState.answers[idx] !== undefined;
      const isWr = isAns && !localQuizState.answers[idx].isCorrect;
      const isSt = isQuestionStarred(q.id);
      const isUnatt = !isAns;
      if (isWr || isSt || isUnatt) priorityCount++;
    });

    const masteredStarCnt = practiceQuestions.filter((q, i) => localQuizState.answers[i]?.isCorrect && isQuestionStarred(q.id)).length;
    const filterStripHtml = `
      <button type="button" data-filter="all" class="quiz-chip-btn ${localQuizState.filter === 'all' ? 'active' : ''}" onclick="filterQuizReview('all')">All (${totalQ})</button>
      <button type="button" data-filter="priority" class="quiz-chip-btn chip-priority ${localQuizState.filter === 'priority' ? 'active' : ''}" onclick="filterQuizReview('priority')" title="Mistakes, Starred & Unattempted questions">Priority (${priorityCount})</button>
      <button type="button" data-filter="wrong" class="quiz-chip-btn chip-wrong ${localQuizState.filter === 'wrong' ? 'active' : ''}" onclick="filterQuizReview('wrong')">Mistakes (${wrCount})</button>
      <button type="button" data-filter="skipped" class="quiz-chip-btn chip-skipped ${localQuizState.filter === 'skipped' ? 'active' : ''}" onclick="filterQuizReview('skipped')">Skipped (${unattCount})</button>
      <button type="button" data-filter="starred" class="quiz-chip-btn chip-starred ${localQuizState.filter === 'starred' ? 'active' : ''}" onclick="filterQuizReview('starred')">Starred (${stCount})</button>
      ${masteredStarCnt > 0
        ? `<button type="button" class="quiz-chip-btn chip-unstar-mastered" onclick="triggerQuizUnstarMastered()" title="Remove starred status from questions answered correctly in this session">✨ Unstar Mastered (${masteredStarCnt})</button>`
        : ""}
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
          ${isMB ? `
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
          ` : `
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
          `}
        </div>
        ${(wrCount + unattCount > 0 && wrCount + unattCount < totalQ) ? `
          <div class="quiz-remaining-bar">
            <span class="quiz-remaining-text">🎯 <strong>${wrCount + unattCount}</strong> left (${[wrCount ? `${wrCount}W` : "", unattCount ? `${unattCount}S` : ""].filter(Boolean).join(" · ")})</span>
            <div class="quiz-remaining-actions">
              <button type="button" class="btn-read-drill drill-quiz" onclick="startQuizRemainingDrill('quiz')" title="Drill only the ${wrCount + unattCount} remaining questions in Quiz">${getModeSvg("quiz", 12)}<span>Drill Quiz</span></button>
              <button type="button" class="btn-read-drill drill-fc" onclick="startQuizRemainingDrill('flashcards')" title="Drill only the ${wrCount + unattCount} remaining questions as Flashcards">${getModeSvg("flashcards", 12)}<span>Cards</span></button>
            </div>
          </div>
        ` : ""}
        <div class="quiz-filter-strip">${filterStripHtml}</div>
      `;
      container.appendChild(banner);
    }
  }

  const quizFrag = document.createDocumentFragment();
  practiceQuestions.forEach((q, idx) => {
    const isAns = localQuizState.answers[idx] !== undefined;
    const isWr = isAns && !localQuizState.answers[idx].isCorrect;
    const isSt = isQuestionStarred(q.id);
    const isUnatt = !isAns;

    if (localQuizState.isFinished) {
      if (localQuizState.filter === 'wrong' && !isWr) return;
      if (localQuizState.filter === 'skipped' && isAns) return;
      if (localQuizState.filter === 'starred' && !isSt) return;
      if (localQuizState.filter === 'priority' && !(isWr || isSt || isUnatt)) return;
    }

    // 🚀 USE UNIVERSAL CARD BUILDER
    quizFrag.appendChild(buildQuestionCardDOM(q, idx, 'quiz', localQuizState));
  });

  if (localQuizState.isFinished) {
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

  if (!localQuizState.isFinished) {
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
window.toggleQuestionStar = async function(mode, idx, showBurst = false) {
  let q = null;
  if (mode === "flashcards") q = flashcardDeck[idx];
  else if (mode === "review") q = testQuestions[idx];
  else q = practiceQuestions[idx];

  if (!q || !q.id) return;
  const qIdStr = String(q.id);
  const wasStarred = userStarredQuestionIdSet.has(qIdStr);
  const nowStarred = !wasStarred;

  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try { navigator.vibrate(12); } catch (e) {}
  }

  // 1. Instant 0ms Local State & Storage Update
  if (nowStarred) {
    userStarredQuestionIdSet.add(qIdStr);
    const meta = resolveQuestionOriginMeta(q, idx);
    const record = {
      student_roll: currentCandidate?.roll_number || "",
      question_id: qIdStr,
      subject: meta.subject,
      topic: meta.topic,
      test_id: meta.test_id,
      test_title: meta.test_title,
      created_at: new Date().toISOString()
    };
    userStarredQuestions = [
      ...(userStarredQuestions || []).filter(s => String(s.question_id) !== qIdStr),
      record
    ];
  } else {
    userStarredQuestionIdSet.delete(qIdStr);
    userStarredQuestions = (userStarredQuestions || []).filter(s => String(s.question_id) !== qIdStr);
  }

  if (currentCandidate?.roll_number) {
    appStorage.setJSON("cache_starred_questions_" + currentCandidate.roll_number, userStarredQuestions);
  }

  // 2. Sync All Star Buttons & Burst Animation
  document.querySelectorAll(`.btn-star-q[data-star-qid="${qIdStr}"]`).forEach(btn => {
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
  const currentSetStarCount = (practiceQuestions || []).filter(item => isQuestionStarred(item.id)).length;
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
  }
 else if (mode === "quiz" && localQuizState.isFinished) {
    let priorityCount = 0;
    let masteredStarCnt = 0;
    practiceQuestions.forEach((item, i) => {
      const isAns = localQuizState.answers[i] !== undefined;
      const isWr = isAns && !localQuizState.answers[i].isCorrect;
      const isSt = isQuestionStarred(item.id);
      if (isWr || isSt || !isAns) priorityCount++;
      if (localQuizState.answers[i]?.isCorrect && isSt) masteredStarCnt++;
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

    if (localQuizState.filter === "starred" && card) {
      card.style.display = nowStarred ? "block" : "none";
    }
  }

  // Keep Library Starred Vault / Topic Starred cards fresh only when visible
  refreshLibraryExplorerIfVisible();

  // 4. Background Supabase Persistence
  if (!currentCandidate?.roll_number) {
    showSelectionToast("⚠️ Candidate session not ready");
    return;
  }
  const roll = currentCandidate.roll_number;
  try {
    if (nowStarred) {
      const latest = userStarredQuestions.find(s => String(s.question_id) === qIdStr);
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
    showSelectionToast("⚠️ Sync failed: " + (err.message || "Check Supabase RLS"));
  }
};

window.unstarMasteredQuestionsBatch = async function(questionIds, onAfterUpdate = null) {
  const targetIds = Array.from(new Set((questionIds || []).map(id => String(id)).filter(id => userStarredQuestionIdSet.has(id))));
  if (!targetIds.length || !currentCandidate?.roll_number) return;

  const roll = currentCandidate.roll_number;
  const targetSet = new Set(targetIds);
  const backupRecords = (userStarredQuestions || []).filter(s => targetSet.has(String(s.question_id))).map(s => ({ ...s }));

  targetIds.forEach(id => userStarredQuestionIdSet.delete(id));
  userStarredQuestions = (userStarredQuestions || []).filter(s => !targetSet.has(String(s.question_id)));
  appStorage.setJSON("cache_starred_questions_" + roll, userStarredQuestions);

  targetIds.forEach(qIdStr => {
    document.querySelectorAll(`.btn-star-q[data-star-qid="${qIdStr}"]`).forEach(btn => {
      btn.classList.remove("starred");
      btn.title = "Star for Revision";
    });
  });

  refreshLibraryExplorerIfVisible();
  if (document.getElementById("viewDashboard")?.style.display === "flex") renderHomePlaylists();
  if (typeof onAfterUpdate === "function") onAfterUpdate(false);

  const undoFn = async () => {
    backupRecords.forEach(rec => userStarredQuestionIdSet.add(String(rec.question_id)));
    userStarredQuestions = [
      ...(userStarredQuestions || []).filter(s => !targetSet.has(String(s.question_id))),
      ...backupRecords
    ];
    appStorage.setJSON("cache_starred_questions_" + roll, userStarredQuestions);
    targetIds.forEach(qIdStr => {
      document.querySelectorAll(`.btn-star-q[data-star-qid="${qIdStr}"]`).forEach(btn => {
        btn.classList.add("starred");
        btn.title = "Unstar Question";
      });
    });
    refreshLibraryExplorerIfVisible();
    if (document.getElementById("viewDashboard")?.style.display === "flex") renderHomePlaylists();
    if (typeof onAfterUpdate === "function") onAfterUpdate(true);
    await supabaseClient.from("starred_questions").upsert(backupRecords.map(r => ({ ...r, student_roll: roll })), { onConflict: "student_roll,question_id" });
    showSelectionToast(`Restored ${backupRecords.length} starred question${backupRecords.length === 1 ? "" : "s"}`);
  };

  showSelectionToast(`⭐ Unstarred ${targetIds.length} mastered question${targetIds.length === 1 ? "" : "s"}`, undoFn);

  try {
    await supabaseClient.from("starred_questions").delete().eq("student_roll", roll).in("question_id", targetIds);
  } catch (err) {
    console.error("Batch unstar sync error:", err);
  }
};


window.triggerQuizUnstarMastered = function() {
  const ids = practiceQuestions
    .filter((q, idx) => localQuizState.answers[idx]?.isCorrect && isQuestionStarred(q.id))
    .map(q => String(q.id));
  unstarMasteredQuestionsBatch(ids, () => renderQuizUI());
};

window.triggerExamUnstarMastered = function() {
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
};

window.finishQuizSession = function(btnElement) {
  if (localQuizState.isFinished) return;

  const btn = btnElement || document.querySelector(".btn-finish-quiz");
  if (btn) {
    btn.classList.add("is-submitting");
    btn.innerHTML = `
      <span class="btn-micro-spinner"></span>
      <span>Compiling Score...</span>
    `;
  }

  // 🚀 320ms Tactile Buffer: User ko click register feel hota hai aur result smooth aata hai
  setTimeout(() => {
    localQuizState.isFinished = true;
    localQuizState.filter = "all";
    renderQuizUI();
    scrollToTopOfPractice();
  }, 320);
};

// 🚀 MODERN HAPTIC & SHUTTER QUIZ RETAKE CONTROLLER
window.triggerQuizRetake = function() {
  if (!practiceQuestions || !practiceQuestions.length) return;

  // 1. Mobile Native Haptic Tick (अगर डिवाइस सपोर्ट करे)
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try { navigator.vibrate(15); } catch(e) {}
  }

  // 2. Micro-Icon Spring Spin
  const btn = document.querySelector(".btn-retake-glyph");
  if (btn) btn.classList.add("spinning");

  // 3. Smooth Shutter Fade-Out (बिना झटके का व्यूफ़ोल्ड रीसेट)
  const container = document.getElementById("practiceContainer");
  if (container) container.classList.add("shutter-out");

  setTimeout(() => {
    // State Clean Reset
    localQuizState = { answers: {}, isFinished: false, filter: "all" };

    if (isShuffleEnabled) {
      practiceQuestions = shuffleArray(practiceQuestions);
    }
    practiceQuestions.forEach((q, idx) => { q.qNum = idx + 1; });

    // Re-render UI & Scroll to Top instantly while invisible
    renderQuizUI();
    scrollToTopOfPractice();

    // 4. Smooth Shutter Fade-In (वापस मक्खन की तरह प्रकट होना)
    requestAnimationFrame(() => {
      if (container) container.classList.remove("shutter-out");
    });
  }, 160);
};

window.filterQuizReview = function(t) {
  const tabs = ["all", "priority", "wrong", "skipped", "starred"];
  const delta = tabs.indexOf(t) - tabs.indexOf(localQuizState.filter);
  localQuizState.filter = t;
  renderQuizUI();
  const streamEl = document.querySelector("#practiceContainer .quiz-cards-stream") || document.getElementById("practiceContainer");
  animateFilterCardsSlide(streamEl, delta);
  centerFilterChipHorizontally(document.querySelector("#practiceContainer .quiz-chip-btn.active"));
};


function renderFlashcardCardDOM() {
  const container = document.getElementById("practiceContainer");
  if (!container) return;
  container.innerHTML = "";

  // 1. Completion State (All Backlog & Leaks 100% Cleared)
  if (!flashcardDeck.length) {
    const firstTryCount = flashcardCleanMasteredIdSet.size;
    const cleanStarIds = Array.from(flashcardCleanMasteredIdSet).filter(id => isQuestionStarred(id));
    const unstarBtnLabel = firstTryCount === flashcardOriginalCount
      ? `✨ Unstar Mastered (${cleanStarIds.length})`
      : `✨ Unstar First-Try (${cleanStarIds.length})`;
    const unstarBarHtml = cleanStarIds.length > 0
      ? `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; padding:9px 12px; margin-bottom:18px; border-radius:9px; background:var(--warning-bg-subtle); border:1px solid var(--warning-border); text-align:left;">
           <span style="font-size:11.5px; font-weight:700; color:var(--text-main);">⭐ <strong>${cleanStarIds.length}</strong> starred recalled on 1st try</span>
           <button type="button" onclick="triggerFlashcardUnstarMastered()" title="Unstar only questions mastered on first try without hitting Forgot/Hard" style="height:28px; padding:0 11px; border-radius:6px; border:1px solid var(--success-border); background:var(--success-bg-subtle); color:var(--success-dark); font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap;">${unstarBtnLabel}</button>
         </div>`
      : "";
    const subsetDoneActions = activePracticeSubset
      ? `<button type="button" class="btn-secondary" style="height: 38px; padding: 0 16px; font-size: 12.5px;" onclick="exitPracticeSubsetDrill('read')">← Back to ${activePracticeSubset.returnView === "viewSolutions" ? "Solutions" : "Read"}</button>

         <button type="button" class="btn-secondary" style="height: 38px; padding: 0 16px; font-size: 12.5px;" onclick="exitPracticeSubsetDrill('flashcards')">Full Set (${activePracticeSubset.totalCount})</button>`
      : "";
    container.innerHTML = `
      ${buildPracticeSubsetBannerHtml("is-fc-width")}
      <div class="practice-loader-card" style="padding: 36px 22px; animation: modalFadeIn 0.3s ease-out;">
        <div style="font-size: 46px; margin-bottom: 10px;">🏆</div>
        <h3 style="font-size: 18px; font-weight: 800; color: var(--tcs-blue-header); margin-bottom: 6px;">Deck Fully Conquered!</h3>
        <p style="font-size: 12.5px; color: var(--text-muted); margin-bottom: 18px; line-height: 1.5;">All ${flashcardOriginalCount} questions verified in active memory${flashcardOriginalCount > 0 ? ` • First-try recall: <strong style="color:var(--success-dark); font-family:var(--font-mono);">${firstTryCount}/${flashcardOriginalCount}</strong>` : ""}.</p>
        ${unstarBarHtml}
        <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:8px;">
          <button type="button" class="btn-primary" style="height: 38px; padding: 0 20px; font-size: 12.5px;" onclick="resetFlashcardDeck()">
            <span>↺ Restart Deck</span>
          </button>
          ${subsetDoneActions}
        </div>
      </div>
    `;
    return;
  }


  const q = flashcardDeck[0];
  const fcNote = getQuestionNote(q.id);
  const cOpt = (q.options || []).find(o => isOptionMatching(o.id, q.correctAnswer));
  const cText = cOpt ? getLocalizedText({ en: cOpt.en || cOpt.text, hi: cOpt.hi }) : "";
  const remainingInDeck = flashcardDeck.length;
  const progressPct = Math.round((flashcardMasteredCount / flashcardOriginalCount) * 100);


  // Stack Depth Visual Logic (2 layers behind)
  const layer1Html = remainingInDeck > 1 ? `<div class="flashcard-stack-layer"></div>` : "";
  const layer2Html = remainingInDeck > 2 ? `<div class="flashcard-stack-layer layer-2"></div>` : "";

  // Telemetry Strip + Top Progress Line
  const telemetryHtml = `
    <div class="fc-telemetry-strip">
      <span>REMAINING: <strong>${remainingInDeck}</strong></span>
      <span>MASTERED: <strong style="color:var(--success);">${progressPct}%</strong></span>
    </div>
    <div class="fc-progress-bar" style="max-width:580px; margin:0 auto 16px auto;">
      <div class="fc-progress-fill" style="width: ${progressPct}%;"></div>
    </div>
  `;

  // 3D Card Stage
  const stageHtml = `
    <div class="flashcard-deck-stage">
      ${layer2Html}
      ${layer1Html}
      <div class="flashcard-3d-card" id="flashcardBox" onclick="toggleFlashcard3DFlip()">
        <!-- FRONT FACE -->
        <div class="flashcard-face flashcard-front">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px 8px;">
            <div style="display:inline-flex; align-items:center; gap:6px; min-width:0;">
              <span class="briefing-badge">Q${q.qNum}.</span>
              ${buildOrigQAnchorHtml(q)}
              ${buildPrevWeakTagHtml(q.id)}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <button type="button" class="btn-note-q ${fcNote ? 'has-note' : ''}" data-note-qid="${q.id}" onclick="event.stopPropagation(); openQuestionNoteSheet('flashcards', 0)" title="${fcNote ? 'Edit Memory Trick / Note' : 'Add Memory Trick / Note'}">${noteIconSvg}</button>
              <button type="button" class="btn-flag-q ${isQuestionFlagged(q.id) ? 'flagged' : ''}" data-flag-qid="${q.id}" onclick="event.stopPropagation(); openQuestionFlagSheet('flashcards', 0)" title="Flag Question for Backend Fix">${flagIconSvg}</button>
              <button type="button" class="btn-star-q ${isQuestionStarred(q.id) ? 'starred' : ''}" data-star-qid="${q.id}" onclick="event.stopPropagation(); toggleQuestionStar('flashcards', 0)" title="${isQuestionStarred(q.id) ? 'Unstar Question' : 'Star for Revision'}">${starIconSvg}</button>
              <span style="font-size:11px; font-weight:700; color:var(--text-muted);">Tap to Reveal ↺</span>
            </div>
          </div>

          <div class="flashcard-content-scroll">
            <h3 style="font-size:17.5px; line-height:1.6; color:var(--text-main); font-weight:600; text-align:center;">
              ${escapeHtmlText(getLocalizedText(q.content))}
            </h3>
          </div>
          <div style="text-align:center; font-size:11px; font-weight:700; color:var(--text-muted); font-family:var(--font-mono);">
            SPACEBAR OR TAP TO FLIP
          </div>
        </div>

        <!-- BACK FACE (HIERARCHICAL RECALL) -->
        <div class="flashcard-face flashcard-back">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="briefing-badge" style="background:var(--success-bg-subtle); color:var(--success-dark); border-color:var(--success-border);">ANSWER</span>
            <span style="font-size:11px; font-weight:700; color:var(--text-muted);">Tap to Flip ↻</span>
          </div>
                    <div class="flashcard-content-scroll" data-fc-scroll-qid="${q.id}" style="text-align:center;">
            <div class="flashcard-punchline">${escapeHtmlText(cText)}</div>
            ${fcNote ? `
              <div class="sol-personal-note fc-note-strip" data-note-qid="${q.id}" onclick="event.stopPropagation(); openQuestionNoteSheet('flashcards', 0)" title="Tap to edit note">
                <div class="sol-note-head">
                  <span class="sol-note-label">💡 Memory Trick</span>
                  <span class="sol-note-edit-hint">Edit</span>
                </div>
                <div class="sol-note-text">${escapeHtmlText(fcNote)}</div>
              </div>
            ` : ""}
            <div class="flashcard-context"><strong>Takeaway Context:</strong><br/>${escapeHtmlText(formatExplanation(q.explanation))}</div>
          </div>

          <div style="text-align:center; font-size:11px; font-weight:700; color:var(--text-muted); font-family:var(--font-mono);">
            RATE RETENTION TO ADVANCE
          </div>
        </div>
      </div>
    </div>
  `;

  // Action Dock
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

// 🔄 3D FLIP CONTROLLER (WITH PHANTOM-TAP SWIPE LOCK)

let isSwipingCard = false;

window.toggleFlashcard3DFlip = function() {
  if (isSwipingCard) return; // स्वाइप के तुरंत बाद ग़लती से फ्लिप नहीं होगा
  const card = document.getElementById("flashcardBox");
  if (!card) return;
  isFlashcardFlipped = !isFlashcardFlipped;
  card.classList.toggle("is-flipped", isFlashcardFlipped);
};

// 🎯 UPDATED: FLASHCARD PRACTICE DOES NOT TOUCH MISTAKE BANK DATABASE
window.handleFlashcardGrading = async function(isMastered) {
  if (!flashcardDeck.length) return;
  const currentQ = flashcardDeck.shift(); // Remove from front
  const qId = currentQ?.id ? String(currentQ.id) : "";

  if (isMastered) {
    flashcardMasteredCount++;
    if (qId && !flashcardMissedIdSet.has(qId)) {
      flashcardCleanMasteredIdSet.add(qId);
    }
  } else {
    if (qId) flashcardMissedIdSet.add(qId);
    // 🚀 ZERO-LEAK RE-QUEUE: Insert exactly 3 cards deeper in the current deck
    const reinsertIndex = Math.min(flashcardDeck.length, 3);
    flashcardDeck.splice(reinsertIndex, 0, currentQ);
  }

  isFlashcardFlipped = false;
  renderFlashcardCardDOM();
};

window.triggerFlashcardUnstarMastered = function() {
  const ids = Array.from(flashcardCleanMasteredIdSet).filter(id => isQuestionStarred(id));
  if (!ids.length) return;
  unstarMasteredQuestionsBatch(ids, () => renderFlashcardCardDOM());
};


// ⌨️ SINGLE-KEY PC PRODUCTIVITY FLOW
function setupFlashcardKeyboardShortcuts() {
  if (isFlashcardListenerActive) return;
  isFlashcardListenerActive = true;

  window.addEventListener("keydown", (e) => {
    if (e.target && e.target.closest("input, textarea, select")) return;
    const isPracticeView = document.getElementById("viewPractice")?.style.display === "flex";
    const isFcMode = activePracticeMode === "flashcards"; // 🚀 Clean Variable State
    if (!isPracticeView || !isFcMode || !flashcardDeck.length) return;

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


// 📱 ERGONOMIC ONE-HANDED TOUCH SENSORS (BOTH HAND SAFE)
function setupFlashcardTouchGestures() {
  const card = document.getElementById("flashcardBox");
  if (!card || window.innerWidth > 768) return;

  let startX = 0, startY = 0, startTime = 0;
  card.addEventListener("touchstart", (e) => {
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    startTime = Date.now();
  }, { passive: true });

  card.addEventListener("touchmove", (e) => {
    const diffX = e.touches[0].clientX - startX;
    const diffY = e.touches[0].clientY - startY;
    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 20) {
      card.classList.toggle("swipe-right", diffX > 0);
      card.classList.toggle("swipe-left", diffX < 0);
    }
  }, { passive: true });

  card.addEventListener("touchend", (e) => {
    const diffX = e.changedTouches[0].clientX - startX;
    const diffY = e.changedTouches[0].clientY - startY;
    const elapsed = Date.now() - startTime;
    card.classList.remove("swipe-left", "swipe-right");

    const isHorizontalMotion = Math.abs(diffX) > (Math.abs(diffY) * 1.15);
    
    if (Math.abs(diffX) > 45 && isHorizontalMotion && elapsed < 550) {
      isSwipingCard = true;
      setTimeout(() => { isSwipingCard = false; }, 320); // 320ms के लिए क्लिक लॉक

      if (diffX > 0) {
        handleFlashcardGrading(true);  // Swiped Right = Mastered
      } else {
        handleFlashcardGrading(false); // Swiped Left = Forgot / Hard
      }
    }
  }, { passive: true });
}


// 🚀 CANONICAL 4-MODE VECTOR GLYPHS (SINGLE SOURCE OF TRUTH ACROSS ENTIRE APP)
const MODE_SVG_PATHS = {
  read: `<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>`,
  quiz: `<polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>`,
  flashcards: `<rect x="3" y="3" width="14" height="14" rx="2" ry="2"></rect><path d="M21 7v12a2 2 0 0 1-2 2H7"></path>`,
  exam: `<rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line>`
};

function getModeSvg(modeKey, size = 16) {
  const norm = (modeKey === "flashcard" || modeKey === "flashcards") ? "flashcards" : (MODE_SVG_PATHS[modeKey] ? modeKey : "read");
  const clsMap = { read: "glyph-read", quiz: "glyph-quiz", flashcards: "glyph-fc", exam: "glyph-exam" };
  return `<svg class="mode-glyph ${clsMap[norm]}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${MODE_SVG_PATHS[norm]}</svg>`;
}

const MODE_ICONS = {
  read: getModeSvg("read", 16),
  quiz: getModeSvg("quiz", 16),
  flashcards: getModeSvg("flashcards", 16),
  exam: getModeSvg("exam", 16)
};

function syncCanonicalModeIcons() {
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

// 🎛️ MICRO-MODE SWITCHER CONTROLLER (AUTO SCROLL-ORB TOGGLE & ACTIVE MODE TINT)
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

  // 🚀 READ & QUIZ MEIN DIKHEGA, FLASHCARDS MEIN AUTOMATICALLY HIDE HO JAYEGA
  const scrollDock = document.querySelector(".practice-scroll-dock");
  if (scrollDock) {
    scrollDock.style.display = (modeKey === "flashcards") ? "none" : "block";
  }
}

window.setPracticeMode = function(modeKey, opts = {}) {
  let targetMode = (modeKey || "read").toLowerCase();
  if (targetMode === "flashcard") targetMode = "flashcards";
  activePracticeMode = targetMode;

  if (!opts.preserveSubset) {
    practiceFullQuestions = (practiceQuestions || []).map((q, i) => ({
      ...q,
      origQNum: q.origQNum || q.qNum || (i + 1)
    }));
    practiceQuestions = practiceFullQuestions.map(q => ({ ...q }));
    activePracticeSubset = null;
    practiceBaseMetaSub = document.getElementById("practiceMetaSub")?.innerText || "";
  }

  // 🎯 STRICT ZERO-LEAK GUARD: Agar mode 'read' nahi hai toh strip ko foran gayab karein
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

  if (targetMode === "read") {
    localReadState = { filter: opts.readFilter || "all" };
    renderReadUI();
  } else if (targetMode === "quiz") {
    localQuizState = { answers: {}, isFinished: false, filter: "all" };
    renderQuizUI();
  } else if (targetMode === "flashcards") {
    flashcardDeck = (practiceQuestions && practiceQuestions.length) ? [...practiceQuestions] : [];
    flashcardOriginalCount = flashcardDeck.length;
    flashcardMasteredCount = 0;
    flashcardMissedIdSet.clear();
    flashcardCleanMasteredIdSet.clear();
    isFlashcardFlipped = false;
    setupFlashcardKeyboardShortcuts();
    renderFlashcardCardDOM();
  }
  syncPracticeModeSwitcherBadge();
  scrollToTopOfPractice();
};


// 🔄 Flashcard Reset with Face Alignment
window.resetFlashcardDeck = function() {
  flashcardDeck = [...practiceQuestions];
  flashcardOriginalCount = practiceQuestions.length;
  flashcardMasteredCount = 0;
  flashcardMissedIdSet.clear();
  flashcardCleanMasteredIdSet.clear();
  isFlashcardFlipped = false;
  renderFlashcardCardDOM();
};


// 🎛️ SMART MODE SWITCHER ENGINE (SCOPE-AWARE + SOLUTIONS DRILL)
let modeSwitcherOrigin = "practice"; // "practice" | "solutions"
let modeSwitcherScope = "full";      // "subset" | "full"

function getPracticeSwitcherContext() {
  const ctxType = currentPracticeContext?.type;
  const isSingleVerify = ctxType === "verify_flag" || ctxType === "verify_note";
  const fullCount = practiceFullQuestions.length || (practiceQuestions || []).length;

  if (activePracticeSubset) {
    const meta = getPracticeSubsetFilterMeta(activePracticeSubset.filter);
    const totalCount = activePracticeSubset.totalCount || fullCount;
    return {
      isSingleVerify,
      hasSubset: true,
      isInSubsetNow: true,
      filter: activePracticeSubset.filter,
      label: meta.label,
      icon: meta.icon,
      tone: meta.tone,
      subsetCount: (practiceQuestions || []).length,
      totalCount,
      returnView: activePracticeSubset.returnView || null
    };
  }

  if (
    activePracticeMode === "read" &&
    !isSingleVerify &&
    (localReadState.filter === "starred" || localReadState.filter === "last_weak")
  ) {
    const source = practiceFullQuestions.length ? practiceFullQuestions : (practiceQuestions || []);
    let subsetCount = 0;
    source.forEach(q => {
      if (localReadState.filter === "starred" && isQuestionStarred(q.id)) subsetCount++;
      else if (localReadState.filter === "last_weak" && getReadLastWeakStatus(q.id)) subsetCount++;
    });
    const isRedundantStarredBank =
      localReadState.filter === "starred" &&
      ctxType === "starred_bank" &&
      subsetCount === source.length;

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
    const solMeta = SOLUTIONS_FILTER_META[currentSolutionsFilter];
    const solBtn = document.getElementById("btnSolutionsModeSwitcher");
    const visCnt = Number(solBtn?.dataset.visibleCount) || getSolutionsSubsetQuestions(currentSolutionsFilter).length;
    const totCnt = Number(solBtn?.dataset.totalCount) || (testQuestions || []).length;
    const bdHtml = solBtn?.dataset.breakdownHtml || "";

    if (headingEl) headingEl.textContent = "DRILL FILTERED QUESTIONS";
    if (scopeBar) scopeBar.style.display = "none";
    if (subNote && solMeta) {
      subNote.innerHTML = `<span>${solMeta.icon}</span><span><strong>${visCnt} ${solMeta.label}</strong> (of ${totCnt})${bdHtml ? ` · ${bdHtml}` : ""} · Practice only — Exam record untouched.</span>`;
      subNote.style.display = "flex";
    }
    if (readBtn) readBtn.style.display = "none";
    if (quizBtn) { quizBtn.style.display = "flex"; quizBtn.classList.remove("active-mode"); }
    if (fcBtn) { fcBtn.style.display = "flex"; fcBtn.classList.remove("active-mode"); }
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

  ['read', 'quiz', 'flashcards'].forEach(m => {
    const btn = document.getElementById(`modeBtn_${m}`);
    if (btn) btn.classList.toggle("active-mode", !scopeChangedFromCurrent && m === activePracticeMode);
  });
}

window.setModeSwitcherScope = function(scopeKey) {
  modeSwitcherScope = scopeKey === "full" ? "full" : "subset";
  syncModeSwitcherSheetUI();
};

function openModeSwitcherSheet(origin) {
  const sheet = document.getElementById("practiceModeSwitcherSheet");
  const overlay = document.getElementById("practiceModeSwitcherOverlay");
  const shuffleToggle = document.getElementById("togglePracticeSwitchShuffle");
  if (!sheet || !overlay) return;

  modeSwitcherOrigin = origin;
  modeSwitcherScope = origin === "solutions"
    ? "subset"
    : (getPracticeSwitcherContext().hasSubset ? "subset" : "full");
  if (shuffleToggle) shuffleToggle.checked = isShuffleEnabled;
  syncModeSwitcherSheetUI();

  overlay.style.display = "block";
  overlay.style.pointerEvents = "auto";
  sheet.style.display = "block";
}

window.openSolutionsModeSwitcher = () => openModeSwitcherSheet("solutions");
window.openPracticeModeSwitcher = () => openModeSwitcherSheet("practice");
window.closePracticeModeSwitcher = function() {
  const sheet = document.getElementById("practiceModeSwitcherSheet");
  const overlay = document.getElementById("practiceModeSwitcherOverlay");
  if (sheet) sheet.style.display = "none";
  if (overlay) {
    overlay.style.display = "none";
    overlay.style.pointerEvents = "none";
  }
};

// 🎛️ SINGLE CENTRAL DISPATCH SWITCHER
window.switchActivePracticeMode = function(targetMode) {
  const origin = modeSwitcherOrigin;
  const chosenScope = modeSwitcherScope;
  closePracticeModeSwitcher();

  // 0. Shuffle Setting Sync First (Always respected before compiling any drill)
  const shuffleToggle = document.getElementById("togglePracticeSwitchShuffle");
  if (shuffleToggle) toggleShuffleSetting(shuffleToggle.checked);

  // 1. Solutions Header Switcher Dispatch (Strictly Practice Only)
  if (origin === "solutions") {
    if (targetMode === "quiz" || targetMode === "flashcards") {
      startSolutionsSubsetDrill(currentSolutionsFilter, targetMode);
    }
    return;
  }

  // 2. Exam Mode Speedbump (Only reachable in Full Set scope)
  if (targetMode === "exam") {
    showAppNoticeModal(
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

  if (!practiceQuestions || !practiceQuestions.length) return;
  const ctx = getPracticeSwitcherContext();

  // 3A. From Read Mode on Starred / Last Weak -> Drill Subset
  if (ctx.hasSubset && !ctx.isInSubsetNow && chosenScope === "subset") {
    if (targetMode === "read") return;
    startReadSubsetDrill(ctx.filter, targetMode);
    return;
  }

  // 3B. From Read Mode on Starred / Last Weak -> User explicitly chose Full Set -> Read (All)
  if (ctx.hasSubset && !ctx.isInSubsetNow && chosenScope === "full" && targetMode === "read") {
    filterReadMode("all");
    return;
  }

  // 3C. Already inside a Subset Drill (Quiz or Flashcards)
  if (ctx.isInSubsetNow) {
    if (chosenScope === "subset") {
      if (targetMode === "read") {
        exitPracticeSubsetDrill("read");
        return;
      }
      if (targetMode === activePracticeMode) return;
      practiceQuestions = reindexPracticeQuestions(practiceQuestions, isShuffleEnabled);
      window.setPracticeMode(targetMode, { preserveSubset: true });
      return;
    } else {
      // User toggled Scope to Full Set while inside a Subset Drill
      exitPracticeSubsetDrill(targetMode === "read" ? "read_full" : targetMode);
      return;
    }
  }

  // 4. Standard Full Set Practice Switch
  if (targetMode === activePracticeMode) return;

  practiceQuestions = reindexPracticeQuestions(practiceQuestions, isShuffleEnabled);

  if (currentPracticeContext?.type === "test" && currentPracticeContext.id > 0) {
    recordSetHistory(currentPracticeContext.id, targetMode);
  }
  window.setPracticeMode(targetMode, { preserveSubset: true });
};

// 🚀 UNIVERSAL QUESTION CARD BUILDER (ZERO-REDUNDANCY & REVIEW-SAFE)
function buildQuestionCardDOM(q, idx, mode, stateObj) {
  const isSt = isQuestionStarred(q.id);
  let badgeHtml = '';
  let oHtml = '';
  let showExp = false;
  
  const isReview = mode === 'review';
  const isQuiz = mode === 'quiz';
  const isRead = mode === 'read';
  
  let sAns = null;
  if (isQuiz || isReview) {
    sAns = stateObj.answers && stateObj.answers[idx] !== undefined ? stateObj.answers[idx] : null;
  }

  // 1. Header Badge Logic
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
      badgeHtml = `<span id="quizBadge_${idx}" class="sol-status-badge ${sAns.isCorrect ? 'sol-status-correct' : 'sol-status-incorrect'}">${sAns.isCorrect ? 'Right' : 'Wrong'}</span>`;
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

  // 2. Options Iteration Logic
  oHtml = (q.options || []).map(opt => {
    const oid = String(opt.id);
    let oCls = (isRead || isReview) ? "sol-option" : "option-row";
    let feedbackSymbol = "";
    let bubbleHtml = "";

    const isActualCorrect = isOptionMatching(oid, q.correctAnswer);
    const uAnsStr = sAns ? sAns.selected : null;

    if (isRead) {
      if (isActualCorrect) {
        oCls += " sol-opt-correct";
        feedbackSymbol = `<span class="opt-feedback-indicator badge-correct" title="Correct Answer">${checkIconSvg}</span>`;
      }
    } 
    else if (isReview) {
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
    } 
    else if (isQuiz) {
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
    const styleStr = isClickable ? 'cursor:pointer;' : 'pointer-events:none;';
    const dataAttr = isQuiz ? `data-opt-id="${opt.id}"` : "";

    return `
      <div class="${oCls}" ${dataAttr} style="${styleStr}">
        ${isReview ? bubbleHtml : `<span class="opt-index-badge">${opt.id}</span>`}
        <span class="${isReview ? 'sol-option-text' : 'opt-text-label'}">${escapeHtmlText(getLocalizedText({ en: opt.en || opt.text, hi: opt.hi }))}</span>
        ${feedbackSymbol}
      </div>
    `;
  }).join("");

  // 3. Assemble Card HTML (Note, Flag & Star actions across Read, Quiz & Review)
  const card = document.createElement("div");
  card.className = `solution-card ${isSt ? 'card-starred' : ''}`;
  card.id = `${mode}Card_${idx}`;
  card.style.marginBottom = isRead ? "16px" : "20px";

  const existingNote = getQuestionNote(q.id);
  const noteBtnHtml = `
    <button type="button" class="btn-note-q ${existingNote ? 'has-note' : ''}" data-note-qid="${q.id}" onclick="openQuestionNoteSheet('${mode}', ${idx})" title="${existingNote ? 'Edit Memory Trick / Note' : 'Add Memory Trick / Note'}">
      ${noteIconSvg}
    </button>
  `;
  const isFlagged = isQuestionFlagged(q.id);
  const flagBtnHtml = `
    <button type="button" class="btn-flag-q ${isFlagged ? 'flagged' : ''}" data-flag-qid="${q.id}" onclick="openQuestionFlagSheet('${mode}', ${idx})" title="${isFlagged ? 'Flagged (Tap to Edit or Remove)' : 'Flag Question for Backend Fix'}">
      ${flagIconSvg}
    </button>
  `;
  const starBtnHtml = `
    <button type="button" class="btn-star-q ${isSt ? 'starred' : ''}" data-star-qid="${q.id}" onclick="toggleQuestionStar('${mode}', ${idx})" title="${isSt ? 'Remove Star' : 'Star for Revision'}">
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
    <div class="sol-content">${escapeHtmlText(getLocalizedText(q.content))}</div>
    <div id="${mode}Opts_${idx}">${oHtml}</div>
    <div id="${mode}Note_${idx}" class="sol-personal-note" data-note-qid="${q.id}" data-note-mode="${mode}" data-note-idx="${idx}" onclick="openQuestionNoteSheet('${mode}', ${idx})" style="display:${canShowNoteNow ? 'block' : 'none'};" title="Tap to edit note">
      <div class="sol-note-head">
        <span class="sol-note-label">💡 Memory Trick</span>
        <span class="sol-note-edit-hint">Edit</span>
      </div>
      <div class="sol-note-text">${escapeHtmlText(existingNote)}</div>
    </div>
    <div id="${mode}Exp_${idx}" class="sol-explanation" style="display:${(isRead || showExp) ? 'block' : 'none'};"><strong>Explanation:</strong><br/>${escapeHtmlText(formatExplanation(q.explanation))}</div>
  `;

  // 4. Attach Click Handlers for Live Quiz
  if (isQuiz && !sAns && !stateObj.isFinished) {
    card.querySelectorAll(`.quiz-opt-${idx}`).forEach(row => {
      row.onclick = async () => {
        const selId = row.getAttribute("data-opt-id");
        const isC = isOptionMatching(selId, q.correctAnswer);
        stateObj.answers[idx] = { selected: selId, isCorrect: isC };

        const badge = document.getElementById(`quizBadge_${idx}`);
        if (badge) {
          badge.style.display = "inline-flex";
          badge.className = `sol-status-badge ${isC ? 'sol-status-correct' : 'sol-status-incorrect'}`;
          badge.innerText = isC ? 'Right' : 'Wrong';
        }

        card.querySelectorAll(`.quiz-opt-${idx}`).forEach(el => {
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

// 🚀 EXECUTE ONE-WAY EXAM LAUNCH
function executeExamLaunchFromPractice() {
  if (!currentPracticeContext) return;

  const ctxId = Number(currentPracticeContext.id);
  if ((currentPracticeContext.type === 'test' || currentPracticeContext.type === 'solutions_drill') && ctxId > 0) {
    launchAssessment(ctxId);
  } else if (currentPracticeContext.type === 'booster' || (currentPracticeContext.type === 'solutions_drill' && ctxId === -1)) {
    launchBoosterMode('exam');
  } else if (currentPracticeContext.type === 'mistake_bank' || (currentPracticeContext.type === 'solutions_drill' && ctxId === -3)) {
    launchSubjectMistakeMode('exam');
  } else if (currentPracticeContext.type === 'starred_bank' || (currentPracticeContext.type === 'solutions_drill' && (ctxId === -4 || ctxId === -5 || ctxId === -7))) {
    const isTopic = currentPracticeContext.type === 'solutions_drill' ? ctxId === -5 : Boolean(currentPracticeContext.isTopicScoped);
    const isCross = currentPracticeContext.type === 'solutions_drill' ? ctxId === -7 : Boolean(currentPracticeContext.isCrossSubject);
    launchStarredBankMode('exam', isTopic, isCross);
  } else if (currentPracticeContext.type === 'solutions_drill' && ctxId === -6) {
    openCustomMockModal();
  }
}

// ==========================================================================
// 🚩 BACKEND QUESTION FLAGGING & PROFILE AUDIT QUEUE ENGINE
// ==========================================================================
const FLAG_REASONS = [
  "Wrong Answer Key",
  "Statement / Typo Error",
  "Missing / Broken Options",
  "Delete / Duplicate"
];

function isQuestionStarred(qId) {
  if (!qId) return false;
  return userStarredQuestionIdSet.has(String(qId));
}

function escapeHtmlText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ==========================================================================
// UNIFIED PERSONAL NOTES & RULES ENGINE (QUESTION-LINKED + STANDALONE)
// ==========================================================================
const NOTE_TAGS = [
  {
    key: "rule",
    label: "Rule",
    icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"></path><path d="M11.8 5.8l-2.2 2.2"></path><path d="M15 9l-2.2 2.2"></path><path d="M18.2 12.2l-2.2 2.2"></path></svg>`
  },
  {
    key: "trick",
    label: "Trick",
    icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path><path d="M9 18h6"></path><path d="M10 22h4"></path></svg>`
  },
  {
    key: "trap",
    label: "Trap",
    icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18v-5a5 5 0 0 1 10 0v5"></path><path d="M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z"></path><path d="M12 2v2"></path><path d="M4.5 6.5l1.5 1.5"></path><path d="M19.5 6.5L18 8"></path></svg>`
  },
  {
    key: "fact",
    label: "Fact",
    icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"></path><path d="m9 12 2 2 4-4"></path></svg>`
  }
];


function formatNoteRichText(raw) {
  const safe = escapeHtmlText(raw || "");
  return safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function normalizeNoteRecord(raw = {}) {
  const qIdStr = String(raw.question_id || "").trim();
  const noteText = String(raw.note_text || "").trim();
  const inferredType = raw.note_type || (qIdStr.startsWith("note_") ? "standalone" : "question");
  return {
    question_id: qIdStr,
    note_type: inferredType === "standalone" ? "standalone" : "question",
    subject: String(raw.subject || "General Studies").trim() || "General Studies",
    topic: String(raw.topic || (inferredType === "standalone" ? "General Notes" : "Question Notes")).trim(),
    title: String(raw.title || "").trim(),
    tag: String(raw.tag || "").trim().toLowerCase(),
    is_pinned: Boolean(raw.is_pinned),
    note_text: noteText,
    test_id: String(raw.test_id || ""),
    test_title: String(raw.test_title || ""),
    question_number: Number(raw.question_number) || 0,
    question_preview: String(raw.question_preview || "").trim(),
    updated_at: raw.updated_at || new Date().toISOString()
  };
}

function hydrateLocalNotesFromCache(roll) {
  if (!roll) return;
  const richArr = appStorage.getJSON("cache_question_notes_rich_" + roll, null);
  userNotesRecordsMap = new Map();
  userQuestionNotesMap = new Map();

  if (Array.isArray(richArr)) {
    richArr.forEach(item => {
      const rec = normalizeNoteRecord(item);
      if (rec.question_id && rec.note_text) {
        userNotesRecordsMap.set(rec.question_id, rec);
        if (rec.note_type !== "standalone") {
          userQuestionNotesMap.set(rec.question_id, rec.note_text);
        }
      }
    });
  } else {
    const legacyObj = appStorage.getJSON("cache_question_notes_" + roll, {});
    Object.entries(legacyObj || {}).forEach(([qId, txt]) => {
      const clean = String(txt || "").trim();
      if (!qId || !clean) return;
      const rec = normalizeNoteRecord({ question_id: qId, note_text: clean });
      userNotesRecordsMap.set(rec.question_id, rec);
      if (rec.note_type !== "standalone") {
        userQuestionNotesMap.set(rec.question_id, clean);
      }
    });
  }
}

function getQuestionNote(qId) {
  if (!qId) return "";
  return userQuestionNotesMap.get(String(qId)) || "";
}

function persistQuestionNotesCache() {
  if (!currentCandidate?.roll_number) return;
  const roll = currentCandidate.roll_number;
  appStorage.setJSON("cache_question_notes_rich_" + roll, Array.from(userNotesRecordsMap.values()));
  appStorage.remove("cache_question_notes_" + roll);
  const hubBadge = document.getElementById("hubMyNotesCount");
  if (hubBadge) {
    hubBadge.innerText = String(userNotesRecordsMap.size);
    hubBadge.style.display = userNotesRecordsMap.size > 0 ? "inline-flex" : "none";
  }
}

function queuePendingNoteOp(roll, qIdStr, opPayload) {
  if (!roll || !qIdStr) return;
  const key = "pending_note_sync_" + roll;
  const queue = appStorage.getJSON(key, {});
  queue[qIdStr] = opPayload;
  appStorage.setJSON(key, queue);
}

function clearPendingNoteOp(roll, qIdStr) {
  if (!roll || !qIdStr) return;
  const key = "pending_note_sync_" + roll;
  const queue = appStorage.getJSON(key, {});
  if (queue && Object.prototype.hasOwnProperty.call(queue, qIdStr)) {
    delete queue[qIdStr];
    appStorage.setJSON(key, queue);
  }
}

async function upsertNoteRecordToCloud(roll, rec) {
  const fullPayload = {
    student_roll: roll,
    question_id: rec.question_id,
    note_text: rec.note_text,
    note_type: rec.note_type,
    subject: rec.subject,
    topic: rec.topic,
    title: rec.title,
    tag: rec.tag,
    is_pinned: Boolean(rec.is_pinned),
    test_id: rec.test_id,
    test_title: rec.test_title,
    question_number: rec.question_number,
    question_preview: rec.question_preview,
    updated_at: rec.updated_at || new Date().toISOString()
  };

  const { error } = await supabaseClient
    .from("question_notes")
    .upsert(fullPayload, { onConflict: "student_roll,question_id" });

  if (error) {
    // Graceful fallback if new columns haven't been added via SQL yet
    const isColMissing = /column .* does not exist/i.test(error.message || "");
    if (!isColMissing) throw error;
    const { error: fallbackErr } = await supabaseClient
      .from("question_notes")
      .upsert({
        student_roll: roll,
        question_id: rec.question_id,
        note_text: rec.note_text,
        updated_at: fullPayload.updated_at
      }, { onConflict: "student_roll,question_id" });
    if (fallbackErr) throw fallbackErr;
  }
}

async function flushPendingQuestionNotes(roll) {
  if (!roll) return;
  const key = "pending_note_sync_" + roll;
  const queue = appStorage.getJSON(key, {});
  const entries = Object.entries(queue || {});
  if (!entries.length) return;

  for (const [qIdStr, item] of entries) {
    try {
      if (item.action === "delete") {
        const { error } = await supabaseClient
          .from("question_notes")
          .delete()
          .eq("student_roll", roll)
          .eq("question_id", qIdStr);
        if (!error) clearPendingNoteOp(roll, qIdStr);
      } else if (item.action === "upsert" && item.note_text) {
        await upsertNoteRecordToCloud(roll, normalizeNoteRecord({ ...item, question_id: qIdStr }));
        clearPendingNoteOp(roll, qIdStr);
      }
    } catch (e) {
      break;
    }
  }
}

async function fetchUserQuestionNotes() {
  if (!currentCandidate?.roll_number) return userQuestionNotesMap;
  const roll = currentCandidate.roll_number;
  hydrateLocalNotesFromCache(roll);

  try {
    await flushPendingQuestionNotes(roll);
    const { data, error } = await supabaseClient
      .from("question_notes")
      .select("*")
      .eq("student_roll", roll)
      .order("updated_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      const prevMap = new Map(userNotesRecordsMap);
      userNotesRecordsMap = new Map();
      userQuestionNotesMap = new Map();

      data.forEach(row => {
        if (!row.question_id || !String(row.note_text || "").trim()) return;
        const prev = prevMap.get(String(row.question_id));
        const merged = normalizeNoteRecord({
          ...(prev || {}),
          ...row,
          note_text: String(row.note_text).trim()
        });
        userNotesRecordsMap.set(merged.question_id, merged);
        if (merged.note_type !== "standalone") {
          userQuestionNotesMap.set(merged.question_id, merged.note_text);
        }
      });

      persistQuestionNotesCache();
      refreshVisibleNotesSurfaces();
    }
  } catch (err) {
    console.warn("Question notes sync skipped:", err.message);
  }
  return userQuestionNotesMap;
}

function refreshVisibleNotesSurfaces() {
  if (isLibraryExplorerVisible()) {
    libraryExplorerDirty = false;
    if (!(activeLibTopicKey === "__notes__" && syncSubjectNotesStageInPlace(activeSubject))) {
      renderTopicSets();
    }
  } else if (activeSubject) {
    libraryExplorerDirty = true;
  }
  if (document.getElementById("viewNotes")?.style.display === "flex") {
    renderMyNotesWorkspace(true);
  }
}



function syncQuestionNoteVisuals(qId, noteText) {
  const qIdStr = String(qId);
  const cleanNote = String(noteText || "").trim();
  const hasNote = Boolean(cleanNote);

  document.querySelectorAll(`.btn-note-q[data-note-qid="${qIdStr}"]`).forEach(btn => {
    btn.classList.toggle("has-note", hasNote);
    btn.title = hasNote ? "Edit Memory Trick / Note" : "Add Memory Trick / Note";
  });

  document.querySelectorAll(`.sol-personal-note[data-note-qid="${qIdStr}"]:not(.fc-note-strip)`).forEach(box => {
    const textEl = box.querySelector(".sol-note-text");
    if (textEl) textEl.textContent = cleanNote;
    const mode = box.getAttribute("data-note-mode");
    const idx = Number(box.getAttribute("data-note-idx"));
    const isQuizUnrevealed = mode === "quiz" && !localQuizState.isFinished && localQuizState.answers?.[idx] === undefined;
    box.style.display = (hasNote && !isQuizUnrevealed) ? "block" : "none";
  });

  const fcScroll = document.querySelector(`.flashcard-content-scroll[data-fc-scroll-qid="${qIdStr}"]`);
  if (fcScroll) {
    const existingStrip = fcScroll.querySelector(".fc-note-strip");
    if (!hasNote) {
      if (existingStrip) existingStrip.remove();
    } else if (existingStrip) {
      const textEl = existingStrip.querySelector(".sol-note-text");
      if (textEl) textEl.textContent = cleanNote;
    } else {
      const punchline = fcScroll.querySelector(".flashcard-punchline");
      if (punchline) {
        punchline.insertAdjacentHTML("afterend", `
          <div class="sol-personal-note fc-note-strip" data-note-qid="${qIdStr}" onclick="event.stopPropagation(); openQuestionNoteSheet('flashcards', 0)" title="Tap to edit note">
            <div class="sol-note-head">
              <span class="sol-note-label">💡 Memory Trick</span>
              <span class="sol-note-edit-hint">Edit</span>
            </div>
            <div class="sol-note-text">${escapeHtmlText(cleanNote)}</div>
          </div>
        `);
      }
    }
  }
}

function sortNoteRecords(list) {
  return [...(list || [])].sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
    return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
  });
}

function getSubjectNotesTelemetry(subName) {
  const cleanSub = (subName || activeSubject || "").trim().toLowerCase();
  const allNotes = sortNoteRecords(
    Array.from(userNotesRecordsMap.values()).filter(
      n => (n.subject || "General Studies").trim().toLowerCase() === cleanSub
    )
  );
  const topicMap = new Map();
  let ruleCount = 0;
  let qNoteCount = 0;
  allNotes.forEach(n => {
    const tName = (n.topic || "General Notes").trim();
    topicMap.set(tName, (topicMap.get(tName) || 0) + 1);
    if (n.note_type === "standalone") ruleCount++;
    else qNoteCount++;
  });
  const topicCounts = Array.from(topicMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" }))
    .map(([topic, count]) => ({ topic, count }));

  return { allNotes, totalCount: allNotes.length, ruleCount, qNoteCount, topicCounts };
}

function getNoteTagIconSvg(tagKey) {
  const found = NOTE_TAGS.find(t => t.key === String(tagKey || "").toLowerCase());
  if (found) return found.icon;
  return `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
}

window.toggleNoteStripExpand = function(rowEl, event) {
  if (event && event.target.closest("button")) return;
  if (!rowEl) return;
  rowEl.classList.toggle("is-expanded");
};

window.toggleNoteGroupCollapse = function(encodedGroupKey, headerEl) {
  const key = decodeURIComponent(encodedGroupKey || "");
  if (!key) return;
  const groupEl = headerEl?.closest(".notes-topic-group");
  if (collapsedNoteGroups.has(key)) {
    collapsedNoteGroups.delete(key);
    if (groupEl) groupEl.classList.remove("is-collapsed");
  } else {
    collapsedNoteGroups.add(key);
    if (groupEl) groupEl.classList.add("is-collapsed");
  }
};

window.openNoteActionMenu = function(event, encodedId) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  closeThreeDotsMenu();
  closePlaylistActionMenu();
  closeSubjectActionMenu();

  const qIdStr = decodeURIComponent(encodedId || "");
  const rec = userNotesRecordsMap.get(qIdStr);
  if (!rec) return;

  activeNoteMenuTargetId = qIdStr;
  const menu = document.getElementById("noteActionMenu");
  const overlay = document.getElementById("noteActionMenuOverlay");
  if (!menu) return;

  const isPinned = Boolean(rec.is_pinned);
  const pinLabel = document.getElementById("labelNoteActionPin");
  const pinIcon = document.getElementById("iconNoteActionPin");
  const viewQBtn = document.getElementById("btnNoteActionViewQ");

  if (pinLabel) pinLabel.innerText = isPinned ? "Unpin Note" : "Pin to Top";
  if (pinIcon) pinIcon.innerHTML = getPinOutlineSvg(14, isPinned);
  if (viewQBtn) viewQBtn.style.display = rec.note_type !== "standalone" ? "flex" : "none";

  openAnchoredPopupMenu(event.currentTarget, menu, overlay, 162, rec.note_type !== "standalone" ? 185 : 150, 4, 12);
  if (overlay) overlay.style.zIndex = "3300";
  menu.style.zIndex = "3310";
};

window.closeNoteActionMenu = function() {
  closeAnchoredPopupMenu("noteActionMenu", "noteActionMenuOverlay");
  activeNoteMenuTargetId = null;
};

window.triggerEditNoteFromMenu = function() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) openEditNoteById(encodeURIComponent(id));
};

window.triggerPinNoteFromMenu = function() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) togglePinNoteById(encodeURIComponent(id));
};

window.triggerViewNoteQFromMenu = function() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) viewNoteQuestion(encodeURIComponent(id));
};

window.triggerCopyNoteFromMenu = function() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  const rec = id ? userNotesRecordsMap.get(id) : null;
  if (!rec) return;
  const plainText = `${rec.title ? rec.title + "\n" : ""}${rec.note_text}`;
  copyTextToClipboardSafe(plainText, "Note copied to clipboard");
};

window.triggerDeleteNoteFromMenu = function() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) deleteQuestionNote(id);
};

function buildNoteStripRowHtml(rec, contextLabel = "") {
  const idSafe = encodeURIComponent(rec.question_id);
  const tagCls = rec.tag ? `tag-${rec.tag}` : "";
  const isPinned = Boolean(rec.is_pinned);
  const isStandalone = rec.note_type === "standalone";
  const tagSvg = getNoteTagIconSvg(rec.tag);

  const dateStr = rec.updated_at
    ? new Date(rec.updated_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
    : "";
  const originText = isStandalone
    ? `${rec.subject} › ${rec.topic}${dateStr ? ` • ${dateStr}` : ""}`
    : `${rec.test_title ? `${rec.test_title}${rec.question_number ? ` • Q.${rec.question_number}` : ""}` : `Linked Q #${rec.question_id}`}`;

  const footHintText = isStandalone
    ? [rec.tag ? rec.tag.toUpperCase() : "", dateStr].filter(Boolean).join(" · ")
    : [rec.test_title || "", dateStr].filter(Boolean).join(" · ");

  const qChipHtml = !isStandalone
    ? `<span class="note-strip-q-tag">${rec.question_number ? `Q.${rec.question_number}` : "Q"}</span>`
    : "";
  const ctxHtml = contextLabel
    ? `<span class="note-strip-context-tag" title="${escapeHtmlText(contextLabel)}">${escapeHtmlText(contextLabel)}</span>`
    : "";
  const pinHtml = isPinned
    ? `<span class="note-strip-pin-dot" title="Pinned">${getPinnedRedSvg(10, 1.3)}</span>`
    : "";

  const needsHeaderRow = Boolean(rec.title || qChipHtml || ctxHtml || isPinned);
  const mainInnerHtml = needsHeaderRow
    ? `<div class="note-strip-head">
         <span class="note-strip-glyph">${tagSvg}</span>
         ${rec.title ? `<span class="note-strip-title">${escapeHtmlText(rec.title)}</span>` : ""}
         ${qChipHtml}
         ${ctxHtml}
         ${pinHtml}
       </div>
       <div class="note-strip-text">${formatNoteRichText(rec.note_text)}</div>`
    : `<div class="note-strip-inline-body">
         <span class="note-strip-glyph">${tagSvg}</span>
         <div class="note-strip-text">${formatNoteRichText(rec.note_text)}</div>
       </div>`;

  return `
    <div class="note-strip-row ${tagCls} ${isPinned ? "is-pinned-note" : ""}" onclick="toggleNoteStripExpand(this, event)">
      <div class="note-strip-main">
        ${mainInnerHtml}
        ${footHintText ? `<div class="note-strip-foot-hint">${escapeHtmlText(footHintText)}</div>` : ""}
        <div class="note-strip-expanded-bar">
          <span class="note-strip-origin-path" title="${escapeHtmlText(originText)}">${escapeHtmlText(originText)}</span>
          <div class="note-strip-inline-actions">
            ${!isStandalone ? `<button type="button" class="btn-note-inline-link is-primary" onclick="event.stopPropagation(); viewNoteQuestion('${idSafe}')">↗ View Q</button>` : ""}
            <button type="button" class="btn-note-inline-link" onclick="event.stopPropagation(); openEditNoteById('${idSafe}')">Edit</button>
          </div>
        </div>
      </div>
      <button type="button" class="btn-note-dots" onclick="openNoteActionMenu(event, '${idSafe}')" title="Note Options" aria-label="Note Options">${threeDotsSvg}</button>
    </div>
  `;
}


function buildGroupedNotesStreamHtml(notesList, groupByMode = "topic") {
  const list = notesList || [];
  if (!list.length) return "";

  const chevronSvg = `<svg class="notes-group-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

  const pinnedItems = list.filter(n => n.is_pinned);
  const regularItems = list.filter(n => !n.is_pinned);
  const groups = [];

  if (pinnedItems.length > 0) {
    groups.push({
      key: `${groupByMode}::__pinned__`,
      title: "Pinned",
      isPinnedGroup: true,
      items: pinnedItems
    });
  }

  const bucketMap = new Map();
  regularItems.forEach(n => {
    const label = groupByMode === "subject"
      ? (n.subject || "General Studies").trim()
      : (n.topic || "General Notes").trim();
    if (!bucketMap.has(label)) bucketMap.set(label, []);
    bucketMap.get(label).push(n);
  });

  Array.from(bucketMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" }))
    .forEach(([label, items]) => {
      groups.push({
        key: `${groupByMode}::${label.toLowerCase()}`,
        title: label,
        isPinnedGroup: false,
        items
      });
    });

  return `
    <div class="notes-grouped-stream">
      ${groups.map(grp => {
        const keyEnc = encodeURIComponent(grp.key);
        const isCollapsed = collapsedNoteGroups.has(grp.key);
        const rowsHtml = grp.items.map(rec => {
          const ctx = grp.isPinnedGroup
            ? (groupByMode === "subject" ? `${rec.subject} › ${rec.topic}` : rec.topic)
            : (groupByMode === "subject" ? rec.topic : "");
          return buildNoteStripRowHtml(rec, ctx);
        }).join("");

        return `
          <section class="notes-topic-group ${grp.isPinnedGroup ? "is-pinned-group" : ""} ${isCollapsed ? "is-collapsed" : ""}">
            <button type="button" class="notes-group-header" onclick="toggleNoteGroupCollapse('${keyEnc}', this)">
              <span class="notes-group-left">
                ${grp.isPinnedGroup ? getPinnedRedSvg(11, 1.3) : ""}
                <span class="notes-group-title">${escapeHtmlText(grp.title)}</span>
                <span class="notes-group-count">${grp.items.length}</span>
              </span>
              ${chevronSvg}
            </button>
            <div class="notes-strip-list">${rowsHtml}</div>
          </section>
        `;
      }).join("")}
    </div>
  `;
}


function compileSubjectNotesViewData(subName) {
  const tel = getSubjectNotesTelemetry(subName);
  const safeSubEnc = encodeURIComponent(subName);

  // Reset stale topic filter if that topic no longer has notes
  if (
    activeNotesTopicFilter !== "all" &&
    !tel.topicCounts.some(tc => tc.topic.toLowerCase() === activeNotesTopicFilter.toLowerCase())
  ) {
    activeNotesTopicFilter = "all";
  }

  const q = activeNotesSearchQuery.trim().toLowerCase();
  const filtered = tel.allNotes.filter(n => {
    const matchTag = activeNotesTagFilter === "all" || n.tag === activeNotesTagFilter;
    const matchTopic = activeNotesTopicFilter === "all" || (n.topic || "").toLowerCase() === activeNotesTopicFilter.toLowerCase();
    const hay = `${n.title} ${n.note_text} ${n.topic} ${n.test_title} ${n.question_preview}`.toLowerCase();
    const matchSearch = !q || hay.includes(q);
    return matchTag && matchTopic && matchSearch;
  });

  // Auto-hide 0-count tags; collapse entire tag row if no notes are tagged
  const activeTagCounts = NOTE_TAGS
    .map(t => ({ ...t, cnt: tel.allNotes.filter(n => n.tag === t.key).length }))
    .filter(t => t.cnt > 0 || activeNotesTagFilter === t.key);

  const tagChipsHtml = activeTagCounts.length > 0
    ? [
        `<button type="button" class="notes-micro-chip ${activeNotesTagFilter === "all" ? "active" : ""}" onclick="setSubjectNotesTagFilter('all')"><span>All Types</span><span class="micro-cnt">${tel.totalCount}</span></button>`,
        ...activeTagCounts.map(t =>
          `<button type="button" class="notes-micro-chip ${activeNotesTagFilter === t.key ? "active" : ""}" onclick="setSubjectNotesTagFilter('${t.key}')">${t.icon}<span>${t.label}</span><span class="micro-cnt">${t.cnt}</span></button>`
        )
      ].join("")
    : "";

  const topicChipsHtml = tel.topicCounts.length > 1
    ? `<button type="button" class="notes-micro-chip ${activeNotesTopicFilter === "all" ? "active" : ""}" onclick="setSubjectNotesTopicFilter('all')">All Topics</button>` +
      tel.topicCounts.map(tc => {
        const isAct = activeNotesTopicFilter.toLowerCase() === tc.topic.toLowerCase();
        return `<button type="button" class="notes-micro-chip ${isAct ? "active" : ""}" onclick="setSubjectNotesTopicFilter(decodeURIComponent('${encodeURIComponent(tc.topic)}'))"><span>${escapeHtmlText(tc.topic)}</span><span class="micro-cnt">${tc.count}</span></button>`;
      }).join("")
    : "";

  const hasSubFilters = Boolean(tagChipsHtml || topicChipsHtml);

  const cardsHtml = filtered.length > 0
    ? buildGroupedNotesStreamHtml(filtered, "topic")
    : `<div class="notes-ws-empty">
        <div class="notes-ws-empty-icon">${noteIconSvg}</div>
        <div class="notes-ws-empty-title">${tel.totalCount === 0 ? `No Notes in ${escapeHtmlText(subName)}` : "No Matching Notes"}</div>
        <div class="notes-ws-empty-sub">${tel.totalCount === 0 ? "Save rules, formulas, or question shortcuts—they auto-file by topic." : "Clear an active filter or try a different keyword."}</div>
        ${tel.totalCount === 0 ? `<button type="button" class="btn-notes-ws-new" style="margin-top:10px; height:34px; padding:0 14px;" onclick="openStandaloneNoteSheet(null, decodeURIComponent('${safeSubEnc}'), '')">+ Create First Note</button>` : ""}
      </div>`;

  return { tel, tagChipsHtml, topicChipsHtml, hasSubFilters, cardsHtml };
}

function buildSubjectNotesStageHtml(subName, stageTopBarHtml) {
  const { tel, tagChipsHtml, topicChipsHtml, hasSubFilters, cardsHtml } = compileSubjectNotesViewData(subName);
  const safeSubEnc = encodeURIComponent(subName);
  const searchSvg = getSearchIconSvg(15);
  const plusSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`;

  return `
    ${stageTopBarHtml}
    <div class="sub-notes-header">
      <div class="sub-notes-head-left">
        <div class="sub-notes-icon-box">${noteIconSvg}</div>
        <div class="sub-notes-title-stack">
          <h3 class="sub-notes-title">${escapeHtmlText(subName)} Notes</h3>
          <span class="sub-notes-sub" id="subjectNotesHeroSub">${tel.totalCount} ${tel.totalCount === 1 ? "Note" : "Notes"} · ${tel.ruleCount} Rules · ${tel.qNoteCount} Q-Linked</span>
        </div>
      </div>
      <div class="sub-notes-head-right">
        <div class="yt-filter-search-pill sub-notes-search-pill">
          ${searchSvg}
          <input type="text" id="inputSubNotesSearch" class="yt-filter-search-input" placeholder="Search notes..." value="${escapeHtmlText(activeNotesSearchQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="filterSubjectNotesSearch(this.value)" />
          <button type="button" id="btnSubNotesSearchClear" class="btn-yt-filter-clear" style="display:${activeNotesSearchQuery ? "inline-flex" : "none"};" onclick="clearSubjectNotesSearch()" title="Clear">✕</button>
        </div>
        <button type="button" class="btn-notes-ws-new" id="btnSubNotesNew" onclick="openStandaloneNoteSheet(null, decodeURIComponent('${safeSubEnc}'), activeNotesTopicFilter !== 'all' ? activeNotesTopicFilter : '')">${plusSvg}<span>New</span></button>
      </div>
    </div>
    <div class="sub-notes-subfilters ${!hasSubFilters ? "is-empty" : ""}" id="subjectNotesSubfilters">
      <div class="notes-ws-chip-row" id="subjectNotesTagChips">${tagChipsHtml}</div>
      <div class="notes-ws-chip-row" id="subjectNotesTopicChips">${topicChipsHtml}</div>
    </div>
    <div id="subjectNotesCardsHost">${cardsHtml}</div>
  `;
}

function syncSubjectNotesStageInPlace(subName) {
  const cardsHost = document.getElementById("subjectNotesCardsHost");
  if (!cardsHost) return false;

  const { tel, tagChipsHtml, topicChipsHtml, hasSubFilters, cardsHtml } = compileSubjectNotesViewData(subName);
  const heroSub = document.getElementById("subjectNotesHeroSub");
  const subfiltersEl = document.getElementById("subjectNotesSubfilters");
  const tagEl = document.getElementById("subjectNotesTagChips");
  const topicEl = document.getElementById("subjectNotesTopicChips");
  const clearBtn = document.getElementById("btnSubNotesSearchClear");

  if (heroSub) heroSub.innerText = `${tel.totalCount} ${tel.totalCount === 1 ? "Note" : "Notes"} · ${tel.ruleCount} Rules · ${tel.qNoteCount} Q-Linked`;
  if (tagEl) tagEl.innerHTML = tagChipsHtml;
  if (topicEl) topicEl.innerHTML = topicChipsHtml;
  if (subfiltersEl) subfiltersEl.classList.toggle("is-empty", !hasSubFilters);
  if (clearBtn) clearBtn.style.display = activeNotesSearchQuery ? "inline-flex" : "none";
  cardsHost.innerHTML = cardsHtml;

  // Keep compact utility Notes tile count in sync without rebuilding rail
  const utilNotesTile = document.getElementById("libUtilTileNotes");
  const utilNotesCount = document.getElementById("libUtilNotesCount");
  if (utilNotesCount) utilNotesCount.innerText = String(tel.totalCount);
  if (utilNotesTile) utilNotesTile.classList.toggle("is-muted", tel.totalCount === 0);

  return true;
}


window.setSubjectNotesTagFilter = function(tagKey) {
  activeNotesTagFilter = tagKey || "all";
  if (!syncSubjectNotesStageInPlace(activeSubject)) renderTopicSets();
};

window.setSubjectNotesTopicFilter = function(topicName) {
  activeNotesTopicFilter = topicName || "all";
  if (!syncSubjectNotesStageInPlace(activeSubject)) renderTopicSets();
};

window.filterSubjectNotesSearch = function(val) {
  activeNotesSearchQuery = String(val || "");
  if (!syncSubjectNotesStageInPlace(activeSubject)) renderTopicSets();
};

window.clearSubjectNotesSearch = function() {
  const inp = document.getElementById("inputSubNotesSearch");
  if (inp) {
    inp.value = "";
    inp.focus();
  }
  filterSubjectNotesSearch("");
};

// 📚 CROSS-SUBJECT MY NOTES MODAL (LAUNCHED FROM LIBRARY HUB)
window.openMyNotesModal = function(initialSubject = null) {
  if (initialSubject) {
    myNotesModalSubjectFilter = initialSubject;
  } else if (myNotesModalSubjectFilter !== "all" && myNotesModalSubjectFilter !== "__pinned__") {
    const hasStill = Array.from(userNotesRecordsMap.values()).some(
      r => (r.subject || "General Studies").trim().toLowerCase() === myNotesModalSubjectFilter.toLowerCase()
    );
    if (!hasStill) myNotesModalSubjectFilter = "all";
  }

  myNotesModalTopicFilter = "all";
  myNotesModalTagFilter = "all";
  myNotesModalSearchQuery = "";
  isNotesWsSearchOpen = false;
  syncNotesWsSearchBarDOM(false);

  closeAllOverlaysAndPopups();
  renderViewDOM("viewNotes");
  renderMyNotesWorkspace();

  history.pushState({ page: "notes-workspace", view: "viewNotes" }, "", "#viewNotes");
};

window.closeMyNotesModal = function(fromBackBtn = false) {
  isNotesWsSearchOpen = false;
  syncNotesWsSearchBarDOM(false);
  if (fromBackBtn && history.state?.page === "notes-workspace") {
    return history.back();
  }
  if (fromBackBtn) {
    switchView("viewLibrary", false);
  }
};

function syncNotesWsSearchBarDOM(isOpen) {
  const defBar = document.getElementById("notesWsDefaultBar");
  const searchBar = document.getElementById("notesWsSearchBar");
  const mobInp = document.getElementById("inputNotesWsSearchMob");
  if (defBar) defBar.style.display = isOpen ? "none" : "flex";
  if (searchBar) searchBar.style.display = isOpen ? "flex" : "none";
  if (mobInp) mobInp.value = myNotesModalSearchQuery;
}

window.toggleNotesWsSearch = function(openState) {
  const next = typeof openState === "boolean" ? openState : !isNotesWsSearchOpen;
  isNotesWsSearchOpen = next;
  if (!next) {
    myNotesModalSearchQuery = "";
    const deskInp = document.getElementById("inputNotesWsSearchDesk");
    if (deskInp) deskInp.value = "";
  }
  syncNotesWsSearchBarDOM(next);
  renderMyNotesWorkspace(true);
  if (next) {
    setTimeout(() => document.getElementById("inputNotesWsSearchMob")?.focus(), 40);
  }
};

window.openNewNoteFromWorkspace = function() {
  const prefillSub = (myNotesModalSubjectFilter !== "all" && myNotesModalSubjectFilter !== "__pinned__")
    ? myNotesModalSubjectFilter
    : "";
  const prefillTopic = myNotesModalTopicFilter !== "all" ? myNotesModalTopicFilter : "";
  openStandaloneNoteSheet(null, prefillSub, prefillTopic);
};

window.setMyNotesModalSubject = function(subKey) {
  const next = subKey || "all";
  if (myNotesModalSubjectFilter !== next) {
    myNotesModalSubjectFilter = next;
    myNotesModalTopicFilter = "all";
    myNotesModalTagFilter = "all";
  }
  renderMyNotesWorkspace(true);
  const listEl = document.getElementById("notesWsListScroll");
  if (listEl) listEl.scrollTop = 0;
  document.querySelector("#notesWsMobSubRow .notes-sub-tab.active")?.scrollIntoView({
    behavior: "smooth",
    inline: "center",
    block: "nearest"
  });
};


window.setMyNotesModalTopic = function(topicKey) {
  myNotesModalTopicFilter = topicKey || "all";
  renderMyNotesWorkspace(true);
};

window.setMyNotesModalTag = function(tagKey) {
  myNotesModalTagFilter = tagKey || "all";
  renderMyNotesWorkspace(true);
};

window.filterMyNotesModalSearch = function(val) {
  myNotesModalSearchQuery = String(val || "");
  const mobInp = document.getElementById("inputNotesWsSearchMob");
  const deskInp = document.getElementById("inputNotesWsSearchDesk");
  if (mobInp && mobInp !== document.activeElement) mobInp.value = myNotesModalSearchQuery;
  if (deskInp && deskInp !== document.activeElement) deskInp.value = myNotesModalSearchQuery;
  const clearDesk = document.getElementById("btnNotesWsDeskClear");
  if (clearDesk) clearDesk.style.display = myNotesModalSearchQuery.trim() ? "inline-flex" : "none";
  renderMyNotesWorkspace(true);
};

window.clearNotesWsDeskSearch = function() {
  myNotesModalSearchQuery = "";
  const deskInp = document.getElementById("inputNotesWsSearchDesk");
  if (deskInp) {
    deskInp.value = "";
    deskInp.focus();
  }
  filterMyNotesModalSearch("");
};

function renderMyNotesWorkspace(preserveSearchFocus = false) {
  const container = document.getElementById("notesWorkspaceContainer");
  if (!container) return;

  const allRecords = Array.from(userNotesRecordsMap.values()).sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
    return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
  });

  const pinnedTotal = allRecords.filter(r => r.is_pinned).length;
  const subjectCountsMap = new Map();
  allRecords.forEach(r => {
    const s = (r.subject || "General Studies").trim();
    subjectCountsMap.set(s, (subjectCountsMap.get(s) || 0) + 1);
  });
  const subjectList = Array.from(subjectCountsMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" }));

  // Keep selected subject valid if its last note was deleted
  if (
    myNotesModalSubjectFilter !== "all" &&
    myNotesModalSubjectFilter !== "__pinned__" &&
    !subjectList.some(([s]) => s.toLowerCase() === myNotesModalSubjectFilter.toLowerCase())
  ) {
    myNotesModalSubjectFilter = "all";
    myNotesModalTopicFilter = "all";
  }

  const subEl = document.getElementById("notesWsSubtitle");
  if (subEl) {
    subEl.innerText = `${allRecords.length} ${allRecords.length === 1 ? "Note" : "Notes"} • ${subjectList.length} ${subjectList.length === 1 ? "Subject" : "Subjects"}`;
  }

  // 1. Scope by Subject / Pinned
  const subjectScoped = allRecords.filter(r => {
    if (myNotesModalSubjectFilter === "all") return true;
    if (myNotesModalSubjectFilter === "__pinned__") return Boolean(r.is_pinned);
    return (r.subject || "General Studies").trim().toLowerCase() === myNotesModalSubjectFilter.toLowerCase();
  });

  // 2. Topic chips (only when a specific subject has > 1 topic)
  const isSpecificSubject = myNotesModalSubjectFilter !== "all" && myNotesModalSubjectFilter !== "__pinned__";
  const topicCountsMap = new Map();
  if (isSpecificSubject) {
    subjectScoped.forEach(r => {
      const t = (r.topic || "General Notes").trim();
      topicCountsMap.set(t, (topicCountsMap.get(t) || 0) + 1);
    });
  }
  const topicList = Array.from(topicCountsMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" }));
  if (
    myNotesModalTopicFilter !== "all" &&
    !topicList.some(([t]) => t.toLowerCase() === myNotesModalTopicFilter.toLowerCase())
  ) {
    myNotesModalTopicFilter = "all";
  }

  // 3. Apply Topic + Tag + Search filters
  const q = myNotesModalSearchQuery.trim().toLowerCase();
  const filtered = subjectScoped.filter(r => {
    const matchTopic = !isSpecificSubject || myNotesModalTopicFilter === "all" || (r.topic || "General Notes").trim().toLowerCase() === myNotesModalTopicFilter.toLowerCase();
    const matchTag = myNotesModalTagFilter === "all" || r.tag === myNotesModalTagFilter;
    const hay = `${r.title} ${r.note_text} ${r.subject} ${r.topic} ${r.test_title} ${r.question_preview}`.toLowerCase();
    const matchSearch = !q || hay.includes(q);
    return matchTopic && matchTag && matchSearch;
  });

  // 4. Desktop Left Rail HTML
  const railHtml = `
    <div class="notes-ws-rail-section">
      <button type="button" class="notes-rail-item ${myNotesModalSubjectFilter === "all" ? "active" : ""}" onclick="setMyNotesModalSubject('all')">
        <span class="notes-rail-left">
          <span class="notes-rail-icon">${noteIconSvg}</span>
          <span class="notes-rail-name">All Notes</span>
        </span>
        <span class="notes-rail-count">${allRecords.length}</span>
      </button>
      <button type="button" class="notes-rail-item ${myNotesModalSubjectFilter === "__pinned__" ? "active" : ""}" onclick="setMyNotesModalSubject('__pinned__')">
        <span class="notes-rail-left">
          <span class="notes-rail-icon">${pinnedTotal > 0 ? getPinnedRedSvg(13, 1.3) : getPinOutlineSvg(13, false)}</span>
          <span class="notes-rail-name">Pinned</span>
        </span>
        <span class="notes-rail-count">${pinnedTotal}</span>
      </button>
    </div>
    ${subjectList.length > 0 ? `
      <div class="notes-ws-rail-divider">SUBJECTS (${subjectList.length})</div>
      <div class="notes-ws-rail-list">
        ${subjectList.map(([subName, cnt]) => {
          const isAct = myNotesModalSubjectFilter.toLowerCase() === subName.toLowerCase();
          const mono = subName.replace(/[^a-zA-Z0-9]/g, "").substring(0, 2).toUpperCase() || "GS";
          return `
            <button type="button" class="notes-rail-item ${isAct ? "active" : ""}" onclick="setMyNotesModalSubject(decodeURIComponent('${encodeURIComponent(subName)}'))">
              <span class="notes-rail-left">
                <span class="notes-rail-mono">${mono}</span>
                <span class="notes-rail-name">${escapeHtmlText(subName)}</span>
              </span>
              <span class="notes-rail-count">${cnt}</span>
            </button>
          `;
        }).join("")}
      </div>
    ` : ""}
  `;

    // 5. Mobile Horizontal Underline Subject Tabs (Level 1 Navigation)
  const mobSubChipsHtml = [
    `<button type="button" class="notes-sub-tab ${myNotesModalSubjectFilter === "all" ? "active" : ""}" onclick="setMyNotesModalSubject('all')"><span>All</span><span class="notes-tab-count">${allRecords.length}</span></button>`,
    pinnedTotal > 0
      ? `<button type="button" class="notes-sub-tab ${myNotesModalSubjectFilter === "__pinned__" ? "active" : ""}" onclick="setMyNotesModalSubject('__pinned__')">${getPinnedRedSvg(10, 1.3)}<span>Pinned</span><span class="notes-tab-count">${pinnedTotal}</span></button>`
      : "",
    ...subjectList.map(([subName, cnt]) => {
      const isAct = myNotesModalSubjectFilter.toLowerCase() === subName.toLowerCase();
      return `<button type="button" class="notes-sub-tab ${isAct ? "active" : ""}" onclick="setMyNotesModalSubject(decodeURIComponent('${encodeURIComponent(subName)}'))"><span>${escapeHtmlText(subName)}</span><span class="notes-tab-count">${cnt}</span></button>`;
    })
  ].filter(Boolean).join("");

  // 6. Smart Tag Chips (Only render tags that have > 0 notes; auto-hide row if none tagged)
  const activeTagCounts = NOTE_TAGS
    .map(t => ({ ...t, cnt: subjectScoped.filter(r => r.tag === t.key).length }))
    .filter(t => t.cnt > 0 || myNotesModalTagFilter === t.key);

  const tagChipsHtml = activeTagCounts.length > 0
    ? [
        `<button type="button" class="notes-micro-chip ${myNotesModalTagFilter === "all" ? "active" : ""}" onclick="setMyNotesModalTag('all')"><span>All Types</span><span class="micro-cnt">${subjectScoped.length}</span></button>`,
        ...activeTagCounts.map(t =>
          `<button type="button" class="notes-micro-chip ${myNotesModalTagFilter === t.key ? "active" : ""}" onclick="setMyNotesModalTag('${t.key}')">${t.icon}<span>${t.label}</span><span class="micro-cnt">${t.cnt}</span></button>`
        )
      ].join("")
    : "";

  // 7. Topic Chips (only when a specific subject has > 1 topic)
  const topicChipsHtml = (isSpecificSubject && topicList.length > 1)
    ? `<div class="notes-ws-chip-row notes-ws-topic-row">
        <button type="button" class="notes-micro-chip ${myNotesModalTopicFilter === "all" ? "active" : ""}" onclick="setMyNotesModalTopic('all')">All Topics</button>
        ${topicList.map(([tName, cnt]) => {
          const isAct = myNotesModalTopicFilter.toLowerCase() === tName.toLowerCase();
          return `<button type="button" class="notes-micro-chip ${isAct ? "active" : ""}" onclick="setMyNotesModalTopic(decodeURIComponent('${encodeURIComponent(tName)}'))"><span>${escapeHtmlText(tName)}</span><span class="micro-cnt">${cnt}</span></button>`;
        }).join("")}
      </div>`
    : "";

  const hasSubFilters = Boolean(tagChipsHtml || topicChipsHtml);

  // 8. Grouped Notes List HTML
  const groupMode = isSpecificSubject ? "topic" : "subject";
  const stageHeading = myNotesModalSubjectFilter === "all"
    ? "All Notes"
    : (myNotesModalSubjectFilter === "__pinned__" ? "Pinned Notes" : myNotesModalSubjectFilter);

  const listHtml = filtered.length > 0
    ? buildGroupedNotesStreamHtml(filtered, groupMode)
    : `<div class="notes-ws-empty">
        <div class="notes-ws-empty-icon">${noteIconSvg}</div>
        <div class="notes-ws-empty-title">${allRecords.length === 0 ? "Notebook Empty" : "No Matching Notes"}</div>
        <div class="notes-ws-empty-sub">${allRecords.length === 0 ? "Save rules, formulas, or question shortcuts—they auto-file by subject and topic." : "Clear an active filter or try a different keyword."}</div>
        ${allRecords.length === 0 ? `<button type="button" class="btn-notes-ws-new" style="margin-top:10px; height:34px; padding:0 14px;" onclick="openNewNoteFromWorkspace()">+ Create First Note</button>` : ""}
      </div>`;

  // In-place fast update when typing in search or clicking filters (zero flicker, preserves focus)
  if (preserveSearchFocus && document.getElementById("notesWsListScroll")) {
    const railEl = document.getElementById("notesWsRail");
    if (railEl) railEl.innerHTML = railHtml;
    const headingEl = document.getElementById("notesWsStageTitle");
    if (headingEl) headingEl.innerText = stageHeading;
    const countEl = document.getElementById("notesWsStageCount");
    if (countEl) countEl.innerText = `${filtered.length} ${filtered.length === 1 ? "Note" : "Notes"}`;
    const mobSubRow = document.getElementById("notesWsMobSubRow");
    if (mobSubRow) mobSubRow.innerHTML = mobSubChipsHtml;
    const tagRow = document.getElementById("notesWsTagRow");
    if (tagRow) tagRow.innerHTML = tagChipsHtml;
    const topicHost = document.getElementById("notesWsTopicHost");
    if (topicHost) topicHost.innerHTML = topicChipsHtml;
    const subfiltersEl = document.getElementById("notesWsSubfilters");
    if (subfiltersEl) subfiltersEl.classList.toggle("is-empty", !hasSubFilters);
    const dockEl = document.getElementById("notesWsFiltersDock");
    if (dockEl) dockEl.classList.toggle("is-subfilters-empty", !hasSubFilters);
    const listScroll = document.getElementById("notesWsListScroll");
    if (listScroll) listScroll.innerHTML = listHtml;
    return;
  }

  container.innerHTML = `
    <div class="notes-ws-layout">
      <aside class="notes-ws-rail hide-on-mobile" id="notesWsRail">${railHtml}</aside>
      <section class="notes-ws-stage">
        <div class="notes-ws-stage-head hide-on-mobile">
          <div class="notes-ws-stage-title-wrap">
            <h3 class="notes-ws-stage-title" id="notesWsStageTitle">${escapeHtmlText(stageHeading)}</h3>
            <span class="notes-ws-stage-count" id="notesWsStageCount">${filtered.length} ${filtered.length === 1 ? "Note" : "Notes"}</span>
          </div>
          <div class="yt-filter-search-pill notes-ws-desk-search">
            ${getSearchIconSvg(15)}
            <input type="text" id="inputNotesWsSearchDesk" class="yt-filter-search-input" placeholder="Search rules, tricks, topics..." value="${escapeHtmlText(myNotesModalSearchQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="filterMyNotesModalSearch(this.value)" />
            <button type="button" class="btn-yt-filter-clear" id="btnNotesWsDeskClear" style="display:${myNotesModalSearchQuery.trim() ? "inline-flex" : "none"};" onclick="clearNotesWsDeskSearch()" title="Clear">✕</button>
          </div>
        </div>

        <div class="notes-ws-filters-dock ${!hasSubFilters ? "is-subfilters-empty" : ""}" id="notesWsFiltersDock">
          <div class="notes-ws-sub-tabs hide-on-desktop" id="notesWsMobSubRow">${mobSubChipsHtml}</div>
          <div class="notes-ws-subfilters ${!hasSubFilters ? "is-empty" : ""}" id="notesWsSubfilters">
            <div class="notes-ws-chip-row" id="notesWsTagRow">${tagChipsHtml}</div>
            <div id="notesWsTopicHost">${topicChipsHtml}</div>
          </div>
        </div>

        <div class="notes-ws-list-scroll" id="notesWsListScroll">${listHtml}</div>
      </section>
    </div>
  `;
}



window.togglePinNoteById = async function(encodedId) {
  const qIdStr = decodeURIComponent(encodedId || "");
  const rec = userNotesRecordsMap.get(qIdStr);
  if (!rec) return;

  rec.is_pinned = !rec.is_pinned;
  rec.updated_at = new Date().toISOString();
  userNotesRecordsMap.set(qIdStr, rec);
  persistQuestionNotesCache();
  refreshVisibleNotesSurfaces();
  showSelectionToast(rec.is_pinned ? "📌 Note pinned to top" : "Note unpinned");

  const roll = currentCandidate?.roll_number;
  if (!roll) return;
  queuePendingNoteOp(roll, qIdStr, { action: "upsert", ...rec });
  try {
    await upsertNoteRecordToCloud(roll, rec);
    clearPendingNoteOp(roll, qIdStr);
  } catch (err) {
    console.error("Note pin sync failed:", err);
  }
};

window.viewNoteQuestion = async function(encodedId) {
  const qIdStr = decodeURIComponent(encodedId || "");
  const rec = userNotesRecordsMap.get(qIdStr);
  if (!rec || rec.note_type === "standalone") return;

  closeMyNotesModal();
  switchView("viewPractice", true);
  const tEl = document.getElementById("practiceSetTitle");
  const subEl = document.getElementById("practiceMetaSub");
  const container = document.getElementById("practiceContainer");
  if (tEl) tEl.innerText = rec.test_title || "Noted Question";
  if (subEl) subEl.innerText = `${rec.subject || "General"} • Note Reference`;
  if (container) container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13px; font-weight:700;">Loading linked question...</div>`;

  try {
    let row = _questionHydrationCache.get(qIdStr);
    if (!row) {
      const { data, error } = await supabaseClient
        .from("questions")
        .select("id, content, options, correct_answer, explanation")
        .eq("id", qIdStr)
        .maybeSingle();
      if (error || !data) throw new Error("Linked question not found in question bank.");
      row = data;
      _questionHydrationCache.set(qIdStr, row);
    }

    const opts = parseQuestionOptions(row.options);
    currentPracticeContext = { type: "verify_note", question_id: qIdStr };
    practiceQuestions = [{
      qNum: Number(rec.question_number) || 1,
      id: String(row.id),
      subject: rec.subject || "General Studies",
      topic: rec.topic || "",
      testId: rec.test_id || "",
      testTitle: rec.test_title || "",
      content: row.content,
      options: opts,
      correctAnswer: getNormalizedCorrectAnswerId(row.correct_answer, opts),
      explanation: row.explanation
    }];
    window.setPracticeMode("read");
  } catch (err) {
    if (container) container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--danger-dark); font-size:13px; font-weight:700;">⚠️ ${escapeHtmlText(err.message)}</div>`;
  }
};

// 🎙️ MODULAR VOICE-TO-NOTE ENGINE (Option 2 Native Live STT + Option 1 AI Plug-in Ready)
// 🎙️ HYBRID VOICE-TO-NOTE ENGINE (Primary: Gemini Transcribe 1 Smart Mode | Fallback: Native Live STT)
const noteVoiceEngine = {
  recognition: null,
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  isRecording: false,
  isProcessing: false,
  _activeMode: null, // "ai" | "native"
  _discardOnStop: false,
  _autoStopTimer: null,
  _tickTimer: null,
  _recordStartMs: 0,
  _aiFallbackUntil: 0,
  lang: appStorage.get("note_voice_lang", "auto"), // "auto" | "en-IN" | "hi-IN"
  maxLen: 500,

  isAISupported() {
    return Boolean(
      navigator.onLine &&
      navigator.mediaDevices?.getUserMedia &&
      typeof window.MediaRecorder !== "undefined"
    );
  },

  isNativeSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  },

  isSupported() {
    return this.isAISupported() || this.isNativeSupported();
  },

  getLangBadgeLabel() {
    if (this.lang === "en-IN") return "EN";
    if (this.lang === "hi-IN") return "HI";
    return "AUTO";
  },

  toggleLang() {
    const order = ["auto", "en-IN", "hi-IN"];
    const nextIdx = (order.indexOf(this.lang) + 1) % order.length;
    this.lang = order[nextIdx];
    appStorage.set("note_voice_lang", this.lang);

    const langBtn = document.getElementById("btnNoteVoiceLang");
    if (langBtn) langBtn.innerText = this.getLangBadgeLabel();

    if (this.isRecording && this._activeMode === "native") {
      this.stop(true);
      setTimeout(() => this.startNative(), 120);
    }
  },

  toggle() {
    if (this.isProcessing) return;
    if (this.isRecording) this.stop(false);
    else this.start();
  },

  async start() {
    if (this.isRecording || this.isProcessing) return;
    const ta = document.getElementById("inputQuestionNoteText");
    if (ta && window.innerWidth <= 768) ta.blur();

    const useAI = this.isAISupported() && Date.now() >= (this._aiFallbackUntil || 0);
    if (useAI) {
      await this.startAI();
    } else if (this.isNativeSupported()) {
      this.startNative();
    } else if (this.isAISupported()) {
      await this.startAI();
    } else {
      showSelectionToast("Voice input not supported in this browser");
    }
  },

  async startAI() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus"
      ];
      const chosenMime = preferredTypes.find(t => MediaRecorder.isTypeSupported?.(t)) || "";
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      this.mediaStream = stream;
      this.mediaRecorder = recorder;
      this.audioChunks = [];
      this._discardOnStop = false;
      this._activeMode = "ai";
      this._recordStartMs = Date.now();
      this.isRecording = true;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.audioChunks.push(e.data);
      };

      recorder.onstop = async () => {
        const shouldDiscard = this._discardOnStop;
        const chunks = this.audioChunks;
        const mime = recorder.mimeType || chosenMime || "audio/webm";
        this.releaseMediaResources();

        if (shouldDiscard || !chunks.length) {
          this.syncUI("");
          return;
        }
        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 600) {
          this.syncUI("");
          return showSelectionToast("🎙️ Recording too short — hold & speak clearly");
        }
        await this.transcribeBlobWithGemini(blob, mime);
      };

      recorder.start();
      this.syncUI("Recording... Tap button again to finish");

      clearInterval(this._tickTimer);
      this._tickTimer = setInterval(() => {
        if (!this.isRecording || this._activeMode !== "ai") return;
        const secs = Math.floor((Date.now() - this._recordStartMs) / 1000);
        const mm = Math.floor(secs / 60);
        const ss = String(secs % 60).padStart(2, "0");
        this.syncUI(`Recording ${mm}:${ss} • Tap to transcribe`);
      }, 500);

      clearTimeout(this._autoStopTimer);
      this._autoStopTimer = setTimeout(() => {
        if (this.isRecording && this._activeMode === "ai") {
          this.stop(false);
        }
      }, 45000);
    } catch (err) {
      this.releaseMediaResources();
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        showSelectionToast("⚠️ Microphone permission denied");
      } else if (this.isNativeSupported()) {
        this.startNative();
      } else {
        showSelectionToast("⚠️ Could not access microphone");
      }
      this.syncUI("");
    }
  },

  blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = String(reader.result || "");
        const commaIdx = dataUrl.indexOf(",");
        resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : "");
      };
      reader.onerror = () => reject(new Error("Audio read failed"));
      reader.readAsDataURL(blob);
    });
  },

  async transcribeBlobWithGemini(blob, mimeType) {
    this.isProcessing = true;
    this.syncUI("Transcribing with AI...");
    try {
      const audioBase64 = await this.blobToBase64(blob);
      const contextTerms = [activeNoteTarget?.subject, activeNoteTarget?.topic].filter(Boolean);

      const { data, error } = await supabaseClient.functions.invoke("transcribe-note", {
        body: {
          audioBase64,
          mimeType,
          langMode: this.lang,
          contextTerms
        }
      });

      if (error) throw error;
      const text = String(data?.text || "").trim();
      if (!text) {
        showSelectionToast("No speech detected");
      } else {
        this.insertTranscript(text);
      }
    } catch (err) {
      console.warn("AI transcription fallback:", err);
      if (this.isNativeSupported()) {
        this._aiFallbackUntil = Date.now() + 5 * 60 * 1000;
        showSelectionToast("⚠️ AI voice unavailable — switched to device mic. Tap Speak again.");
      } else {
        showSelectionToast("⚠️ AI voice unavailable — try again shortly");
      }
    } finally {
      this.isProcessing = false;
      this.syncUI("");
    }
  },

  startNative() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return showSelectionToast("Voice input not supported in this browser");

    const rec = new SpeechRec();
    rec.lang = this.lang === "hi-IN" ? "hi-IN" : "en-IN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    this._activeMode = "native";

    rec.onstart = () => {
      this.isRecording = true;
      this.syncUI("");
      clearTimeout(this._autoStopTimer);
      this._autoStopTimer = setTimeout(() => {
        if (this.isRecording) {
          this.stop(false);
          showSelectionToast("🎙️ Voice capture paused (45s limit)");
        }
      }, 45000);
    };

    rec.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) finalChunk += transcript;
        else interimChunk += transcript;
      }
      if (finalChunk.trim()) this.insertTranscript(finalChunk);
      this.syncUI(interimChunk.trim());
    };

    rec.onerror = (event) => {
      if (event.error === "no-speech") return;
      this.isRecording = false;
      this._activeMode = null;
      this.syncUI("");
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        showSelectionToast("⚠️ Microphone permission denied");
      }
    };

    rec.onend = () => {
      if (this.isRecording && this._activeMode === "native") {
        try { rec.start(); } catch (e) { this.isRecording = false; this._activeMode = null; this.syncUI(""); }
      } else {
        this.syncUI("");
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch (e) {
      this.isRecording = false;
      this._activeMode = null;
      this.syncUI("");
    }
  },

  releaseMediaResources() {
    clearInterval(this._tickTimer);
    clearTimeout(this._autoStopTimer);
    this._tickTimer = null;
    this._autoStopTimer = null;
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
      this.mediaStream = null;
    }
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.isRecording = false;
    this._activeMode = null;
  },

  stop(silent = false) {
    clearTimeout(this._autoStopTimer);
    clearInterval(this._tickTimer);

    if (this._activeMode === "ai" && this.mediaRecorder) {
      this._discardOnStop = Boolean(silent);
      this.isRecording = false;
      try {
        if (this.mediaRecorder.state !== "inactive") this.mediaRecorder.stop();
        else this.releaseMediaResources();
      } catch (e) {
        this.releaseMediaResources();
      }
      if (silent) this.syncUI("");
      return;
    }

    this.isRecording = false;
    this._activeMode = null;
    if (this.recognition) {
      try { this.recognition.stop(); } catch (e) {}
      this.recognition = null;
    }
    if (!silent) this.syncUI("");
  },

  insertTranscript(rawSpoken) {
    const ta = document.getElementById("inputQuestionNoteText");
    const counter = document.getElementById("noteCharCounter");
    if (!ta) return;

    const clean = String(rawSpoken || "").replace(/\s+/g, " ").trim();
    if (!clean) return;

    const start = typeof ta.selectionStart === "number" ? ta.selectionStart : ta.value.length;
    const end = typeof ta.selectionEnd === "number" ? ta.selectionEnd : ta.value.length;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);

    const needsLeadingSpace = before.length > 0 && !/[\s(\n]$/.test(before);
    const shouldCap = before.trim().length === 0 || /[.!?\n]\s*$/.test(before);
    const formatted = shouldCap ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
    const insertion = (needsLeadingSpace ? " " : "") + formatted;

    const remainingSpace = Math.max(0, this.maxLen - (before.length + after.length));
    if (remainingSpace === 0) return;

    const clipped = insertion.slice(0, remainingSpace);
    ta.value = before + clipped + after;
    const nextPos = before.length + clipped.length;
    try { ta.setSelectionRange(nextPos, nextPos); } catch (e) {}
    if (counter) counter.innerText = `${ta.value.length} / ${this.maxLen}`;
    ta.dispatchEvent(new Event("input"));
  },

  syncUI(statusText = "") {
    const micBtn = document.getElementById("btnNoteVoiceMic");
    const ta = document.getElementById("inputQuestionNoteText");
    const interimEl = document.getElementById("noteInterimStrip");
    const micIconSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>`;

    if (micBtn) {
      micBtn.classList.toggle("is-recording", this.isRecording);
      micBtn.classList.toggle("is-processing", this.isProcessing);
      micBtn.disabled = this.isProcessing;

      if (this.isProcessing) {
        micBtn.title = "Transcribing audio...";
        micBtn.innerHTML = `<span class="btn-micro-spinner"></span><span>Processing</span>`;
      } else if (this.isRecording) {
        micBtn.title = "Stop & Transcribe";
        micBtn.innerHTML = `<span class="voice-wave-bars"><span></span><span></span><span></span></span><span>Stop</span>`;
      } else {
        micBtn.title = "Speak Note (AI Voice-to-Text)";
        micBtn.innerHTML = `${micIconSvg}<span>Speak</span>`;
      }
    }

    const activeVisual = this.isRecording || this.isProcessing;
    if (ta) ta.classList.toggle("is-listening", activeVisual);
    document.getElementById("noteUnifiedCanvas")?.classList.toggle("is-listening", activeVisual);

    if (interimEl) {
      if (activeVisual && statusText) {
        interimEl.textContent = `🎙️ ${statusText}`;
        interimEl.classList.add("active");
      } else {
        interimEl.textContent = "";
        interimEl.classList.remove("active");
      }
    }
  }
};


window.toggleNoteVoiceDictation = () => noteVoiceEngine.toggle();
window.toggleNoteVoiceLanguage = () => noteVoiceEngine.toggleLang();

window.selectEditorNoteTag = function(tagKey) {
  if (!activeNoteTarget) return;
  activeNoteTarget.tag = activeNoteTarget.tag === tagKey ? "" : tagKey;
  document.querySelectorAll("#noteTagSelector .btn-note-tag-opt").forEach(btn => {
    btn.classList.toggle("selected", btn.getAttribute("data-tag") === activeNoteTarget.tag);
  });
};

window.toggleEditorNotePin = function() {
  if (!activeNoteTarget) return;
  activeNoteTarget.is_pinned = !activeNoteTarget.is_pinned;
  const btn = document.getElementById("btnEditorNotePin");
  if (btn) {
    const pinned = activeNoteTarget.is_pinned;
    btn.classList.toggle("active", pinned);
    btn.innerHTML = pinned ? getPinnedRedSvg(13, 1.3) : getPinOutlineSvg(13, false);
    btn.title = pinned ? "Unpin Note" : "Pin Note to Top";
    btn.setAttribute("aria-label", pinned ? "Unpin Note" : "Pin Note to Top");
    btn.classList.remove("pin-just-toggled");
    void btn.offsetWidth;
    btn.classList.add("pin-just-toggled");
    setTimeout(() => btn.classList.remove("pin-just-toggled"), 320);
  }
};

function getNoteTopicsForSubject(subName) {
  const cleanSub = String(subName || "General Studies").trim().toLowerCase();
  const topicSet = new Set();

    (catalogBySubjectMap.get(cleanSub) || []).forEach(r => {
    const t = (r.topic || "").trim();
    if (t) topicSet.add(t);
  });


  userNotesRecordsMap.forEach(rec => {
    if ((rec.subject || "General Studies").trim().toLowerCase() === cleanSub) {
      const t = (rec.topic || "").trim();
      if (t) topicSet.add(t);
    }
  });

  const sorted = Array.from(topicSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
  if (!sorted.some(t => t.toLowerCase() === "general notes")) {
    sorted.unshift("General Notes");
  }
  return sorted;
}

window.toggleNoteMetaPicker = function(forceState) {
  const panel = document.getElementById("noteMetaPickerPanel");
  const trigger = document.getElementById("btnNoteMetaPicker");
  if (!panel || !trigger) return;
  const nextOpen = typeof forceState === "boolean" ? forceState : !panel.classList.contains("open");
  panel.classList.toggle("open", nextOpen);
  trigger.classList.toggle("open", nextOpen);
};

window.selectNoteEditorSubject = function(encodedSub) {
  if (!activeNoteTarget) return;
  const subName = decodeURIComponent(encodedSub || "");
  if (!subName) return;

  activeNoteTarget.subject = subName;
  const subLabel = document.getElementById("notePickerSubjectLabel");
  if (subLabel) subLabel.textContent = subName;

  document.querySelectorAll("#notePickerSubjectsWrap .btn-note-pick-chip").forEach(btn => {
    btn.classList.toggle("selected", btn.getAttribute("data-sub") === subName);
  });

  const topics = getNoteTopicsForSubject(subName);
  const currentTopic = (activeNoteTarget.topic || "").trim();
  if (!currentTopic || !topics.some(t => t.toLowerCase() === currentTopic.toLowerCase())) {
    activeNoteTarget.topic = topics[0] || "General Notes";
  }

  const topicLabel = document.getElementById("notePickerTopicLabel");
  if (topicLabel) topicLabel.textContent = activeNoteTarget.topic;
  const topicInput = document.getElementById("inputStandaloneNoteTopic");
  if (topicInput) topicInput.value = activeNoteTarget.topic;

  const topicsWrap = document.getElementById("notePickerTopicsWrap");
  if (topicsWrap) {
    topicsWrap.innerHTML = topics.map(t =>
      `<button type="button" class="btn-note-pick-chip ${t.toLowerCase() === activeNoteTarget.topic.toLowerCase() ? "selected" : ""}" data-topic="${escapeHtmlText(t)}" onclick="selectNoteEditorTopic('${encodeURIComponent(t)}')">${escapeHtmlText(t)}</button>`
    ).join("");
  }
};

window.selectNoteEditorTopic = function(encodedTopic) {
  if (!activeNoteTarget) return;
  const topicName = decodeURIComponent(encodedTopic || "").trim() || "General Notes";
  activeNoteTarget.topic = topicName;

  const topicLabel = document.getElementById("notePickerTopicLabel");
  if (topicLabel) topicLabel.textContent = topicName;
  const topicInput = document.getElementById("inputStandaloneNoteTopic");
  if (topicInput) topicInput.value = topicName;

  document.querySelectorAll("#notePickerTopicsWrap .btn-note-pick-chip").forEach(btn => {
    btn.classList.toggle("selected", (btn.getAttribute("data-topic") || "").toLowerCase() === topicName.toLowerCase());
  });
  toggleNoteMetaPicker(false);
};

window.onCustomNoteTopicInput = function(val) {
  if (!activeNoteTarget) return;
  const cleaned = String(val || "").trim();
  activeNoteTarget.topic = cleaned || "General Notes";
  const topicLabel = document.getElementById("notePickerTopicLabel");
  if (topicLabel) topicLabel.textContent = activeNoteTarget.topic;

  document.querySelectorAll("#notePickerTopicsWrap .btn-note-pick-chip").forEach(btn => {
    btn.classList.toggle("selected", (btn.getAttribute("data-topic") || "").toLowerCase() === activeNoteTarget.topic.toLowerCase());
  });
};

function renderUnifiedNoteEditorSheet(config) {
  noteVoiceEngine.stop(true);
  const isStandalone = config.note_type === "standalone";
  const qIdStr = String(config.question_id);
  const MAX_LEN = isStandalone ? 1000 : 500;
  noteVoiceEngine.maxLen = MAX_LEN;

  const initialSub = (config.subject || activeSubject || "General Studies").trim();
  const initialTopic = (config.topic || (isStandalone ? "General Notes" : "Question Notes")).trim();

  activeNoteTarget = {
    ...config,
    question_id: qIdStr,
    subject: initialSub,
    topic: initialTopic,
    tag: config.tag || "",
    is_pinned: Boolean(config.is_pinned)
  };

  const { overlay, sheet } = openBottomSheetDrawer("questionNoteBottomSheetOverlay", "questionNoteBottomSheet", closeQuestionNoteSheet);

  const micIconSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>`;
  const trashSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;
  const saveCheckSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  const chevronSvg = `<svg class="note-picker-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

  const voiceDockHtml = noteVoiceEngine.isSupported()
    ? `<div class="note-voice-dock">
         <button type="button" id="btnNoteVoiceLang" class="btn-note-voice-lang" onclick="toggleNoteVoiceLanguage()" title="Dictation Mode: Auto (EN+HI) / EN / HI">${noteVoiceEngine.getLangBadgeLabel()}</button>
         <button type="button" id="btnNoteVoiceMic" class="btn-note-mic" onclick="toggleNoteVoiceDictation()" title="Speak Note (Voice-to-Text)">${micIconSvg}<span>Speak</span></button>
       </div>`
    : "";

  let contextSectionHtml = "";
  if (isStandalone) {
    const subjects = getSortedCatalogSubjects();
    if (!subjects.some(s => s.toLowerCase() === initialSub.toLowerCase())) {
      subjects.unshift(initialSub);
    }
    const topics = getNoteTopicsForSubject(initialSub);
    contextSectionHtml = `
      <button type="button" id="btnNoteMetaPicker" class="note-picker-trigger" onclick="toggleNoteMetaPicker()">
        <span class="note-picker-crumb">
          <span id="notePickerSubjectLabel" class="note-picker-sub-badge">${escapeHtmlText(initialSub)}</span>
          <span class="note-picker-sep">›</span>
          <span id="notePickerTopicLabel" class="note-picker-topic-text">${escapeHtmlText(initialTopic)}</span>
        </span>
        ${chevronSvg}
      </button>
      <div id="noteMetaPickerPanel" class="note-picker-panel">
        <div>
          <span class="note-picker-sec-label">Subject</span>
          <div id="notePickerSubjectsWrap" class="note-picker-chips-wrap">
            ${subjects.map(s => `<button type="button" class="btn-note-pick-chip ${s.toLowerCase() === initialSub.toLowerCase() ? "selected" : ""}" data-sub="${escapeHtmlText(s)}" onclick="selectNoteEditorSubject('${encodeURIComponent(s)}')">${escapeHtmlText(s)}</button>`).join("")}
          </div>
        </div>
        <div>
          <span class="note-picker-sec-label">Sub-Topic</span>
          <div id="notePickerTopicsWrap" class="note-picker-chips-wrap">
            ${topics.map(t => `<button type="button" class="btn-note-pick-chip ${t.toLowerCase() === initialTopic.toLowerCase() ? "selected" : ""}" data-topic="${escapeHtmlText(t)}" onclick="selectNoteEditorTopic('${encodeURIComponent(t)}')">${escapeHtmlText(t)}</button>`).join("")}
          </div>
          <div class="note-picker-custom-row">
            <input type="text" id="inputStandaloneNoteTopic" class="note-picker-topic-input" placeholder="Or type a custom topic..." value="${escapeHtmlText(initialTopic)}" oninput="onCustomNoteTopicInput(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();toggleNoteMetaPicker(false);}" />
            <button type="button" class="btn-note-picker-done" onclick="toggleNoteMetaPicker(false)">Done</button>
          </div>
        </div>
      </div>
    `;
  } else {
    const snippet = config.snippet || config.question_preview || "";
    contextSectionHtml = `<div class="flag-gps-preview" title="${escapeHtmlText(snippet)}">Q.${config.question_number || ""}: ${escapeHtmlText(snippet)}</div>`;
  }

  const tagsRowHtml = `
    <div class="note-tags-row">
      <div class="note-tag-selector" id="noteTagSelector">
        ${NOTE_TAGS.map(t => `<button type="button" class="btn-note-tag-opt ${activeNoteTarget.tag === t.key ? "selected" : ""}" data-tag="${t.key}" onclick="selectEditorNoteTag('${t.key}')">${t.icon}<span>${t.label}</span></button>`).join("")}
      </div>
    </div>
  `;

  const existingText = String(config.note_text || "");
  const existingTitle = String(config.title || "");

  sheet.innerHTML = `
    <div class="bottom-sheet-drag-handle" onclick="closeQuestionNoteSheet()"></div>
    <div class="bottom-sheet-header note-editor-topbar">
      <div class="note-topbar-left">
        <button type="button" class="btn-note-top-close" onclick="closeQuestionNoteSheet()" title="Close">✕</button>
        <h4 class="note-topbar-heading">${config.hasExisting ? "Edit Note" : (isStandalone ? "New Rule / Note" : "Question Note")}</h4>
      </div>
      <div class="note-topbar-actions">
        <button type="button" id="btnEditorNotePin" class="btn-note-pin-toggle ${activeNoteTarget.is_pinned ? "active" : ""}" onclick="toggleEditorNotePin()" title="${activeNoteTarget.is_pinned ? "Unpin Note" : "Pin Note to Top"}" aria-label="${activeNoteTarget.is_pinned ? "Unpin Note" : "Pin Note to Top"}">
          ${activeNoteTarget.is_pinned ? getPinnedRedSvg(13, 1.3) : getPinOutlineSvg(13, false)}
        </button>
        ${config.hasExisting ? `<button type="button" class="btn-note-top-delete" onclick="deleteQuestionNote('${qIdStr}')" title="Delete Note" aria-label="Delete Note">${trashSvg}</button>` : ""}
        <button type="button" class="btn-note-top-save" onclick="submitQuestionNote()">${saveCheckSvg}<span>${config.hasExisting ? "Update" : "Save"}</span></button>
      </div>
    </div>
    <div class="note-sheet-body">
      ${contextSectionHtml}
      <div id="noteUnifiedCanvas" class="note-unified-canvas">
        <input type="text" id="inputQuestionNoteTitle" class="note-canvas-title" maxlength="90" placeholder="${isStandalone ? "Title (e.g. Article 356, Subject-Verb Rule)..." : "Title (optional shortcut heading)..."}" value="${escapeHtmlText(existingTitle)}" />
        <div class="note-canvas-divider"></div>
        <textarea id="inputQuestionNoteText" class="note-textarea" maxlength="${MAX_LEN}" placeholder="Write or tap Speak to dictate your rule, formula, mnemonic, or trap...">${escapeHtmlText(existingText)}</textarea>
        <div class="note-canvas-toolbar">
          <span id="noteCharCounter" class="note-char-counter">${existingText.length} / ${MAX_LEN}</span>
          ${voiceDockHtml}
        </div>
      </div>
      <div id="noteInterimStrip" class="note-interim-strip"></div>
      ${tagsRowHtml}
    </div>
  `;

  showBottomSheetDrawer(overlay, sheet);

  const ta = document.getElementById("inputQuestionNoteText");
  const titleEl = document.getElementById("inputQuestionNoteTitle");
  const counter = document.getElementById("noteCharCounter");

  const autoResizeTextarea = () => {
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(210, Math.max(118, ta.scrollHeight))}px`;
  };

  if (ta) {
    autoResizeTextarea();
    ta.addEventListener("input", () => {
      autoResizeTextarea();
      if (counter) counter.innerText = `${ta.value.length} / ${MAX_LEN}`;
    });
    ta.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        submitQuestionNote();
      }
    });
    if (window.innerWidth > 768) {
      setTimeout(() => {
        const focusTarget = (isStandalone && !existingTitle) ? titleEl : ta;
        if (focusTarget) {
          focusTarget.focus();
          focusTarget.setSelectionRange(focusTarget.value.length, focusTarget.value.length);
        }
      }, 120);
    }
  }

  if (titleEl) {
    titleEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        ta?.focus();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        submitQuestionNote();
      }
    });
  }
}

window.openStandaloneNoteSheet = function(noteId = null, defaultSubject = "", defaultTopic = "") {
  const existingRec = noteId ? userNotesRecordsMap.get(String(noteId)) : null;
  const generatedId = existingRec ? existingRec.question_id : `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const sub = existingRec?.subject || defaultSubject || activeSubject || getSortedCatalogSubjects()[0] || "General Studies";
  const topic = existingRec?.topic || defaultTopic || "";

  renderUnifiedNoteEditorSheet({
    question_id: generatedId,
    note_type: "standalone",
    subject: sub,
    topic,
    title: existingRec?.title || "",
    tag: existingRec?.tag || (existingRec ? "" : "rule"),
    is_pinned: Boolean(existingRec?.is_pinned),
    note_text: existingRec?.note_text || "",
    hasExisting: Boolean(existingRec)
  });
};

window.openEditNoteById = function(encodedId) {
  const qIdStr = decodeURIComponent(encodedId || "");
  const rec = userNotesRecordsMap.get(qIdStr);
  if (!rec) return;

  if (rec.note_type === "standalone") {
    return openStandaloneNoteSheet(qIdStr);
  }

  renderUnifiedNoteEditorSheet({
    question_id: qIdStr,
    note_type: "question",
    subject: rec.subject,
    topic: rec.topic,
    title: rec.title,
    tag: rec.tag,
    is_pinned: rec.is_pinned,
    note_text: rec.note_text,
    test_id: rec.test_id,
    test_title: rec.test_title,
    question_number: rec.question_number,
    question_preview: rec.question_preview,
    snippet: rec.question_preview || `Question #${qIdStr}`,
    hasExisting: true
  });
};

window.openQuestionNoteSheet = function(mode, idx) {
  let q = null;
  if (mode === "flashcards") q = flashcardDeck[idx];
  else if (mode === "review") q = testQuestions[idx];
  else q = practiceQuestions[idx];

  if (!q || !q.id) return;

  const qIdStr = String(q.id);
  const existingRec = userNotesRecordsMap.get(qIdStr);
  const existingText = existingRec?.note_text || getQuestionNote(qIdStr);
  const origin = resolveQuestionOriginMeta(q, idx);
  const rawText = getLocalizedText(q.content).replace(/\s+/g, " ").trim();
  const snippet = rawText.length > 105 ? rawText.substring(0, 102) + "..." : rawText;

  renderUnifiedNoteEditorSheet({
    question_id: qIdStr,
    note_type: "question",
    mode,
    idx,
    subject: existingRec?.subject || origin.subject,
    topic: existingRec?.topic || origin.topic,
    title: existingRec?.title || "",
    tag: existingRec?.tag || "",
    is_pinned: Boolean(existingRec?.is_pinned),
    note_text: existingText,
    test_id: origin.test_id,
    test_title: origin.test_title,
    question_number: origin.question_number,
    question_preview: snippet,
    snippet,
    hasExisting: Boolean(existingText)
  });
};

window.closeQuestionNoteSheet = function() {
  noteVoiceEngine.stop(true);
  closeBottomSheetDrawer("questionNoteBottomSheetOverlay", "questionNoteBottomSheet");
  activeNoteTarget = null;
};

window.submitQuestionNote = async function() {
  noteVoiceEngine.stop(true);
  if (!activeNoteTarget) return;

  const qIdStr = activeNoteTarget.question_id;
  const noteVal = (document.getElementById("inputQuestionNoteText")?.value || "").trim();
  const titleVal = (document.getElementById("inputQuestionNoteTitle")?.value || "").trim();

  if (!noteVal) {
    if (activeNoteTarget.hasExisting) return deleteQuestionNote(qIdStr);
    return showSelectionToast("Write or speak a note before saving");
  }

  const isStandalone = activeNoteTarget.note_type === "standalone";
  const subVal = (activeNoteTarget.subject || "General Studies").trim();
  const topicVal = isStandalone
    ? ((document.getElementById("inputStandaloneNoteTopic")?.value || activeNoteTarget.topic || "").trim() || "General Notes")
    : (activeNoteTarget.topic || "Question Notes").trim();


  const nowIso = new Date().toISOString();
  const record = normalizeNoteRecord({
    question_id: qIdStr,
    note_type: isStandalone ? "standalone" : "question",
    subject: subVal,
    topic: topicVal,
    title: titleVal,
    tag: activeNoteTarget.tag || "",
    is_pinned: Boolean(activeNoteTarget.is_pinned),
    note_text: noteVal,
    test_id: activeNoteTarget.test_id || "",
    test_title: activeNoteTarget.test_title || "",
    question_number: activeNoteTarget.question_number || 0,
    question_preview: activeNoteTarget.question_preview || "",
    updated_at: nowIso
  });

  userNotesRecordsMap.set(qIdStr, record);
  if (!isStandalone) {
    userQuestionNotesMap.set(qIdStr, noteVal);
    syncQuestionNoteVisuals(qIdStr, noteVal);
  }
  persistQuestionNotesCache();
  closeQuestionNoteSheet();
  refreshVisibleNotesSurfaces();
  showSelectionToast(isStandalone ? "📝 Rule / Note saved" : "💡 Note saved");

  const roll = currentCandidate?.roll_number;
  if (!roll) return;
  queuePendingNoteOp(roll, qIdStr, { action: "upsert", ...record });
  try {
    await upsertNoteRecordToCloud(roll, record);
    clearPendingNoteOp(roll, qIdStr);
  } catch (err) {
    console.error("Note cloud sync failed:", err);
    showSelectionToast("Saved locally (Cloud sync pending)");
  }
};

window.deleteQuestionNote = async function(questionId) {
  if (!questionId) return;
  const qIdStr = String(questionId);
  const prevRec = userNotesRecordsMap.get(qIdStr) || (getQuestionNote(qIdStr) ? normalizeNoteRecord({ question_id: qIdStr, note_text: getQuestionNote(qIdStr) }) : null);

  closeQuestionNoteSheet();
  userNotesRecordsMap.delete(qIdStr);
  userQuestionNotesMap.delete(qIdStr);
  persistQuestionNotesCache();
  syncQuestionNoteVisuals(qIdStr, "");
  refreshVisibleNotesSurfaces();

  showSelectionToast("Note deleted", prevRec ? async () => {
    userNotesRecordsMap.set(qIdStr, prevRec);
    if (prevRec.note_type !== "standalone") {
      userQuestionNotesMap.set(qIdStr, prevRec.note_text);
      syncQuestionNoteVisuals(qIdStr, prevRec.note_text);
    }
    persistQuestionNotesCache();
    refreshVisibleNotesSurfaces();
    showSelectionToast("Note restored");
    if (currentCandidate?.roll_number) {
      try { await upsertNoteRecordToCloud(currentCandidate.roll_number, prevRec); } catch (e) {}
    }
  } : null);

  const roll = currentCandidate?.roll_number;
  if (!roll) return;
  queuePendingNoteOp(roll, qIdStr, { action: "delete" });
  try {
    const { error } = await supabaseClient
      .from("question_notes")
      .delete()
      .eq("student_roll", roll)
      .eq("question_id", qIdStr);
    if (error) throw error;
    clearPendingNoteOp(roll, qIdStr);
  } catch (err) {
    console.error("Note delete sync failed:", err);
  }
};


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

window.setStarredVaultTopicFilter = function(topicName) {
  activeStarredTopicFilter = topicName || "all";
  renderTopicSets();
};

function isQuestionFlagged(qId) {
  if (!qId) return false;
  return userFlaggedQuestionIdSet.has(String(qId));
}

function syncFlagButtonsVisual(qId, flagged) {
  document.querySelectorAll(`.btn-flag-q[data-flag-qid="${qId}"]`).forEach(btn => {
    btn.classList.toggle("flagged", flagged);
    btn.title = flagged ? "Flagged (Tap to Edit or Remove)" : "Flag Question for Backend Fix";
  });
}

async function fetchUserQuestionFlags() {
  if (!currentCandidate?.roll_number) return [];
  const roll = currentCandidate.roll_number;
  userFlaggedQuestions = appStorage.getJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  userFlaggedQuestionIdSet = new Set((userFlaggedQuestions || []).map(f => String(f.question_id)));
  renderProfileFlaggedQueue();

  try {
    const { data, error } = await supabaseClient
      .from("question_flags")
      .select("*")
      .eq("student_roll", roll)
      .order("created_at", { ascending: false });
    if (!error && Array.isArray(data)) {
      userFlaggedQuestions = data;
      userFlaggedQuestionIdSet = new Set(data.map(f => String(f.question_id)));
      appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
      renderProfileFlaggedQueue();
    }
  } catch (err) {
    console.warn("Question flags sync skipped:", err.message);
  }
  return userFlaggedQuestions;
}

window.openQuestionFlagSheet = function(mode, idx) {
  let q = null;
  if (mode === "flashcards") q = flashcardDeck[idx];
  else if (mode === "review") q = testQuestions[idx];
  else q = practiceQuestions[idx];

  if (!q || !q.id) return;

  const existing = (userFlaggedQuestions || []).find(f => String(f.question_id) === String(q.id));
  const rawText = getLocalizedText(q.content).replace(/\s+/g, " ").trim();
  const snippet = rawText.length > 115 ? rawText.substring(0, 112) + "..." : rawText;

  const meta = resolveQuestionOriginMeta(q, idx);
  const resolvedSubject = meta.subject;
  const resolvedTopic = meta.topic;
  const resolvedTestId = meta.test_id;
  const resolvedTestTitle = meta.test_title;

  activeFlagTarget = {
    question_id: String(q.id),
    subject: resolvedSubject,
    topic: resolvedTopic,
    test_id: resolvedTestId,
    test_title: resolvedTestTitle,
    question_number: meta.question_number,
    question_preview: snippet,
    reason: existing?.reason || FLAG_REASONS[0],
    note: existing?.note || "",
    isExisting: Boolean(existing)
  };

  const { overlay, sheet } = openBottomSheetDrawer("questionFlagBottomSheetOverlay", "questionFlagBottomSheet", closeQuestionFlagSheet);

  sheet.innerHTML = `
    <div class="bottom-sheet-drag-handle" onclick="closeQuestionFlagSheet()"></div>
    <div class="bottom-sheet-header">
      <div class="bottom-sheet-title-group">
        <span class="bottom-sheet-badge" style="color:var(--danger-dark);">BACKEND AUDIT GPS</span>
        <h4 class="bottom-sheet-title">${existing ? "Edit or Remove Flag" : "Flag Question for Fix"}</h4>
      </div>
      <button type="button" class="btn-close-sheet" onclick="closeQuestionFlagSheet()">✕</button>
    </div>
    <div class="flag-sheet-body">
      <div class="flag-gps-preview" title="${escapeHtmlText(resolvedSubject)} › ${escapeHtmlText(resolvedTopic)} › ${escapeHtmlText(resolvedTestTitle)} (Q.${activeFlagTarget.question_number})">
        📍 ${escapeHtmlText(resolvedSubject)} › ${escapeHtmlText(resolvedTopic)} › ${escapeHtmlText(resolvedTestTitle)} • Q.${activeFlagTarget.question_number}
      </div>
      <div class="flag-reasons-grid">
        ${FLAG_REASONS.map(r => `
          <button type="button" class="flag-reason-chip ${activeFlagTarget.reason === r ? "selected" : ""}" onclick="selectFlagReasonChip(this, '${r.replace(/'/g, "\\'")}')">
            <span>🚩</span><span>${r}</span>
          </button>
        `).join("")}
      </div>
      <input type="text" id="inputFlagCustomNote" class="flag-note-input" placeholder="Optional note (e.g. Correct ans is B, or DROP)..." value="${escapeHtmlText(activeFlagTarget.note || "")}" onkeydown="if(event.key==='Enter'){event.preventDefault();submitQuestionFlag();}" />
      <div class="flag-sheet-actions">
        ${existing ? `<button type="button" class="btn-flag-remove" onclick="removeQuestionFlag('${String(q.id)}')">Remove Flag</button>` : ""}
        <button type="button" class="btn-flag-save" onclick="submitQuestionFlag()">${existing ? "Update Flag" : "Save Flag to Profile"}</button>
      </div>
    </div>
  `;

  showBottomSheetDrawer(overlay, sheet);
};

window.selectFlagReasonChip = function(btnEl, reasonText) {
  if (!activeFlagTarget) return;
  activeFlagTarget.reason = reasonText;
  document.querySelectorAll("#questionFlagBottomSheet .flag-reason-chip").forEach(c => c.classList.remove("selected"));
  if (btnEl) btnEl.classList.add("selected");
};

window.closeQuestionFlagSheet = function() {
  closeBottomSheetDrawer("questionFlagBottomSheetOverlay", "questionFlagBottomSheet");
  activeFlagTarget = null;
};

window.submitQuestionFlag = async function() {
  if (!activeFlagTarget || !currentCandidate?.roll_number) return;
  const roll = currentCandidate.roll_number;
  const noteVal = (document.getElementById("inputFlagCustomNote")?.value || "").trim();

  const record = {
    student_roll: roll,
    question_id: activeFlagTarget.question_id,
    subject: activeFlagTarget.subject,
    topic: activeFlagTarget.topic,
    test_id: activeFlagTarget.test_id,
    test_title: activeFlagTarget.test_title,
    question_number: activeFlagTarget.question_number,
    question_preview: activeFlagTarget.question_preview,
    reason: activeFlagTarget.reason,
    note: noteVal,
    created_at: new Date().toISOString()
  };

  userFlaggedQuestions = [
    record,
    ...(userFlaggedQuestions || []).filter(f => String(f.question_id) !== String(record.question_id))
  ];
  userFlaggedQuestionIdSet.add(String(record.question_id));
  appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  syncFlagButtonsVisual(record.question_id, true);
  renderProfileFlaggedQueue();
  closeQuestionFlagSheet();
  showSelectionToast("🚩 Flagged & saved to Profile Audit Queue");

  try {
    const { error } = await supabaseClient
      .from("question_flags")
      .upsert(record, { onConflict: "student_roll,question_id" });
    if (error) throw error;
  } catch (err) {
    console.error("Flag cloud sync failed:", err);
    showSelectionToast("Saved locally (Cloud sync pending)");
  }
};

window.removeQuestionFlag = async function(questionId) {
  if (!currentCandidate?.roll_number || !questionId) return;
  const roll = currentCandidate.roll_number;
  const qIdStr = String(questionId);

  closeQuestionFlagSheet();
  userFlaggedQuestions = (userFlaggedQuestions || []).filter(f => String(f.question_id) !== qIdStr);
  userFlaggedQuestionIdSet.delete(qIdStr);
  appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  syncFlagButtonsVisual(qIdStr, false);
  renderProfileFlaggedQueue();
  showSelectionToast("✓ Flag removed");

  try {
    await supabaseClient
      .from("question_flags")
      .delete()
      .eq("student_roll", roll)
      .eq("question_id", qIdStr);
  } catch (err) {
    console.error("Flag delete failed:", err);
  }
};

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

window.copyFlaggedGpsText = function(questionId) {
  const item = (userFlaggedQuestions || []).find(f => String(f.question_id) === String(questionId));
  if (!item) return;
  const cleanSearchText = String(item.question_preview || "").replace(/\.\.\.$/, "").trim();
  copyTextToClipboardSafe(cleanSearchText, "📋 Question text copied");
};

window.copyAllFlaggedQueue = function() {
  if (!userFlaggedQuestions?.length) return;
  const lines = userFlaggedQuestions.map((item, i) =>
    `${i + 1}. ${item.subject} > ${item.topic} > ${item.test_title} (Q.${item.question_number}) | ${item.reason}${item.note ? " (" + item.note + ")" : ""} | ${item.question_preview}`
  ).join("\n");
  copyTextToClipboardSafe(lines, `📋 Copied all ${userFlaggedQuestions.length} flagged items`);
};


window.verifyFlaggedQuestion = async function(questionId) {
  const item = (userFlaggedQuestions || []).find(f => String(f.question_id) === String(questionId));
  if (!item) return;

  closeAuditQueueModal();
  const numericTestId = Number(item.test_id);

  if (numericTestId > 0) {
    return launchPracticeMode(numericTestId, "read", item.question_id);
  }

  switchView("viewPractice", true);
  const tEl = document.getElementById("practiceSetTitle");
  const subEl = document.getElementById("practiceMetaSub");
  const container = document.getElementById("practiceContainer");
  if (tEl) tEl.innerText = item.test_title || "Flag Verification";
  if (subEl) subEl.innerText = `${item.subject || "General"} • Live Database Check`;
  if (container) container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13px; font-weight:700;">Fetching live question from Supabase...</div>`;

  try {
    const { data: row, error } = await supabaseClient
      .from("questions")
      .select("id, content, options, correct_answer, explanation")
      .eq("id", item.question_id)
      .maybeSingle();
    if (error || !row) throw new Error("Question not found in master bank.");

    const opts = parseQuestionOptions(row.options);
    currentPracticeContext = { type: "verify_flag", question_id: String(row.id) };
    practiceQuestions = [{
      qNum: Number(item.question_number) || 1,
      id: String(row.id),
      subject: item.subject || "General Studies",
      topic: item.topic || "",
      testId: item.test_id || "",
      testTitle: item.test_title || "",
      content: row.content,
      options: opts,
      correctAnswer: getNormalizedCorrectAnswerId(row.correct_answer, opts),
      explanation: row.explanation
    }];
    pendingVerifyQuestionId = String(row.id);
    window.setPracticeMode("read");
  } catch (err) {
    if (container) container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--danger-dark); font-size:13px; font-weight:700;">⚠️ ${escapeHtmlText(err.message)}</div>`;
  }
};

window.setAuditQueueFilter = function(reasonKey) {
  auditQueueFilter = reasonKey || "all";
  renderAuditQueueModalBody();
};

window.filterAuditQueueSearch = function(queryVal) {
  auditQueueSearchQuery = String(queryVal || "");
  renderAuditQueueModalBody();
};

window.openAuditQueueModal = function() {
  auditQueueFilter = "all";
  auditQueueSearchQuery = "";

  let modal = document.getElementById("auditQueueModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "auditQueueModal";
    modal.className = "tcs-modal-overlay";
    modal.style.zIndex = "3250";
    modal.onclick = (e) => { if (e.target === modal) closeAuditQueueModal(); };
    document.body.appendChild(modal);
  }

  modal.style.setProperty("display", "flex", "important");
  modal.style.pointerEvents = "auto";
  renderAuditQueueModalBody();
};

window.closeAuditQueueModal = () => toggleModalDOM("auditQueueModal", false);

function renderAuditQueueModalBody() {
  const modal = document.getElementById("auditQueueModal");
  if (!modal || modal.style.display === "none") return;

  const allList = userFlaggedQuestions || [];
  const q = auditQueueSearchQuery.trim().toLowerCase();
  const filtered = allList.filter(item => {
    const matchesReason = auditQueueFilter === "all" || item.reason === auditQueueFilter;
    const hay = `${item.subject} ${item.topic} ${item.test_title} ${item.question_preview} ${item.note || ""}`.toLowerCase();
    return matchesReason && (!q || hay.includes(q));
  });

  const reasonChipsHtml = FLAG_REASONS.map(r => {
    const cnt = allList.filter(item => item.reason === r).length;
    if (cnt === 0) return "";
    const shortName = r.split("/")[0].trim();
    return `<button type="button" class="yt-chip ${auditQueueFilter === r ? "active" : ""}" onclick="setAuditQueueFilter('${r.replace(/'/g, "\\'")}')">${shortName} (${cnt})</button>`;
  }).join("");

  const listHtml = filtered.length === 0
    ? `<div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600;">${allList.length === 0 ? "✓ Zero pending flags. All questions clean!" : "No flagged questions match this filter."}</div>`
    : filtered.map(item => `
        <div class="audit-flag-item">
          <div class="audit-flag-top">
            <span class="audit-reason-tag">🚩 ${escapeHtmlText(item.reason)}</span>
            <span style="font-family:var(--font-mono); font-size:10px; color:var(--text-muted); font-weight:700;">ID: ${escapeHtmlText(item.question_id)}</span>
          </div>
          <div class="audit-gps-path">${escapeHtmlText(item.subject)} › ${escapeHtmlText(item.topic)} › ${escapeHtmlText(item.test_title)} • Q.${item.question_number}</div>
          <div class="audit-q-snippet">${escapeHtmlText(item.question_preview)}</div>
          ${item.note ? `<div class="audit-user-note">Note: ${escapeHtmlText(item.note)}</div>` : ""}
          <div class="audit-item-actions">
            <button type="button" class="btn-audit-verify" onclick="verifyFlaggedQuestion('${item.question_id}')">↗ Verify</button>
            <button type="button" class="btn-audit-copy" onclick="copyFlaggedGpsText('${item.question_id}')">📋 Copy</button>
            <button type="button" class="btn-audit-resolve" onclick="removeQuestionFlag('${item.question_id}')">✓ Resolved</button>
          </div>
        </div>
      `).join("");

  let sheet = modal.querySelector(".audit-queue-sheet");
  if (!sheet) {
    modal.innerHTML = `<div class="audit-queue-sheet"></div>`;
    sheet = modal.querySelector(".audit-queue-sheet");
  }

  const existingInput = document.getElementById("inputAuditQueueSearch");
  const hadFocus = document.activeElement === existingInput;
  const cursorPos = existingInput ? existingInput.selectionStart : 0;

  sheet.innerHTML = `
    <div class="bottom-sheet-drag-handle hide-on-desktop" onclick="closeAuditQueueModal()"></div>
    <div class="audit-queue-header">
      <div class="audit-title-group">
        <h4 class="audit-card-title">🚩 Backend Audit Queue</h4>
        <span class="audit-count-pill ${allList.length === 0 ? "is-zero" : ""}">${allList.length} OPEN</span>
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        ${allList.length > 0 ? `<button type="button" class="btn-copy-all-flags" onclick="copyAllFlaggedQueue()">Copy All</button>` : ""}
        <button type="button" class="btn-close-sheet" onclick="closeAuditQueueModal()">✕</button>
      </div>
    </div>
    ${allList.length > 0 ? `
      <div class="audit-queue-controls">
        <input type="text" id="inputAuditQueueSearch" class="audit-search-input" placeholder="Search subject, topic, set or question..." value="${escapeHtmlText(auditQueueSearchQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="filterAuditQueueSearch(this.value)" />
        <div class="audit-filter-chips">
          <button type="button" class="yt-chip ${auditQueueFilter === "all" ? "active" : ""}" onclick="setAuditQueueFilter('all')">All (${allList.length})</button>
          ${reasonChipsHtml}
        </div>
      </div>
    ` : ""}
    <div class="audit-flags-list">${listHtml}</div>
  `;

  if (hadFocus) {
    const newInp = document.getElementById("inputAuditQueueSearch");
    if (newInp) {
      newInp.focus();
      newInp.setSelectionRange(cursorPos, cursorPos);
    }
  }
}

function renderProfileFlaggedQueue() {
  const viewport = document.querySelector("#viewProfile .profile-page-viewport");
  if (!viewport) return;

  let auditCard = document.getElementById("profileFlaggedAuditCard");
  if (!auditCard) {
    auditCard = document.createElement("div");
    auditCard.id = "profileFlaggedAuditCard";
    auditCard.className = "profile-audit-card";
    auditCard.onclick = () => openAuditQueueModal();
    viewport.appendChild(auditCard);
  }

  const list = userFlaggedQuestions || [];
  const count = list.length;

  const topReasons = FLAG_REASONS
    .map(r => ({ label: r.split("/")[0].trim(), cnt: list.filter(item => item.reason === r).length }))
    .filter(x => x.cnt > 0)
    .map(x => `${x.label} (${x.cnt})`)
    .join(" • ");

  const subText = count === 0
    ? "Zero pending flags • Tap 🚩 on any question to report"
    : (topReasons || `${count} flagged items awaiting verification`);

  auditCard.innerHTML = `
    <div class="audit-launcher-row">
      <div class="audit-launcher-left">
        <div class="audit-title-group">
          <h4 class="audit-card-title">🚩 Backend Audit Queue</h4>
          <span class="audit-count-pill ${count === 0 ? "is-zero" : ""}">${count} OPEN</span>
        </div>
        <span class="audit-launcher-sub">${subText}</span>
      </div>
      <button type="button" class="btn-open-audit-queue" onclick="event.stopPropagation(); openAuditQueueModal()">
        ${count > 0 ? "Review ➔" : "Open ➔"}
      </button>
    </div>
  `;

  renderAuditQueueModalBody();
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
