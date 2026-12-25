import { supabaseClient } from "./config.js";
import { shuffleArray, parseQuestionOptions, getNormalizedCorrectAnswerId } from "./utils.js";
import { state, actions } from "./state.js";

const customMockConfig = {
  selectedSubjects: {},
  poolFilter: "all",
  orderMode: "mixed"
};

function getCustomMockPoolStats(subName, poolFilter = "all") {
  const clean = (subName || "General Studies").trim().toLowerCase();
  if (poolFilter === "starred") {
    const starredItems = (state.userStarredQuestions || []).filter(
      (s) => (s.subject || "General Studies").trim().toLowerCase() === clean
    );
    const distinctSets = new Set(starredItems.map((s) => String(s.test_id || "")).filter(Boolean));
    return {
      matchingSets: [],
      starredItems,
      setCount: distinctSets.size,
      totalQuestions: starredItems.length
    };
  }
  const allSets = state.catalogBySubjectMap.get(clean) || [];
  const matchingSets = allSets.filter((s) => {
    const isAtt = actions.getSetScoreMeta(s.test_id).isAtt;
    if (poolFilter === "unattempted") return !isAtt;
    if (poolFilter === "attempted") return isAtt;
    return true;
  });
  const totalQuestions = matchingSets.reduce((sum, s) => sum + (s.total_questions || 10), 0);
  return { matchingSets, setCount: matchingSets.length, totalQuestions };
}

export function openCustomMockModal() {
  if (!state.catalogData.length) {
    return actions.showAppNoticeModal(
      "Catalog Loading",
      "Please Wait",
      "Subject catalog is still loading. Try again in a moment.",
      "⏳",
      "Dismiss"
    );
  }

  const subjects = actions.getSortedCatalogSubjects();
  Object.keys(customMockConfig.selectedSubjects).forEach((k) => {
    if (!subjects.includes(k)) delete customMockConfig.selectedSubjects[k];
  });

  let modal = document.getElementById("customMockModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "customMockModal";
    modal.className = "tcs-modal-overlay";
    modal.style.zIndex = "3250";
    modal.onclick = (e) => {
      if (e.target === modal) closeCustomMockModal();
    };
    document.body.appendChild(modal);
  }

  modal.style.setProperty("display", "flex", "important");
  modal.style.pointerEvents = "auto";
  renderCustomMockModalBody();
}

export function closeCustomMockModal() {
  const modal = document.getElementById("customMockModal");
  if (modal) {
    modal.style.setProperty("display", "none", "important");
    modal.style.pointerEvents = "none";
  }
}

export function setCustomMockPoolFilter(poolKey) {
  customMockConfig.poolFilter = poolKey || "all";
  renderCustomMockModalBody();
}

export function setCustomMockOrderMode(orderKey) {
  customMockConfig.orderMode = orderKey || "mixed";
  renderCustomMockModalBody();
}

export function toggleCustomMockSubject(subName) {
  if (customMockConfig.selectedSubjects[subName]) {
    delete customMockConfig.selectedSubjects[subName];
  } else {
    const activeCount = Object.keys(customMockConfig.selectedSubjects).length;
    if (activeCount >= 6) {
      return actions.showSelectionToast("⚠️ Maximum 6 subjects allowed per mock");
    }
    customMockConfig.selectedSubjects[subName] = 25;
  }
  renderCustomMockModalBody();
}

export function updateCustomMockSubjectCount(subName, countVal) {
  const num = parseInt(countVal, 10) || 25;
  customMockConfig.selectedSubjects[subName] = num;
  renderCustomMockModalBody();
}

function renderCustomMockModalBody() {
  const modal = document.getElementById("customMockModal");
  if (!modal || modal.style.display === "none") return;

  const subjects = actions.getSortedCatalogSubjects();

  let selectedSubCount = 0;
  let totalTargetQs = 0;

  const rowsHtml = subjects
    .map((subName) => {
      const safeSub = subName.replace(/'/g, "\\'");
      const poolStats = getCustomMockPoolStats(subName, customMockConfig.poolFilter);
      const isSelected = Boolean(customMockConfig.selectedSubjects[subName]);
      const chosenCount = customMockConfig.selectedSubjects[subName] || 25;
      const effectiveQs = Math.min(chosenCount, poolStats.totalQuestions);

      if (isSelected && effectiveQs > 0) {
        selectedSubCount++;
        totalTargetQs += effectiveQs;
      }

      const countOptions = [10, 15, 20, 25, 30, 40, 50]
        .map((val) => `<option value="${val}" ${chosenCount === val ? "selected" : ""}>${val} Qs</option>`)
        .join("");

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
    })
    .join("");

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
  const footerHint =
    selectedSubCount === 0
      ? "Select 1+ subject"
      : selectedSubCount === 1
        ? "All-topics sectional mix"
        : "Multi-subject full paper";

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

function pickBalancedByTopic(items, limit, getTopicFn) {
  if (!Array.isArray(items) || items.length <= limit) return shuffleArray(items || []);
  const buckets = new Map();
  items.forEach((item) => {
    const key = String(getTopicFn(item) || "General").trim().toLowerCase();
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  });
  const topicQueues = shuffleArray(Array.from(buckets.values()).map((arr) => shuffleArray(arr)));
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

export async function launchCustomMultiSubjectMock() {
  const launchBtn = document.getElementById("btnLaunchCustomMock");
  if (launchBtn) {
    launchBtn.innerText = "Compiling Paper...";
    launchBtn.disabled = true;
  }

  try {
    const subjects = actions.getSortedCatalogSubjects();

    let compiledQuestions = [];
    const sectionsMeta = [];
    const seenQIds = new Set();

    if (customMockConfig.poolFilter === "starred") {
      const starredPlan = [];
      const allPickedMeta = [];
      subjects.forEach((subName) => {
        if (!customMockConfig.selectedSubjects[subName]) return;
        const targetCount = customMockConfig.selectedSubjects[subName] || 25;
        const poolStats = getCustomMockPoolStats(subName, "starred");
        if (!poolStats.starredItems?.length) return;
        const picked = pickBalancedByTopic(poolStats.starredItems, targetCount, (m) => m.topic);
        starredPlan.push({ subName, picked });
        allPickedMeta.push(...picked);
      });

      if (starredPlan.length < 1) {
        throw new Error("Please select at least 1 subject with starred questions.");
      }

      await actions.hydrateStarredQuestionIds(allPickedMeta.map((m) => m.question_id));

      starredPlan.forEach(({ subName, picked }) => {
        const subQuestions = [];
        picked.forEach((meta, i) => {
          const qIdStr = String(meta.question_id);
          if (seenQIds.has(qIdStr)) return;
          const qData = state._questionHydrationCache.get(qIdStr);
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
      const activeSelectedCount = subjects.filter((s) => Boolean(customMockConfig.selectedSubjects[s])).length;
      const isSingleSubject = activeSelectedCount === 1;
      const maxSetsPerSubject = isSingleSubject ? 12 : Math.max(4, Math.floor(24 / Math.max(1, activeSelectedCount)));
      const plan = [];
      const pickedTestMetaMap = new Map();

      subjects.forEach((subName) => {
        if (!customMockConfig.selectedSubjects[subName]) return;
        const targetCount = customMockConfig.selectedSubjects[subName] || 25;
        const poolStats = getCustomMockPoolStats(subName, customMockConfig.poolFilter);
        if (!poolStats.matchingSets.length) return;

        const topicBuckets = new Map();
        poolStats.matchingSets.forEach((s) => {
          const tKey = (s.topic || "Core Practice").trim().toLowerCase();
          if (!topicBuckets.has(tKey)) topicBuckets.set(tKey, []);
          topicBuckets.get(tKey).push(s);
        });
        const topicQueues = shuffleArray(Array.from(topicBuckets.values()).map((arr) => shuffleArray(arr)));

        const chosenSets = [];
        let accumulated = 0;
        const desiredAccum = isSingleSubject ? Math.max(targetCount * 2, targetCount + 25) : targetCount + 15;
        let round = 0;

        while (chosenSets.length < maxSetsPerSubject && chosenSets.length < poolStats.matchingSets.length) {
          let addedInRound = false;
          for (let i = 0; i < topicQueues.length && chosenSets.length < maxSetsPerSubject; i++) {
            if (round < topicQueues[i].length) {
              const s = topicQueues[i][round];
              chosenSets.push(s);
              pickedTestMetaMap.set(String(s.test_id), s);
              accumulated += s.total_questions || 10;
              addedInRound = true;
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
      sectionsData.forEach((sec) => {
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
      qRows.forEach((row) => {
        const tid = sectionToTestId.get(String(row.section_id));
        if (!tid) return;
        const q = Array.isArray(row.questions) ? row.questions[0] : row.questions;
        if (!q) return;
        if (!questionsByTestId.has(tid)) questionsByTestId.set(tid, []);
        questionsByTestId.get(tid).push({ qNumRaw: row.question_number, q });
      });

      plan.forEach(({ subName, targetCount, chosenSets }) => {
        const subPool = [];
        chosenSets.forEach((catSet) => {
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

        const pickedForSubject = pickBalancedByTopic(subPool, targetCount, (q) => q.topic);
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
    compiledQuestions.forEach((q, idx) => {
      q.qNum = idx + 1;
    });

    const totalQs = compiledQuestions.length;
    const durationMins = Math.max(5, Math.ceil(totalQs * 0.6));
    const subSummary = sectionsMeta.map((s) => s.name).join(" • ");
    const mockTitle = isMultiSubject
      ? customMockConfig.poolFilter === "starred"
        ? `Starred Mock (${sectionsMeta.length} Subjects)`
        : `Custom Mock (${sectionsMeta.length} Subjects)`
      : customMockConfig.poolFilter === "starred"
        ? `${sectionsMeta[0].name} Starred Mock`
        : `${sectionsMeta[0].name} Mixed Mock`;
    const defaultSectionLabel = isMultiSubject
      ? isSectionsOrder
        ? sectionsMeta[0].name
        : "Mixed Multi-Subject"
      : `${sectionsMeta[0].name} (All Topics)`;

    closeCustomMockModal();
    actions.setSprintTimerSetting(0);
    actions.mountExamSession(
      {
        id: -6,
        title: mockTitle,
        subject: subSummary,
        sections: isSectionsOrder ? sectionsMeta : null,
        total_duration_minutes: durationMins
      },
      compiledQuestions,
      defaultSectionLabel
    );
  } catch (err) {
    actions.showAppNoticeModal("Custom Mock Error", "Could Not Build Paper", err.message, "⚠️", "Dismiss");
  } finally {
    if (launchBtn) {
      launchBtn.innerText = "Launch Mock ➔";
      launchBtn.disabled = false;
    }
  }
}

// Global inline-handler bindings
window.closeCustomMockModal = closeCustomMockModal;
window.setCustomMockPoolFilter = setCustomMockPoolFilter;
window.setCustomMockOrderMode = setCustomMockOrderMode;
window.toggleCustomMockSubject = toggleCustomMockSubject;
window.updateCustomMockSubjectCount = updateCustomMockSubjectCount;
window.launchCustomMultiSubjectMock = launchCustomMultiSubjectMock;
