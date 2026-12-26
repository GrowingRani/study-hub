import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import {
  isOptionMatching,
  getNormalizedCorrectAnswerId,
  parseQuestionOptions,
  getLocalDateString,
  getAttemptLocalDate,
  shuffleArray,
  isSunday
} from "./utils.js";
import { state, actions } from "./state.js";

let timeRemaining = 15 * 60;
let timerInterval = null;
let selectedSprintSeconds = 0;
let sprintQuestionMaxSeconds = 0;
let examStartTimestamp = 0;
let _examLaunchSeq = 0;
let _activeScoreSyncPromise = null;

export function getSelectedSprintSeconds() {
  return selectedSprintSeconds;
}

export function setSprintTimerSetting(secs) {
  selectedSprintSeconds = [0, 15, 20, 30].includes(Number(secs)) ? Number(secs) : 0;
  document.querySelectorAll("#sprintPillGroup .sprint-opt-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.getAttribute("data-sprint")) === selectedSprintSeconds);
  });
}

function getSprintQuestionDuration(q, baseSeconds) {
  const base = Number(baseSeconds) || 0;
  if (base <= 0 || !q) return { totalSeconds: 0, bufferSeconds: 0 };
  const qText = actions.getLocalizedText(q.content);
  const optsText = (q.options || [])
    .map((o) => actions.getLocalizedText({ en: o.en || o.text, hi: o.hi }))
    .join(" ");
  const wordCount = `${qText} ${optsText}`.trim().split(/\s+/).filter(Boolean).length;
  const extraWords = Math.max(0, wordCount - 15);
  const bufferSeconds = Math.min(15, Math.floor(extraWords / 12));
  return { totalSeconds: base + bufferSeconds, bufferSeconds };
}

// 🚀 CENTRALIZED TCS iON EXAM CONSOLE MOUNT ENGINE (ATOMIC & DRIFT-FREE)
export function mountExamSession(testMeta, questionsList, sectionName = "General") {
  state.isExamFinished = false;
  actions.switchView("viewExam", true);

  const sprintSecs = Number(selectedSprintSeconds) || 0;
  examStartTimestamp = Date.now();
  state.activeTest = {
    id: testMeta.id,
    title: testMeta.title || "Assessment",
    subject: testMeta.subject || state.activeSubject || "General Studies",
    topic: testMeta.topic || "",
    sections: Array.isArray(testMeta.sections) ? testMeta.sections : null,
    total_duration_minutes: testMeta.total_duration_minutes || 15,
    sprintSeconds: sprintSecs
  };

  const timerLabelEl = document.querySelector(".industrial-timer-box .timer-label");
  if (timerLabelEl) timerLabelEl.innerText = sprintSecs > 0 ? "Question Timer" : "Time Remaining";
  const sprintTrackEl = document.getElementById("sprintTimerTrack");
  if (sprintTrackEl) sprintTrackEl.style.display = sprintSecs > 0 ? "block" : "none";

  const examTitleEl = document.getElementById("examTitle");
  if (examTitleEl) examTitleEl.innerText = state.activeTest.title;

  const breadcrumbEl = document.getElementById("subjectLabelBreadcrumb");
  if (breadcrumbEl) breadcrumbEl.innerText = state.activeTest.subject;

  const mobileTitleEl = document.getElementById("mobileExamTitle");
  if (mobileTitleEl) mobileTitleEl.innerText = state.activeTest.title;

  const rollEl = document.getElementById("examCandidateRoll");
  if (rollEl) rollEl.innerText = state.currentCandidate?.roll_number || "---";

  const sectionTabsEl = document.getElementById("sectionTabs");
  if (sectionTabsEl) {
    if (state.activeTest.sections && state.activeTest.sections.length > 1) {
      sectionTabsEl.innerHTML = state.activeTest.sections
        .map(
          (sec, sIdx) =>
            `<button type="button" class="section-tab ${sIdx === 0 ? "active-section-tab" : ""}" data-sec-start="${sec.startIndex}" onclick="renderQuestion(${sec.startIndex})">${sec.name} (${sec.count})</button>`
        )
        .join("");
    } else {
      sectionTabsEl.innerHTML = `<button type="button" class="section-tab active-section-tab">Section 1: ${sectionName} (${questionsList.length} Qs)</button>`;
    }
  }

  timeRemaining = state.activeTest.total_duration_minutes * 60;
  state.testQuestions = questionsList;
  state.userResponses = {};

  const qTotalInitEl = document.getElementById("qTotalNumber");
  if (qTotalInitEl) qTotalInitEl.innerText = ` / ${questionsList.length}`;

  state.testQuestions.forEach((q, idx) => {
    state.userResponses[idx] = { selected: null, status: idx === 0 ? 1 : 0 };
  });

  renderQuestion(0);
  startExamTimer();
}

// 🚀 UNIFIED QUESTION SET LOADER (SHARED BY EXAM & PRACTICE ENGINES)
export async function fetchTestQuestionsPayload(testId) {
  const setCat = state.catalogMap.get(String(testId));
  let tInfo = setCat
    ? { id: testId, title: setCat.test_title, total_duration_minutes: setCat.total_duration_minutes }
    : null;
  if (!tInfo) {
    const { data: fetchedTest, error: tErr } = await supabaseClient
      .from("tests")
      .select("id, title, total_duration_minutes")
      .eq("id", testId)
      .maybeSingle();
    if (tErr || !fetchedTest) throw new Error("Test details missing.");
    tInfo = fetchedTest;
  }

  const testSubject = (setCat?.subject || state.activeSubject || "General Studies").trim();
  const testTopic = (setCat?.topic || "").trim();
  const { data: sections, error: sErr } = await supabaseClient
    .from("test_sections")
    .select("id, section_name")
    .eq("test_id", testId)
    .limit(1);
  if (sErr || !sections?.length) throw new Error("Sections not configured.");

  const { data: qData, error: qErr } = await supabaseClient
    .from("test_section_questions")
    .select(`question_number, questions (id, content, options, correct_answer, explanation)`)
    .eq("section_id", sections[0].id)
    .order("question_number", { ascending: true });
  if (qErr || !qData?.length) throw new Error("Questions payload empty.");

  let questions = qData
    .map((item) => {
      const q = Array.isArray(item.questions) ? item.questions[0] : item.questions;
      if (!q) return null;
      const opts = parseQuestionOptions(q.options);
      return {
        qNum: item.question_number,
        origQNum: item.question_number,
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
    })
    .filter(Boolean);

  if (state.isShuffleEnabled) {
    questions = shuffleArray(questions);
  }
  questions.forEach((q, idx) => {
    q.qNum = idx + 1;
  });
  return {
    testInfo: tInfo,
    subject: testSubject,
    topic: testTopic,
    sectionName: sections[0].section_name || "General",
    questions
  };
}

export async function launchAssessment(testId) {
  const launchSeq = ++_examLaunchSeq;
  actions.recordSetHistory(testId, "exam");
  state.isExamFinished = false;
  actions.switchView("viewExam", true);
  const pLine = document.getElementById("examProgressLine");
  const cBox = document.getElementById("questionContent");
  const rEl = document.getElementById("examCandidateRoll");
  if (pLine) pLine.style.width = "0%";
  if (cBox) cBox.innerText = "Configuring assessment runtime...";
  if (rEl) rEl.innerText = state.currentCandidate?.roll_number || "---";

  try {
    const payload = await fetchTestQuestionsPayload(testId);
    if (launchSeq !== _examLaunchSeq || document.getElementById("viewExam")?.style.display !== "flex") return;
    mountExamSession(
      {
        id: payload.testInfo.id,
        title: payload.testInfo.title || "Assessment",
        subject: payload.subject,
        topic: payload.topic,
        total_duration_minutes: payload.testInfo.total_duration_minutes || 15
      },
      payload.questions,
      payload.sectionName
    );
  } catch (err) {
    if (launchSeq !== _examLaunchSeq || document.getElementById("viewExam")?.style.display !== "flex") return;
    actions.showAppNoticeModal(
      "Assessment Error",
      "Cannot Launch Exam",
      err.message,
      "⚠️",
      "Back to Home",
      () => actions.switchView("viewDashboard")
    );
  }
}

export const abortExamSession = () => actions.toggleModalDOM("abortExamModal", true);
export const closeAbortExamModal = () => actions.toggleModalDOM("abortExamModal", false);

export function executeAbortExam() {
  closeAbortExamModal();
  if (timerInterval) clearInterval(timerInterval);
  state.isExamFinished = true;
  setSprintTimerSetting(0);
  state.userResponses = {};
  state.activeTest = null;
  history.back();
}

function updateExamTimerDisplay() {
  const f = `${String(Math.floor(timeRemaining / 60)).padStart(2, "0")}:${String(timeRemaining % 60).padStart(2, "0")}`;
  const dEl = document.getElementById("timerDisplay");
  if (dEl) dEl.innerText = f;
  const mEl = document.getElementById("mobileTimerDisplay");
  if (mEl) mEl.innerText = f;

  if (state.activeTest?.sprintSeconds > 0 && sprintQuestionMaxSeconds > 0) {
    const fill = document.getElementById("sprintTimerFill");
    if (fill) {
      const pct = Math.max(0, Math.min(100, (timeRemaining / sprintQuestionMaxSeconds) * 100));
      fill.style.width = `${pct}%`;
      fill.classList.toggle("sprint-warn", pct <= 45 && pct > 25);
      fill.classList.toggle("sprint-danger", pct <= 25);
    }
  }
}

export function renderQuestion(index, resetSprintTimer = true) {
  if (!state.testQuestions[index]) return;
  if (state.activeTest?.sprintSeconds > 0 && state.userResponses[index]?.locked) return;
  state.currentIndex = index;
  const q = state.testQuestions[index];
  const st = state.userResponses[index];
  if (st.status === 0) st.status = 1;

  const bufTag = document.getElementById("sprintReadBufferTag");
  if (state.activeTest?.sprintSeconds > 0) {
    const dur = getSprintQuestionDuration(q, state.activeTest.sprintSeconds);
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
  if (pLine) pLine.style.width = `${((index + 1) / state.testQuestions.length) * 100}%`;

  if (state.activeTest?.id === -6 && q.subject) {
    const bc = document.getElementById("subjectLabelBreadcrumb");
    if (bc) bc.innerText = q.subject;
    if (state.activeTest.sections && state.activeTest.sections.length > 1) {
      const tabs = document.querySelectorAll("#sectionTabs .section-tab");
      tabs.forEach((tab, sIdx) => {
        const sec = state.activeTest.sections[sIdx];
        const isCurrent = sec && index >= sec.startIndex && index < sec.startIndex + sec.count;
        tab.classList.toggle("active-section-tab", Boolean(isCurrent));
      });
    }
  }

  document.getElementById("qDisplayNumber").innerText = q.qNum;
  const qTotalEl = document.getElementById("qTotalNumber");
  if (qTotalEl) qTotalEl.innerText = `/${state.testQuestions.length}`;
  document.getElementById("questionContent").innerText = actions.getLocalizedText(q.content);

  const optBox = document.getElementById("optionsContainer");
  if (!optBox) return;
  optBox.innerHTML = "";
  (q.options || []).forEach((opt) => {
    const row = document.createElement("label");
    row.className = "option-row";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "currentOpt";
    radio.value = String(opt.id);
    if (st.selected === String(opt.id)) radio.checked = true;
    radio.onchange = () => {
      state.userResponses[state.currentIndex].selected = String(opt.id);
    };
    const span = document.createElement("span");
    span.innerText = actions.getLocalizedText({ en: opt.en || opt.text, hi: opt.hi });
    row.appendChild(radio);
    row.appendChild(span);
    optBox.appendChild(row);
  });

  renderPaletteGrid();
  updateStatusMatrix();
  if (window.innerWidth <= 768) {
    document.querySelector(".tcs-side-panel")?.classList.remove("open");
    const ov = document.getElementById("paletteOverlay");
    if (ov) {
      ov.classList.remove("open");
      ov.style.pointerEvents = "none";
    }
  }
}

export function advanceNextQuestion() {
  if (state.currentIndex + 1 < state.testQuestions.length) {
    renderQuestion(state.currentIndex + 1);
  } else if (state.activeTest?.sprintSeconds > 0) {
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
  let ans = 0,
    nAns = 0,
    nVis = 0,
    rev = 0,
    aRev = 0;
  Object.values(state.userResponses).forEach((r) => {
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
      if (state.activeTest?.sprintSeconds > 0) {
        const resp = state.userResponses[state.currentIndex];
        if (resp) {
          resp.status = resp.selected !== null ? (resp.status === 4 ? 4 : 2) : 1;
          resp.locked = true;
        }
        if (state.currentIndex + 1 < state.testQuestions.length) {
          renderQuestion(state.currentIndex + 1);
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

export function closeExamModal() {
  const m = document.getElementById("submitModalContainer");
  if (m) {
    m.className = "";
    m.innerHTML = "";
    m.style.cssText = "display: none !important;";
  }
}

export function showExamSummaryModal() {
  let ans = 0,
    nAns = 0,
    nVis = 0,
    rev = 0,
    aRev = 0;
  Object.values(state.userResponses).forEach((r) => {
    if (r.status === 0) nVis++;
    else if (r.status === 1) nAns++;
    else if (r.status === 2) ans++;
    else if (r.status === 3) rev++;
    else if (r.status === 4) aRev++;
  });
  const isSprintDone = state.activeTest?.sprintSeconds > 0 && Object.values(state.userResponses).every((r) => r.locked);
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
      <div class="tcs-modal-header">${isSprintDone ? `Sprint Completed (${state.activeTest.sprintSeconds}s/Q)` : "Exam Final Summary"}</div>
      <div class="tcs-modal-body">
        ${state.activeTest?.sprintSeconds > 0 ? `<div style="font-size:11.5px; color:var(--tcs-blue-accent); background:var(--tcs-blue-bg-subtle); border:1px solid var(--tcs-blue-border-subtle); padding:7px 10px; border-radius:6px; text-align:center; font-weight:700; margin-bottom:12px;">⚡ Sprint Mode Active • Mistake Vault Shielded</div>` : ""}
        <table class="modal-summary-table">
          <thead><tr><th>Status Category</th><th>Total Count</th></tr></thead>
          <tbody>
            <tr><td>Total Questions</td><td>${state.testQuestions.length}</td></tr>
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
}

export function confirmAndFinishExam() {
  const btn = document.getElementById("btnConfirmSubmit");
  if (btn) {
    btn.innerText = "Submitting...";
    btn.disabled = true;
  }
  if (timerInterval) clearInterval(timerInterval);
  renderScorecard();
}

function renderScorecard() {
  if (state.isExamFinished) return;
  state.isExamFinished = true;
  let correct = 0,
    incorrect = 0,
    unattempted = 0;
  const statsPayload = [];
  const starredCorrectIds = [];
  const wrongQuestionIds = [];
  const skippedQuestionIds = [];
  const markedQuestionIds = [];

  state.testQuestions.forEach((q, idx) => {
    const uAns = state.userResponses[idx]?.selected;
    const st = state.userResponses[idx]?.status;
    const qSubj = q.subject || state.activeTest?.subject || state.activeSubject || "General Studies";
    if (q.id && (st === 3 || st === 4)) markedQuestionIds.push(String(q.id));

    if (!uAns) {
      unattempted++;
      if (q.id) skippedQuestionIds.push(String(q.id));
    } else if (isOptionMatching(uAns, q.correctAnswer)) {
      correct++;
      if (q.id && actions.isQuestionStarred(q.id)) starredCorrectIds.push(String(q.id));
      statsPayload.push({
        student_roll: state.currentCandidate.roll_number,
        subject: qSubj,
        question_id: q.id,
        question_data: q,
        isCorrect: true
      });
    } else {
      incorrect++;
      if (q.id) wrongQuestionIds.push(String(q.id));
      statsPayload.push({
        student_roll: state.currentCandidate.roll_number,
        subject: qSubj,
        question_id: q.id,
        question_data: q,
        isCorrect: false
      });
    }
  });

  const activeTest = state.activeTest;
  const weakSnapshot = activeTest.id > 0 ? { w: wrongQuestionIds, s: skippedQuestionIds, m: markedQuestionIds } : null;

  if (activeTest.id > 0) {
    state.lastAttemptWeakCache.set(String(activeTest.id), actions.normalizeWeakSnapshot(weakSnapshot));
  }
  window._pendingExamMasteredStarIds = Array.from(new Set(starredCorrectIds));

  const isSprintSession = Boolean(activeTest?.sprintSeconds > 0);
  setSprintTimerSetting(0);
  const actuallyAttemptedThisExam = correct + incorrect;
  const score = correct * 2.0 - incorrect * 0.5;
  const tSecs = isSprintSession
    ? Math.max(1, Math.round((Date.now() - examStartTimestamp) / 1000))
    : Math.max(0, (activeTest.total_duration_minutes || 15) * 60 - timeRemaining);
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
  state.userAttemptHistory.unshift(localAttemptRecord);
  if (state.currentCandidate?.roll_number) {
    appStorage.setJSON("cache_attempt_history_" + state.currentCandidate.roll_number, state.userAttemptHistory);
  }
  actions.rebuildDataIndexes();

  const isSun = isSunday();
  const isCrucible = activeTest.id === -1;
  const isRegular = activeTest.id > 0 || activeTest.id === -6;

  let hit = false;
  let shouldIncrementStreak = false;
  let requiredSundayAttempts = 0;

  if (activeTest.id > 0 || activeTest.id === -6 || (activeTest.id === -1 && isSun)) {
    const todayStr = getLocalDateString();
    const prevAttemptsOfThisSetToday = state.userAttemptHistory.filter(
      (a) => String(a.test_id) === String(activeTest.id) && getAttemptLocalDate(a.attempt_date) === todayStr
    );
    const isRetakeToday =
      (activeTest.id > 0 || (activeTest.id === -1 && isSun)) && prevAttemptsOfThisSetToday.length > 1;

    let incrementalAttempted = actuallyAttemptedThisExam;
    let incrementalCorrect = correct;

    if (isRetakeToday) {
      const prevBestAttempted = Math.max(
        ...prevAttemptsOfThisSetToday.slice(1).map((a) => (a.total_correct || 0) + (a.total_incorrect || 0)),
        0
      );
      const prevBestCorrect = Math.max(...prevAttemptsOfThisSetToday.slice(1).map((a) => a.total_correct || 0), 0);

      incrementalAttempted = Math.max(0, actuallyAttemptedThisExam - prevBestAttempted);
      incrementalCorrect = Math.max(0, correct - prevBestCorrect);
    }

    state.dailyPerf.total_questions_attempted = (state.dailyPerf.total_questions_attempted || 0) + incrementalAttempted;
    state.dailyPerf.total_correct = (state.dailyPerf.total_correct || 0) + incrementalCorrect;

    if (isSun) {
      const poolSize = state.testQuestions.length || 0;
      requiredSundayAttempts = poolSize > 0 ? Math.min(50, Math.ceil(poolSize * 0.7)) : 0;
      hit = isCrucible && actuallyAttemptedThisExam >= requiredSundayAttempts && requiredSundayAttempts > 0;
    } else {
      hit = isRegular && state.dailyPerf.total_questions_attempted >= 100;
    }

    if (hit && !state.dailyPerf.is_century_hit) {
      state.dailyPerf.streak_count = (state.dailyPerf.streak_count || 0) + 1;
      state.dailyPerf.is_century_hit = true;
      shouldIncrementStreak = true;
    }

    if (activeTest.id > 0 && score >= state.testQuestions.length * 2 && actions.isSetPinned(activeTest.id)) {
      actions.togglePinSet(activeTest.id, true);
      setTimeout(() => actions.showSelectionToast("🏆 100% Mastered • Set auto-unpinned"), 600);
    }

    appStorage.setJSON("cache_daily_perf_" + state.currentCandidate.roll_number, state.dailyPerf);
  }
  state.cachedBoosterPool = null;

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
          <h2 class="score-highlight-title">Score: ${score.toFixed(2)} / ${state.testQuestions.length * 2}</h2>
          <p>Time Taken: ${Math.floor(tSecs / 60)}m ${tSecs % 60}s | Marking: +2.00 | -0.50</p>
        </div>
        <table class="modal-summary-table">
          <tbody>
            <tr><td>Correct Answers</td><td style="color:var(--success-dark); font-weight:bold;">${correct} (+${(correct * 2).toFixed(2)})</td></tr>
            <tr><td>Incorrect Answers</td><td style="color:var(--danger-dark); font-weight:bold;">${incorrect} (-${(incorrect * 0.5).toFixed(2)})</td></tr>
            <tr><td>Unattempted</td><td>${unattempted}</td></tr>
            <tr><td>Accuracy</td><td>${actuallyAttemptedThisExam > 0 ? ((correct / actuallyAttemptedThisExam) * 100).toFixed(1) : 0}%</td></tr>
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
      const attemptInsertPayload = {
        student_roll: state.currentCandidate.roll_number,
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
            actions.showAppNoticeModal(
              "Sunday Crucible",
              "Crucible Milestone Met! 👑",
              `Sunday Crucible completed (${actuallyAttemptedThisExam}/${state.testQuestions.length} Qs attempted • Min target was ${requiredSundayAttempts}). Streak +1 secured!`,
              "🎉",
              "View Dashboard"
            );
          } else {
            actions.showAppNoticeModal(
              "Daily Milestone",
              "Baseline Target Hit! 🔥",
              "You completed your 100-Question Target for today! Streak +1 secured.",
              "🎉",
              "Keep Going"
            );
          }
        } else if (isSun && isCrucible && !state.dailyPerf.is_century_hit) {
          actions.showAppNoticeModal(
            "Crucible Incomplete",
            "Target Not Reached ⚠️",
            `Aapne ${actuallyAttemptedThisExam} questions attempt kiye. Sunday streak ke liye kam se kam ${requiredSundayAttempts} questions attempt karna zaroori tha. Streak update nahi hui.`,
            "⏳",
            "Dismiss"
          );
        }

        const todayStr = getLocalDateString();
        const { data: upsertedPerf } = await supabaseClient
          .from("daily_performance")
          .upsert(
            {
              student_roll: state.currentCandidate.roll_number,
              target_date: todayStr,
              total_questions_attempted: state.dailyPerf.total_questions_attempted,
              is_century_hit: state.dailyPerf.is_century_hit,
              streak_count: state.dailyPerf.streak_count
            },
            { onConflict: "student_roll,target_date" }
          )
          .select()
          .single();

        if (upsertedPerf) state.dailyPerf = upsertedPerf;
      }

      const today = getLocalDateString();
      const { data: att } = await supabaseClient
        .from("daily_attendance")
        .select("id, total_minutes_spent")
        .eq("student_roll", state.currentCandidate.roll_number)
        .eq("study_date", today)
        .maybeSingle();
      if (att)
        await supabaseClient
          .from("daily_attendance")
          .update({ total_minutes_spent: att.total_minutes_spent + tMins })
          .eq("id", att.id);
      else
        await supabaseClient
          .from("daily_attendance")
          .insert({ student_roll: state.currentCandidate.roll_number, study_date: today, total_minutes_spent: tMins });

      if (activeTest.id !== -4 && activeTest.id !== -5 && activeTest.id !== -7 && !isSprintSession && statsPayload.length)
        await actions.syncMistakeBank(statsPayload);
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
export function closeExamAndReload() {
  closeExamModal();
  state.isExamFinished = true;

  actions.updateHeaderBadges();
  actions.renderRecentHistoryShelf();
  actions.renderHomePlaylists();
  state.libraryHubDirty = true;
  if (state.activeSubject) state.libraryExplorerDirty = true;
  if (state.isMobilePlaylistStageOpen && window.innerWidth <= 768 && state.activeDashboardPlaylistId) {
    actions.renderViewDOM("viewDashboard");
    document.body.classList.add("mobile-playlist-active");
    history.replaceState(
      { page: "playlist-detail", view: "viewDashboard", playlistId: String(state.activeDashboardPlaylistId) },
      "",
      "#playlist_" + encodeURIComponent(String(state.activeDashboardPlaylistId))
    );
  } else {
    actions.switchView("viewDashboard");
  }

  (async () => {
    try {
      if (_activeScoreSyncPromise) {
        await _activeScoreSyncPromise;
        _activeScoreSyncPromise = null;
      }
      await actions.syncAttemptHistory(true);
      await actions.fetchPlaylistsAndCheckRollover();
      await actions.renderHomePlaylists();
      actions.fetchStudentAnalytics(false);
    } catch (e) {
      console.error("Background sync after exam:", e);
    }
  })();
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

  const isSprint = Boolean(state.activeTest?.sprintSeconds > 0);
  const needsRebuild = grid.children.length !== state.testQuestions.length;

  if (needsRebuild) {
    const frag = document.createDocumentFragment();
    state.testQuestions.forEach((q, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.qIdx = String(idx);
      btn.textContent = q.qNum;
      frag.appendChild(btn);
    });
    grid.innerHTML = "";
    grid.appendChild(frag);
  }

  for (let idx = 0; idx < state.testQuestions.length; idx++) {
    const btn = grid.children[idx];
    if (!btn) continue;
    const q = state.testQuestions[idx];
    const resp = state.userResponses[idx];
    const stCls = PALETTE_STATUS_CLASSES[resp?.status] || "not-visited";
    const isLocked = isSprint && Boolean(resp?.locked);
    const nextClass = `palette-btn ${stCls}${idx === state.currentIndex ? " active-q" : ""}${isLocked ? " locked-q" : ""}`;

    if (btn.className !== nextClass) btn.className = nextClass;
    if (btn.textContent !== String(q.qNum)) btn.textContent = q.qNum;
    const nextTitle = isLocked ? "Locked in Sprint Mode" : "";
    if (btn.title !== nextTitle) btn.title = nextTitle;
  }
}

export function setupMobileExamGestures() {
  const panel = document.querySelector(".tcs-side-panel");
  const examWorkspace = document.querySelector(".question-workspace");
  if (!panel || !examWorkspace) return;

  if (!document.getElementById("paletteGrabHandle")) {
    const h = document.createElement("div");
    h.id = "paletteGrabHandle";
    h.style.cssText =
      "width: 44px; height: 5px; background: var(--border-color); border-radius: 4px; margin: 8px auto 4px auto; flex-shrink: 0; cursor: grab;";
    panel.insertBefore(h, panel.firstChild);
  }

  let touchStartX = 0,
    touchStartY = 0,
    touchStartTime = 0;
  const EDGE_DEADZONE = 30;
  const SWIPE_THRESHOLD = 50;
  const MAX_PERPENDICULAR = 45;

  examWorkspace.addEventListener(
    "touchstart",
    (e) => {
      if (window.innerWidth > 768 || state.isExamFinished) return;
      const touch = e.touches[0];
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      touchStartTime = Date.now();
    },
    { passive: true }
  );

  examWorkspace.addEventListener(
    "touchend",
    (e) => {
      if (window.innerWidth > 768 || state.isExamFinished || !state.testQuestions.length) return;
      const touch = e.changedTouches[0];
      const diffX = touch.clientX - touchStartX;
      const diffY = touch.clientY - touchStartY;
      const duration = Date.now() - touchStartTime;

      if (touchStartX <= EDGE_DEADZONE || touchStartX >= window.innerWidth - EDGE_DEADZONE) return;

      if (Math.abs(diffX) >= SWIPE_THRESHOLD && Math.abs(diffY) <= MAX_PERPENDICULAR && duration <= 400) {
        if (diffX < 0) {
          if (state.currentIndex + 1 < state.testQuestions.length) {
            if (state.activeTest?.sprintSeconds > 0 && state.userResponses[state.currentIndex]) {
              state.userResponses[state.currentIndex].status =
                state.userResponses[state.currentIndex].selected !== null ? 2 : 1;
              state.userResponses[state.currentIndex].locked = true;
            }
            renderQuestion(state.currentIndex + 1);
          }
        } else {
          if (
            state.currentIndex - 1 >= 0 &&
            !(state.activeTest?.sprintSeconds > 0 && state.userResponses[state.currentIndex - 1]?.locked)
          ) {
            renderQuestion(state.currentIndex - 1);
          }
        }
      }
    },
    { passive: true }
  );
}

// Global inline-handler bindings
window.setSprintTimerSetting = setSprintTimerSetting;
window.launchAssessment = launchAssessment;
window.abortExamSession = abortExamSession;
window.closeAbortExamModal = closeAbortExamModal;
window.executeAbortExam = executeAbortExam;
window.renderQuestion = renderQuestion;
window.closeExamModal = closeExamModal;
window.showExamSummaryModal = showExamSummaryModal;
window.confirmAndFinishExam = confirmAndFinishExam;
window.closeExamAndReload = closeExamAndReload;
