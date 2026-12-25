import { getLocalDateString, getAttemptLocalDate, isSunday } from "./utils.js";
import { clockSvg, docSvg, DRILL_FILTER_SVGS, getModeSvg } from "./icons.js";
import { state, actions } from "./state.js";
import { getSelectedSprintSeconds, setSprintTimerSetting, launchAssessment } from "./exam.js";
import { launchPracticeMode } from "./practice.js";

// ==========================================================================
// 7. PRE-FLIGHT MISSION BRIEFING CONTROLLER (SUNDAY CRUCIBLE & SPEEDBUMP)
// ==========================================================================
let activeBriefingTestId = null;
let activeBriefingScope = "all"; // "all" | "last_weak" | "starred"
let activeBriefingScopeMeta = null;
let _briefingScopeFetchSeq = 0;

export function toggleBriefingAttemptHistory(forceState) {
  const sheet = document.querySelector("#missionBriefingModal .mission-briefing-sheet");
  const wrap = document.getElementById("briefingAttemptHistoryWrap");
  const btn = document.getElementById("btnToggleBriefingHistory");
  if (!sheet || !wrap) return;
  const isOpen =
    typeof forceState === "boolean"
      ? sheet.classList.toggle("is-history-open", forceState)
      : sheet.classList.toggle("is-history-open");
  if (btn) {
    btn.classList.toggle("is-active", isOpen);
    btn.setAttribute("aria-expanded", String(isOpen));
  }
  wrap.setAttribute("aria-hidden", String(!isOpen));
}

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

  listEl.innerHTML = recent
    .map((att, idx) => {
      const attemptNum = sortedDesc.length - idx;
      const sc = parseFloat(att.score) || 0;
      const c = Number(att.total_correct) || 0;
      const ic = Number(att.total_incorrect) || 0;
      const attemptedQ = c + ic;
      const acc = attemptedQ > 0 ? Math.round((c / attemptedQ) * 100) : 0;

      const secs = Math.max(0, Number(att.time_spent_seconds) || 0);
      const timeStr = secs > 0 ? `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, "0")}s` : "--";

      const dStr = getAttemptLocalDate(att.attempt_date);
      const dateLabel =
        dStr === todayStr
          ? "Today"
          : att.attempt_date
            ? new Date(att.attempt_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
            : "--";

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
    })
    .join("");
  listEl.scrollTop = 0;

  const newestSc = parseFloat(recent[0].score) || 0;
  const oldestShownSc = parseFloat(recent[recent.length - 1].score) || 0;
  const netTrend = Math.round((newestSc - oldestShownSc) * 100) / 100;

  if (summaryEl) {
    summaryEl.innerText =
      sortedDesc.length > recent.length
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

  const activeIdx = Math.max(0, meta.options.findIndex((o) => o.key === activeBriefingScope));
  const activeOpt = meta.options[activeIdx] || meta.options[0];
  activeBriefingScope = activeOpt.key;

  const track = bar.querySelector(".mode-switcher-scope-track");
  if (track) {
    track.style.setProperty("--scope-cols", String(meta.options.length));
    track.style.setProperty("--scope-idx", String(activeIdx));
    track.setAttribute("data-active", activeOpt.key === "all" ? "full" : "subset");
    track.setAttribute("data-tone", activeOpt.tone || "");
  }

  bar.querySelectorAll(".btn-scope-opt[data-bscope]").forEach((btn) => {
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
      tagEl.innerText = isLocked ? "FULL SET ONLY" : isSunday() ? "SUNDAY PROTOCOL" : "TCS SIMULATION";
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
  const starredCount = (state.userStarredQuestions || []).filter((s) => String(s.test_id) === String(testId)).length;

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
    options.push({
      key: "last_weak",
      label: "Last Weak",
      icon: DRILL_FILTER_SVGS.target,
      count: weakCount,
      cls: "is-weak",
      tone: "is-weak"
    });
  }
  if (starredCount > 0) {
    options.push({
      key: "starred",
      label: "Starred",
      icon: DRILL_FILTER_SVGS.starred,
      count: starredCount,
      cls: "is-starred",
      tone: "is-starred"
    });
  }

  if (!options.some((o) => o.key === activeBriefingScope)) activeBriefingScope = "all";
  activeBriefingScopeMeta = { options };

  const sig = options.map((o) => `${o.key}:${o.count}`).join("|");
  if (bar.dataset.sig !== sig) {
    bar.dataset.sig = sig;
    bar.innerHTML = `
      <div class="mode-switcher-scope-track" role="group" aria-label="Question Scope">
        <span class="scope-sliding-thumb" aria-hidden="true"></span>
        ${options
          .map(
            (opt) => `
          <button type="button" class="btn-scope-opt ${opt.cls}" data-bscope="${opt.key}" onclick="setBriefingScope('${opt.key}')">
            <span class="scope-opt-icon">${opt.icon}</span>
            <span class="scope-opt-label">${opt.label}</span>
            <span class="scope-opt-count">${opt.count}</span>
          </button>
        `
          )
          .join("")}
      </div>
    `;
  }

  bar.style.display = "flex";
  syncBriefingScopeUI();
}

export function setBriefingScope(scopeKey) {
  if (!activeBriefingScopeMeta?.options?.some((o) => o.key === scopeKey)) return;
  activeBriefingScope = scopeKey;
  syncBriefingScopeUI();
}

export async function openMissionBriefingModal(testId, bypassSundayCheck = false, chunkIndex = 0, topicFilter = "all") {
  if (testId === -3) {
    state.activeMistakeChunkIndex = typeof chunkIndex === "number" ? chunkIndex : 0;
  } else if (testId === -4 || testId === -5 || testId === -7) {
    state.activeStarredChunkIndex = typeof chunkIndex === "number" ? chunkIndex : 0;
    state.activeStarredTopicFilter = topicFilter || "all";
  }
  const oldChunkBar = document.getElementById("briefingChunkSelector");
  if (oldChunkBar) oldChunkBar.remove();

  const isSun = isSunday();

  if (isSun && testId > 0 && !bypassSundayCheck) {
    const isAtt = state.userAttemptHistory.some((a) => String(a.test_id) === String(testId));
    if (!isAtt) {
      return actions.showAppNoticeModal(
        "Revision Day Alert",
        "Sunday Revision Protocol",
        "Today is dedicated to Sunday Crucible Revision! Are you sure you want to tackle new territory before completing your weekly review?",
        "👑",
        "Back to Crucible",
        () => actions.switchView("viewDashboard"),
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
  if (scopeBarEl) {
    scopeBarEl.style.display = "none";
    scopeBarEl.dataset.sig = "";
  }
  resetBriefingExamCardState(modal);
  renderBriefingAttemptHistory(null);

  const shufToggle = document.getElementById("toggleShuffleMode");
  if (shufToggle) shufToggle.checked = state.isShuffleEnabled;
  setSprintTimerSetting(getSelectedSprintSeconds());
  const examTagEl = modal.querySelector(".briefing-mode-card.mode-exam .briefing-mode-tag");
  if (examTagEl && testId !== -1) {
    examTagEl.innerText = isSun ? "SUNDAY PROTOCOL" : "TCS SIMULATION";
  }

  const sheet = modal.querySelector(".mission-briefing-sheet");
  if (testId === -3) {
    if (sheet) sheet.classList.add("theme-mistake-briefing");
  } else {
    if (sheet) sheet.classList.remove("theme-mistake-briefing");
  }

  if (testId === -1) {
    const todayStr = getLocalDateString();
    const isBoosterAttempted = state.userAttemptHistory.some(
      (a) => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr
    );
    const poolLimit = isSun ? 100 : 25;
    const boosterQuestions = await actions.compileMasteryBoosterPool(poolLimit);
    const qCount = boosterQuestions.length;

    if (qCount === 0) {
      return actions.showAppNoticeModal(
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
    const mistakeCount = boosterQuestions.filter((q) => q.isMistake).length;
    const recallCount = qCount - mistakeCount;

    const poolSize = qCount;
    const requiredThreshold = Math.min(50, Math.ceil(poolSize * 0.7));
    const sundayBestAtt = isSun
      ? state.userAttemptHistory
          .filter((a) => Number(a.test_id) === -1 && getAttemptLocalDate(a.attempt_date) === todayStr)
          .reduce((max, a) => Math.max(max, (a.total_correct || 0) + (a.total_incorrect || 0)), 0)
      : 0;
    const isQuotaCompleted = isSun
      ? Boolean(state.dailyPerf?.is_century_hit || (requiredThreshold > 0 && sundayBestAtt >= requiredThreshold))
      : isBoosterAttempted;

    document.getElementById("briefingSubjectBadge").innerText = isSun
      ? "SUNDAY CRUCIBLE EXAM"
      : "BONUS MASTERY BOOSTER";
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
      statusBadge.innerText = isSun && sundayBestAtt > 0 ? `${sundayBestAtt}/${requiredThreshold} TARGET` : `${qCount} DUE`;

      if (isSun) {
        document.getElementById("briefingScoreMeta").innerText =
          sundayBestAtt > 0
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

    document.getElementById("briefingSetTitle").innerText = isSun
      ? "Weekly Mastery & Retention Crucible"
      : "Mistakes & Active Retention Booster";
    document.getElementById("briefingDurationMeta").innerHTML = `${clockSvg} ${durationMins}m`;
    document.getElementById("briefingQuestionsMeta").innerHTML = `${docSvg} ${qCount} Qs`;
  } else if (testId === -3) {
    const telemetry = actions.getSubjectMistakeTelemetry(state.activeSubject);

    if (telemetry.inReviewCount === 0) {
      return actions.showAppNoticeModal(
        "Notice",
        "Zero Leaks",
        `No active mistakes found in ${state.activeSubject}.`,
        "🛡️",
        "Dismiss"
      );
    }

    if (telemetry.dueCount === 0) {
      return actions.showAppNoticeModal(
        "All Caught Up",
        "0 Due Today",
        `Today's review quota for ${state.activeSubject} is completed. New questions will be scheduled tomorrow!`,
        "🛡️",
        "Dismiss"
      );
    }

    const pool = telemetry.dueMistakes;
    const CHUNK_SIZE = 25;
    const totalChunks = Math.max(1, Math.ceil(pool.length / CHUNK_SIZE));
    const safeChunkIdx = Math.min(state.activeMistakeChunkIndex, totalChunks - 1);
    const startIdx = safeChunkIdx * CHUNK_SIZE;
    const chunkQs = pool.slice(startIdx, startIdx + CHUNK_SIZE);
    const qCount = chunkQs.length;
    const durationMins = Math.max(3, Math.ceil(qCount * 0.6));
    const setNum = safeChunkIdx + 1;
    const chunkTitle =
      totalChunks > 1
        ? `${state.activeSubject} Mistake Drill - Set ${setNum}`
        : `${state.activeSubject} Error Rehabilitation Node`;

    document.getElementById("briefingSubjectBadge").innerText = `${state.activeSubject.toUpperCase()} MISTAKE VAULT`;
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
      ? [...(state.userStarredQuestions || [])]
      : actions.getStarredTelemetry(state.activeSubject, state.activeStarredTopicFilter).filteredStarred;
    if (!pool.length) {
      return actions.showAppNoticeModal(
        "No Starred Questions",
        "Empty Starred Deck",
        "Tap ☆ on any question while studying to save it here.",
        "⭐",
        "Dismiss"
      );
    }

    const CHUNK_SIZE = 25;
    const totalChunks = Math.max(1, Math.ceil(pool.length / CHUNK_SIZE));
    const safeChunkIdx = Math.min(state.activeStarredChunkIndex, totalChunks - 1);
    const chunkQs = pool.slice(safeChunkIdx * CHUNK_SIZE, (safeChunkIdx + 1) * CHUNK_SIZE);
    const qCount = chunkQs.length;
    const durationMins = Math.max(3, Math.ceil(qCount * 0.6));
    const setNum = safeChunkIdx + 1;
    const scopeLabel = isCrossSubject
      ? "Cross-Subject"
      : isTopicScoped
        ? state.activeStarredTopicFilter
        : state.activeStarredTopicFilter !== "all"
          ? state.activeStarredTopicFilter
          : state.activeSubject;
    const chunkTitle = totalChunks > 1 ? `${scopeLabel} Starred - Set ${setNum}` : `${scopeLabel} Starred Questions`;

    document.getElementById("briefingSubjectBadge").innerText = isCrossSubject
      ? "CROSS-SUBJECT STARRED BANK"
      : isTopicScoped
        ? "TOPIC STARRED BANK"
        : `${state.activeSubject.toUpperCase()} STARRED VAULT`;
    const statusBadge = document.getElementById("briefingStatusBadge");

    statusBadge.className = "briefing-status-tag status-progress";
    statusBadge.innerText = isCrossSubject ? `${pool.length} TOTAL` : `${qCount} STARRED`;
    document.getElementById("briefingQuestionsMeta").innerHTML = `${docSvg} ${qCount} Qs (Set ${setNum} of ${totalChunks})`;
    document.getElementById("briefingScoreMeta").innerText = isCrossSubject
      ? `${new Set(pool.map((s) => (s.subject || "General Studies").trim())).size} Subjects • High-Yield Revision`
      : `High-Yield Revision • Zero Vault Conflict`;
    document.getElementById("briefingSetTitle").innerText = chunkTitle;
    document.getElementById("briefingDurationMeta").innerHTML = `${clockSvg} ${durationMins}m`;

    if (totalChunks > 1) {
      const titleGroup = modal.querySelector(".briefing-title-group");
      if (titleGroup) {
        const pillsHtml = Array.from({ length: totalChunks }, (_, idx) => {
          const cnt = Math.min(CHUNK_SIZE, pool.length - idx * CHUNK_SIZE);
          return `<button type="button" class="briefing-chunk-pill ${idx === safeChunkIdx ? "active" : ""}" onclick="openMissionBriefingModal(${testId}, false, ${idx}, '${String(state.activeStarredTopicFilter || "all").replace(/'/g, "\\'")}')">Set ${idx + 1} (${cnt})</button>`;
        }).join("");
        titleGroup.insertAdjacentHTML("beforeend", `<div id="briefingChunkSelector" class="briefing-chunk-pills">${pillsHtml}</div>`);
      }
    }
  } else {
    const meta = actions.getSetScoreMeta(testId);
    const setCat = meta.setCat;
    if (!setCat) return;

    const { qCount, duration: durationMins, attempts, isAtt, bestScore, maxMarks, bestPct: pct } = meta;

    document.getElementById("briefingSubjectBadge").innerText = (
      setCat.subject ||
      state.activeSubject ||
      "GENERAL STUDIES"
    ).toUpperCase();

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
    let resolvedSnap = state.lastAttemptWeakCache.get(tidKey) || null;
    if (isAtt && !state.lastAttemptWeakCache.has(tidKey)) {
      const fetchPromise = actions.fetchLatestWeakSnapshot(testId);
      const raced = await Promise.race([
        fetchPromise.then((snap) => ({ done: true, snap })),
        new Promise((resolve) => setTimeout(() => resolve({ done: false, snap: null }), 180))
      ]);
      if (scopeSeq !== _briefingScopeFetchSeq || String(activeBriefingTestId) !== tidKey) return;
      if (raced.done) {
        resolvedSnap = raced.snap;
      } else {
        fetchPromise.then((snap) => {
          if (scopeSeq !== _briefingScopeFetchSeq || String(activeBriefingTestId) !== tidKey) return;
          if (snap) renderBriefingScopeBar(testId, qCount, snap);
        });
      }
    }
    renderBriefingScopeBar(testId, qCount, resolvedSnap);
  }

  modal.style.setProperty("display", "flex", "important");
  modal.style.pointerEvents = "auto";
}

export function closeMissionBriefingModal(preserveSprint = false) {
  _briefingScopeFetchSeq++;
  activeBriefingScope = "all";
  activeBriefingScopeMeta = null;
  if (!preserveSprint) setSprintTimerSetting(0);
  const scopeBarEl = document.getElementById("briefingScopeBar");
  if (scopeBarEl) {
    scopeBarEl.style.display = "none";
    scopeBarEl.dataset.sig = "";
  }
  renderBriefingAttemptHistory(null);
  const modal = document.getElementById("missionBriefingModal");
  if (modal) {
    modal.style.setProperty("display", "none", "important");
    modal.style.pointerEvents = "none";
    modal.querySelector(".mission-briefing-sheet")?.classList.remove("theme-mistake-briefing");
    resetBriefingExamCardState(modal);
  }
  activeBriefingTestId = null;
}

export function executeBriefingMode(mode) {
  const tId = activeBriefingTestId;
  const chosenScope = activeBriefingScope || "all";
  const normalizedMode = mode === "flashcard" || mode === "flashcards" ? "flashcards" : mode;

  if (tId > 0 && normalizedMode === "exam" && chosenScope !== "all") {
    setBriefingScope("all");
    return;
  }

  closeMissionBriefingModal(normalizedMode === "exam");
  if (tId === null || tId === undefined) return;

  if (tId === -1) {
    actions.launchBoosterMode(normalizedMode);
  } else if (tId === -3) {
    actions.launchSubjectMistakeMode(normalizedMode);
  } else if (tId === -4 || tId === -5 || tId === -7) {
    actions.launchStarredBankMode(normalizedMode, tId === -5, tId === -7);
  } else {
    if (normalizedMode === "exam") {
      launchAssessment(tId);
    } else {
      launchPracticeMode(tId, normalizedMode, null, chosenScope);
    }
  }
}

// Global inline-handler bindings
window.toggleBriefingAttemptHistory = toggleBriefingAttemptHistory;
window.setBriefingScope = setBriefingScope;
window.openMissionBriefingModal = openMissionBriefingModal;
window.closeMissionBriefingModal = closeMissionBriefingModal;
window.executeBriefingMode = executeBriefingMode;
