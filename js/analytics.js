import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { getLocalDateString, getAttemptLocalDate, isSunday } from "./utils.js";
import { state, actions } from "./state.js";

let subjectRadarChartInstance = null;
let activeTacticalDate = null;
let cachedWeeklyContext = null;
let _isFetchingStats = false;
let _carouselsBound = false;

// 📈 DYNAMIC SPARKLINE SVG GENERATOR
function drawSparkline(id, data, color) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!data?.length) return (el.innerHTML = "");
  const max = Math.max(...data, 1),
    min = Math.min(...data, 0),
    range = Math.max(max - min, 1);
  const len = Math.max(data.length - 1, 1);
  const pts = data.map((v, i) => `${(i / len) * 60},${28 - ((v - min) / range) * 22}`).join(" ");
  el.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 60 30" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// 🚀 TOP STATS & SPARKLINES RENDERER
function renderAnalyticsTopStats(telemetry) {
  const { accVal, nCorr, nIncorr, streak, avgSpd, accTrends, speedTrends, attMap } = telemetry;

  actions.updateHeaderBadges(streak, accVal);

  const eAcc = document.getElementById("statAccuracy");
  if (eAcc)
    eAcc.innerHTML = `<div style="display:flex; align-items:baseline; gap:6px;"><span>${accVal}%</span><span style="font-size:10px; font-weight:700; color:var(--success-dark); font-family:var(--font-family);">+${nCorr}</span><span style="font-size:10px; font-weight:700; color:var(--danger-dark); font-family:var(--font-family);">-${nIncorr}</span></div>`;

  const eStr = document.getElementById("statStreak");
  if (eStr)
    eStr.innerHTML = `<div style="display:flex; align-items:baseline; gap:6px;"><span>${streak} 🔥</span><span style="font-size:10px; font-weight:700; color:var(--tcs-blue-accent); font-family:var(--font-family); text-transform:uppercase;">${streak > 2 ? "Consistent" : "Starting"}</span></div>`;

  const eSpd = document.getElementById("statSpeed");
  if (eSpd)
    eSpd.innerHTML = `<div style="display:flex; align-items:baseline; gap:6px;"><span>${avgSpd}s</span><span style="font-size:10px; font-weight:700; color:var(--tcs-blue-accent); font-family:var(--font-family); text-transform:uppercase;">${avgSpd <= 15 ? "Rapid" : avgSpd > 35 ? "Thorough" : "Balanced"}</span></div>`;

  drawSparkline("sparkAccuracy", accTrends.slice(-10), "var(--tcs-blue-accent)");
  drawSparkline("sparkStreak", Object.keys(attMap).sort().slice(-10).map((d) => attMap[d] || 0), "var(--warning)");
  drawSparkline("sparkSpeed", speedTrends.slice(-10), "var(--success)");
}

function getTacticalStatsForDate(d, atts = [], attMap = {}) {
  const isToday = d === getLocalDateString();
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
      dSecs += a.time_spent_seconds || 0;

      const tidNum = Number(a.test_id);
      if (tidNum > 0) {
        dAttemptedTests.add(String(tidNum));
        const cat = state.catalogMap.get(String(tidNum));
        const tQs = cat ? cat.total_questions || 10 : c + ic || 10;
        const maxM = tQs * 2;
        const pct = maxM > 0 ? (parseFloat(a.score || 0) / maxM) * 100 : 0;
        if (pct >= 100) dMasteredTests.add(String(tidNum));
      } else if (tidNum < 0 && c + ic > 0) {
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
  (state.userWeakQuestions || []).forEach((q) => {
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

export function switchTacticalDate(targetDate) {
  if (!cachedWeeklyContext || !cachedWeeklyContext.past7.includes(targetDate)) return;
  if (activeTacticalDate === targetDate && document.getElementById("tacticalSheetCard")) return;
  activeTacticalDate = targetDate;
  renderWeeklyConsistencyTrack(cachedWeeklyContext, true);
}

export function stepTacticalDate(dir) {
  if (!cachedWeeklyContext) return;
  const { past7 } = cachedWeeklyContext;
  const currIdx = past7.indexOf(activeTacticalDate || past7[0]);
  if (currIdx === -1) return;
  const nextIdx = currIdx - dir;
  if (nextIdx >= 0 && nextIdx < past7.length) {
    switchTacticalDate(past7[nextIdx]);
  }
}

function buildTacticalSheetViewData(context, currIdx) {
  const { attMap = {}, past7 = [], atts = [] } = context;
  const canStepBack = currIdx < past7.length - 1;
  const canStepForward = currIdx > 0;

  let dateLabel = "Today";
  if (currIdx === 1) {
    dateLabel = "Yesterday";
  } else if (currIdx > 1) {
    const dObj = new Date(`${activeTacticalDate}T00:00:00`);
    dateLabel = dObj.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
  }

  const dStats = getTacticalStatsForDate(activeTacticalDate, atts, attMap);
  const isToday = dStats.isToday;
  const titleText = `🎯 ${isToday ? "Today's" : currIdx === 1 ? "Yesterday's" : dateLabel} Balance Sheet`;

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
  } else if (dStats.dGross > 0 && dStats.dBleed / dStats.dGross > 0.2) {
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

  const formatNetVal = dStats.dNet > 0 ? `+${dStats.dNet.toFixed(1)}` : dStats.dNet < 0 ? `${dStats.dNet.toFixed(1)}` : "0.0";
  const netColorStyle = dStats.dNet > 0 ? "color:var(--success-dark);" : dStats.dNet < 0 ? "color:var(--danger-dark);" : "color:var(--text-main);";
  const accColorStyle = dStats.dAcc >= 80 ? "color:var(--success-dark);" : dStats.dAcc >= 60 ? "color:var(--warning-dark);" : "color:var(--danger-dark);";

  const bentoHtml = `
    <div class="today-bento-cell">
      <span class="today-bento-label">Sets Attempted</span>
      <strong class="today-bento-value" style="color:var(--tcs-blue-accent);">${dStats.dSetsAttempted} ${dStats.dSetsAttempted === 1 ? "Set" : "Sets"}</strong>
      <span class="today-bento-sub">${dStats.dMasteredCount} Mastered • ${dStats.dSetsAttempted > 0 ? `Avg ${dStats.dAvgQsPerSet} Qs/Set` : "0 Avg"}</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Questions Solved</span>
      <strong class="today-bento-value" style="color:var(--text-main);">${dStats.dQAttempted} Qs</strong>
      <span class="today-bento-sub">${dStats.dCorr} Correct • ${dStats.dIncorr} Wrong</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Daily Strike-Rate</span>
      <strong class="today-bento-value" style="${accColorStyle}">${dStats.dAcc}%</strong>
      <span class="today-bento-sub">${dStats.dQAttempted > 0 ? `${dStats.dCorr}/${dStats.dQAttempted} Hit Ratio` : "No attempts"}</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Net Realized P&L</span>
      <strong class="today-bento-value" style="${netColorStyle}">${formatNetVal}</strong>
      <span class="today-bento-sub">+${dStats.dGross.toFixed(1)} Earned • -${dStats.dBleed.toFixed(1)} Bleed</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Time & Solving Pace</span>
      <strong class="today-bento-value" style="color:var(--tcs-blue-accent);">${dStats.dMins >= 60 ? `${Math.floor(dStats.dMins / 60)}h ${dStats.dMins % 60}m` : `${dStats.dMins}m`}</strong>
      <span class="today-bento-sub">${dStats.dAvgPace > 0 ? `Avg ${dStats.dAvgPace}s/Q` : "No timer logged"}</span>
    </div>

    <div class="today-bento-cell">
      <span class="today-bento-label">Vault Recovery Delta</span>
      <strong class="today-bento-value" style="color:var(--success-dark);">${dStats.dPromoted > 0 ? `+${dStats.dPromoted}` : "0"} Promoted</strong>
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

    extra.querySelectorAll(".weekly-node-col[data-date]").forEach((col) => {
      col.classList.toggle("node-active-day", col.dataset.date === activeTacticalDate);
    });
    return;
  }

  const dots = past7
    .slice()
    .reverse()
    .map((d) => {
      const mins = attMap[d] || 0;
      const qCount = dailyQuestionsMap[d] || 0;
      const localDateObj = new Date(`${d}T00:00:00`);
      const dayLabel = localDateObj.toLocaleDateString("en-US", { weekday: "narrow" });
      const dateFormatted = localDateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const isActive = d === activeTacticalDate;

      let nodeClass = "node-tier-inactive";
      let nodeIcon = "•";
      let hoverTitle = `${dateFormatted}: Rest / Inactive`;

      const isThisToday = d === todayStr;
      const isSundayCentury = isThisToday && isSunday() && state.dailyPerf?.is_century_hit;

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
      <div class="weekly-node-col ${isActive ? "node-active-day" : ""}" data-date="${d}" onclick="switchTacticalDate('${d}')" title="Tap to view ${dateFormatted} metrics">
        <span class="weekly-node-day">${dayLabel}</span>
        <span class="weekly-track-node ${nodeClass}" title="${hoverTitle}">${nodeIcon}</span>
      </div>
    `;
    })
    .join("");

  let last7Mins = 0;
  past7.forEach((d) => {
    last7Mins += attMap[d] || 0;
  });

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
        <span style="font-size:11px; font-weight:700; color:var(--tcs-blue-accent); font-family:var(--font-mono);">${Object.keys(attMap).filter((d) => past7.includes(d)).length} / 7 Days Active</span>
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
    let tStartX = 0,
      tStartY = 0,
      tStartTime = 0;

    cardEl.addEventListener(
      "touchstart",
      (e) => {
        tStartX = e.touches[0].clientX;
        tStartY = e.touches[0].clientY;
        tStartTime = Date.now();
      },
      { passive: true }
    );

    cardEl.addEventListener(
      "touchend",
      (e) => {
        const diffX = e.changedTouches[0].clientX - tStartX;
        const diffY = e.changedTouches[0].clientY - tStartY;
        const duration = Date.now() - tStartTime;

        if (Math.abs(diffX) > 40 && Math.abs(diffX) > Math.abs(diffY) * 1.2 && duration < 500) {
          if (diffX < 0) stepTacticalDate(-1);
          else stepTacticalDate(1);
        }
      },
      { passive: true }
    );
  }
}

// 🚀 SYLLABUS, DOMAIN INSIGHTS & RADAR VIEW RENDERER
function renderDomainCompetencyMatrix(matrixData) {
  const { subStats, attemptedTests, masteredTests } = matrixData;

  const totalCatalogCount = state.catalogData.length || 1;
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

    const cand = state.currentCandidate;
    const rawExamDate = cand?.target_exam_date || (cand?.roll_number ? appStorage.get("target_exam_date_" + cand.roll_number, "") : "");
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
        const examLabel = (cand?.target_exam || "Target Exam").trim();
        paceStrip.innerHTML = `<span>🎯 <strong>${examLabel}:</strong> ${daysLeft}d left • ${unattemptedSetsCount} sets left → <strong>${setsPerDay} set${setsPerDay === 1 ? "" : "s"}/day</strong></span><span class="syllabus-pace-badge">${daysLeft} DAYS LEFT</span>`;
      }
    }
  }

  let bestSub = null,
    worstSub = null;
  Object.entries(subStats).forEach(([name, data]) => {
    const acc = data.max > 0 ? (data.earned / data.max) * 100 : 0;
    const info = { name, acc, ...data };
    if (!bestSub || info.acc > bestSub.acc) bestSub = info;
    if (!worstSub || info.acc < worstSub.acc) worstSub = info;
  });

  const iS = document.getElementById("insightStrong");
  if (iS)
    iS.innerHTML =
      bestSub?.sets > 0
        ? `<div style="display:flex; justify-content:space-between; align-items:center;"><strong>🔥 Strongest Domain: ${bestSub.name}</strong><span style="font-weight:800; font-family:var(--font-mono); color:var(--success-dark);">${Math.round(bestSub.acc)}%</span></div><div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">High strike-rate across ${bestSub.sets} unique sets (${bestSub.correct} correct answers).</div>`
        : `<strong>🔥 Strongest:</strong> Complete sets to identify your core strength.`;

  const iW = document.getElementById("insightWeak");
  if (iW)
    iW.innerHTML =
      worstSub?.sets > 0
        ? `<div style="display:flex; justify-content:space-between; align-items:center;"><strong>⚠️ Priority Focus: ${worstSub.name}</strong><span style="font-weight:800; font-family:var(--font-mono); color:var(--danger-dark);">${Math.round(worstSub.acc)}%</span></div><div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">Negative penalty bleed: <strong style="color:var(--danger-dark);">-${(worstSub.incorrect * 0.5).toFixed(1)} Marks</strong> (${worstSub.incorrect} wrong in best attempts). Curtail guesswork here.</div>`
        : `<strong>⚠️ Priority Focus:</strong> Attempt diagnostic assessments to flag weaker domains.`;

  const subList = actions.getSortedCatalogSubjects().map((s) => {
    const st = subStats[s] || { earned: 0, max: 0, sets: 0 };
    return { subject: s, pct: st.max > 0 ? Math.max(0, Math.round((st.earned / st.max) * 100)) : 0 };
  });

  const gView = document.getElementById("gridViewport");
  if (gView) {
    gView.innerHTML = subList
      .map(
        (item) => `
      <div class="micro-domain-chip">
        <div class="micro-chip-top">
          <span class="micro-chip-title" title="${item.subject}">${item.subject}</span>
          <span class="micro-chip-val">${item.pct}%</span>
        </div>
        <div class="micro-chip-bar">
          <div class="micro-chip-fill" style="width: ${item.pct}%;"></div>
        </div>
      </div>
    `
      )
      .join("");
  }

  const isAnalyticsVisible = document.getElementById("viewAnalytics")?.style.display === "flex";
  const rCanvas = document.getElementById("subjectRadarChart");
  if (rCanvas && window.Chart && isAnalyticsVisible) {
    const isDark = document.body.classList.contains("dark-theme"),
      gColor = isDark ? "rgba(148, 163, 184, 0.15)" : "rgba(15, 23, 42, 0.08)",
      aColor = isDark ? "#38bdf8" : "#2563eb";

    if (subjectRadarChartInstance) subjectRadarChartInstance.destroy();
    subjectRadarChartInstance = new window.Chart(rCanvas, {
      type: "radar",
      data: {
        labels: subList.map((s) => (s.subject.length > 12 ? s.subject.substring(0, 10) + ".." : s.subject)),
        datasets: [
          {
            label: "Competency %",
            data: subList.map((s) => s.pct),
            backgroundColor: isDark ? "rgba(56, 189, 248, 0.25)" : "rgba(37, 99, 235, 0.18)",
            borderColor: aColor,
            borderWidth: 2,
            pointBackgroundColor: aColor,
            pointRadius: 3
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          r: {
            angleLines: { color: gColor },
            grid: { color: gColor },
            pointLabels: { color: isDark ? "#94a3b8" : "#475569", font: { size: 10, weight: "700" } },
            suggestedMin: 0,
            suggestedMax: 100,
            ticks: { display: false, stepSize: 25 }
          }
        }
      }
    });
  }
}

export function scrollMasterySlide(index) {
  const track = document.getElementById("masteryCarouselTrack");
  if (!track) return;
  track.scrollTo({ left: index * (track.offsetWidth || 1), behavior: "smooth" });
}

export function scrollBleedSlide(index) {
  const track = document.getElementById("bleedCarouselTrack");
  if (!track) return;
  track.scrollTo({ left: index * (track.offsetWidth || 1), behavior: "smooth" });
}

export function initAnalyticsCarousels() {
  if (_carouselsBound) return;
  _carouselsBound = true;

  const mTrack = document.getElementById("masteryCarouselTrack");
  const mDot0 = document.getElementById("masteryDot0");
  const mDot1 = document.getElementById("masteryDot1");
  if (mTrack && mDot0 && mDot1) {
    mTrack.addEventListener(
      "scroll",
      () => {
        const width = mTrack.offsetWidth || 1;
        const idx = Math.round(mTrack.scrollLeft / width);
        mDot0.classList.toggle("active", idx === 0);
        mDot1.classList.toggle("active", idx !== 0);
        if (idx === 0 && subjectRadarChartInstance) {
          try {
            subjectRadarChartInstance.resize();
          } catch (e) {}
        }
      },
      { passive: true }
    );
  }

  const bTrack = document.getElementById("bleedCarouselTrack");
  const bDot0 = document.getElementById("bleedDot0");
  const bDot1 = document.getElementById("bleedDot1");
  if (bTrack && bDot0 && bDot1) {
    bTrack.addEventListener(
      "scroll",
      () => {
        const width = bTrack.offsetWidth || 1;
        const idx = Math.round(bTrack.scrollLeft / width);
        bDot0.classList.toggle("active", idx === 0);
        bDot1.classList.toggle("active", idx !== 0);
      },
      { passive: true }
    );
  }
}

function renderAuditAndRetentionEngines(totals = {}, subStats = {}) {
  const nCorr = totals.nCorr || 0;
  const nIncorr = totals.nIncorr || 0;
  const totalQ = totals.totalQ || nCorr + nIncorr;

  let totalMistakes = 0,
    masteredMistakes = 0,
    loopMistakes = 0,
    unaddressedMistakes = 0;
  if (Array.isArray(state.userWeakQuestions)) {
    for (const q of state.userWeakQuestions) {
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

  const grossEarned = nCorr * 2.0;
  const penaltyBleed = nIncorr * 0.5;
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
  Object.values(subStats || {}).forEach((st) => {
    regularQuestionsTotal += (st.max || 0) / 2;
    regularQuestionsAttempted += (st.correct || 0) + (st.incorrect || 0);
  });
  const skippedQuestionsCount = Math.max(0, regularQuestionsTotal - regularQuestionsAttempted);
  const skipRatePct = regularQuestionsTotal > 0 ? ((skippedQuestionsCount / regularQuestionsTotal) * 100).toFixed(1) : "0.0";
  const skipDisciplineLabel =
    regularQuestionsTotal === 0
      ? "No Data"
      : parseFloat(skipRatePct) <= 15
        ? "High Commitment"
        : parseFloat(skipRatePct) <= 35
          ? "Selective Skip"
          : "Heavy Skipping";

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

  const matrixContainer = document.getElementById("subjectLeakMatrixContainer");
  const subjectList = Object.entries(subStats)
    .map(([name, data]) => {
      const wrong = data.incorrect || 0;
      const correct = data.correct || 0;
      const attempted = correct + wrong;
      const loss = Math.round(wrong * 0.5 * 100) / 100;
      const errorRate = attempted > 0 ? Math.round((wrong / attempted) * 100) : 0;
      return { name, wrong, correct, loss, attempted, errorRate };
    })
    .filter((s) => s.attempted > 0)
    .sort((a, b) => {
      if (b.loss !== a.loss) return b.loss - a.loss;
      return b.errorRate - a.errorRate;
    });

  if (matrixContainer) {
    if (subjectList.length === 0) {
      matrixContainer.innerHTML = `<div style="text-align:center; padding:12px; font-size:11px; color:var(--text-muted);">Attempt mock sets to map subject-wise penalties.</div>`;
    } else {
      matrixContainer.innerHTML = subjectList
        .map((item) => {
          let riskClass = "risk-safe";
          let riskLabel = "Safe";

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
        })
        .join("");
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
      dNote.className = `bleed-verdict-card ${isCritical ? "verdict-danger" : "verdict-warning"}`;
      dNote.innerHTML = `
        <div class="verdict-header">
          <span class="verdict-status-pill ${isCritical ? "pill-danger" : "pill-warning"}">⚠️ PRIMARY TARGET: ${worstSub.name.toUpperCase()}</span>
          <span class="verdict-metric-pill ${isCritical ? "pill-metric-danger" : "pill-metric-warning"}">-${formatScore(worstSub.loss)} MARKS</span>
        </div>
        <div class="verdict-body">
          Biggest score leak is occurring in <strong>${worstSub.name}</strong> (${worstSub.wrong} wrong attempts). Skipping doubtful questions here will instantly improve your net cutoff.
        </div>
      `;
    }
  }
}

// 🚀 LEAN ORCHESTRATOR: FETCH STUDENT ANALYTICS
export async function fetchStudentAnalytics(isSilent = false) {
  if (_isFetchingStats || !state.currentCandidate?.roll_number) return;
  _isFetchingStats = true;

  try {
    const todayStr = getLocalDateString();
    const roll = state.currentCandidate.roll_number;

    const [histDesc, attendanceRes] = await Promise.all([
      actions.syncAttemptHistory(false),
      supabaseClient.from("daily_attendance").select("study_date, total_minutes_spent").eq("student_roll", roll)
    ]);

    const atts = [...(histDesc || [])].reverse();
    const attnd = attendanceRes.data || [];

    const bestMap = {};
    let totalSecs = 0,
      nCorr = 0,
      nIncorr = 0;
    const speedTrends = [];
    const accTrends = [];
    const dailyQuestionsMap = {};
    const dailyEfficiencyMap = {};
    const dailyDedupMap = {};

    atts.forEach((a) => {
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
      const isAttSunday = dStr ? new Date(`${dStr}T00:00:00`).getDay() === 0 : false;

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
      perSetMap.forEach((entry) => {
        dailyQuestionsMap[dStr] = (dailyQuestionsMap[dStr] || 0) + entry.qs;
        dailyEfficiencyMap[dStr].qs += entry.qs;
        dailyEfficiencyMap[dStr].correct += entry.correct;
        dailyEfficiencyMap[dStr].secs += entry.secs;
      });
    });

    dailyQuestionsMap[todayStr] = Math.max(dailyQuestionsMap[todayStr] || 0, state.dailyPerf?.total_questions_attempted || 0);

    const subStats = {};
    const masteredTests = new Set();
    const attemptedTests = new Set();
    let portfolioCorrect = 0;
    let portfolioIncorrect = 0;

    Object.values(bestMap).forEach((a) => {
      if (Number(a.test_id) <= 0) return;

      const cat = state.catalogMap.get(String(a.test_id));
      const subj = (cat?.subject || a.subject || "General Studies").trim();
      const tQs = cat ? cat.total_questions || 10 : (a.total_correct || 0) + (a.total_incorrect || 0) || 10;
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
    if (roll) appStorage.set("cache_accuracy_" + roll, accVal);

    const attMap = {};
    const past7 = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      past7.push(getLocalDateString(dt));
    }
    attnd.forEach((r) => {
      attMap[r.study_date] = r.total_minutes_spent || 0;
    });

    const streak = state.dailyPerf?.streak_count || 0;

    cachedWeeklyContext = {
      attMap,
      past7,
      todayStr,
      dailyQuestionsMap,
      atts
    };

    if (isSilent && document.getElementById("viewAnalytics")?.style.display !== "flex") {
      actions.updateHeaderBadges(streak, accVal);
      return;
    }
    renderAnalyticsTopStats({ accVal, nCorr, nIncorr, streak, avgSpd, accTrends, speedTrends, attMap });
    renderWeeklyConsistencyTrack(cachedWeeklyContext);
    renderDomainCompetencyMatrix({ subStats, attemptedTests, masteredTests });
    renderAuditAndRetentionEngines(
      { nCorr: portfolioCorrect, nIncorr: portfolioIncorrect, totalQ: portfolioCorrect + portfolioIncorrect },
      subStats
    );
    renderHeatmap(attMap, dailyEfficiencyMap);
  } catch (err) {
    console.error("Analytics Error:", err);
  } finally {
    _isFetchingStats = false;
  }
}

// 🗓️ 30-DAY VOLUME × EFFICIENCY HEATMAP ENGINE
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

  const rawQuality = accRatio * 0.75 + paceRatio * 0.25;
  const effPct = Math.round(rawQuality * 100);
  const qualityMult = 0.35 + rawQuality * 0.75;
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
    document.addEventListener(
      "touchstart",
      (e) => {
        if (!e.target.closest(".heatmap-cell")) hideTooltip();
      },
      { passive: true }
    );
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
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dateStr = getLocalDateString(d);
    const displayDate = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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
      const h = Math.floor(mins / 60),
        rm = mins % 60;
      const timeLabel = mins === 0 ? "0m" : h > 0 ? `${h}h ${rm}m` : `${rm}m`;

      if (dayStat.qs > 0) {
        const effColor = effQs >= 370 ? "var(--success)" : effQs >= 165 ? "var(--tcs-blue-accent)" : "var(--warning-dark)";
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

      let idealLeft = r.left + r.width / 2;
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
    statsStrip.innerText =
      effDaysMonth > 0
        ? `${activeDaysMonth}/30 Days • ${totalQsMonth} Qs • Avg ${avgEff}% Eff`
        : `${h}h ${m}m Active • ${activeDaysMonth}/30 Days Logged`;
  }

  const scrollWrapper = container.closest(".heatmap-scroll-wrapper") || container.parentElement || container;
  if (scrollWrapper) {
    requestAnimationFrame(() => {
      scrollWrapper.scrollLeft = scrollWrapper.scrollWidth;
    });
  }
}

// 📱 MOBILE ANALYTICS SEGMENTED CONTROLLER
export function switchAnalyticsTab(tabKey) {
  const grid = document.querySelector(".advanced-analytics-grid");
  const btnDomains = document.getElementById("btnAnalyticsTabDomains");
  const btnAudit = document.getElementById("btnAnalyticsTabAudit");

  if (!grid) return;

  if (tabKey === "audit") {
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
}

// Global inline-handler bindings
window.switchTacticalDate = switchTacticalDate;
window.stepTacticalDate = stepTacticalDate;
window.scrollMasterySlide = scrollMasterySlide;
window.scrollBleedSlide = scrollBleedSlide;
window.switchAnalyticsTab = switchAnalyticsTab;
