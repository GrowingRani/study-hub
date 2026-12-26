import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { escapeHtmlText, parseQuestionOptions, getNormalizedCorrectAnswerId } from "./utils.js";
import { getSearchIconSvg } from "./icons.js";
import { state, actions } from "./state.js";

export const FLAG_REASONS = [
  "Wrong Answer Key",
  "Statement / Typo Error",
  "Missing / Broken Options",
  "Delete / Duplicate"
];

let userFlaggedQuestions = [];
let userFlaggedQuestionIdSet = new Set();
let activeFlagTarget = null;
let auditQueueSubjectFilter = "all";
let auditQueueFilter = "all";
let auditQueueSearchQuery = "";
let isAuditSearchOpen = false;


export function isQuestionFlagged(qId) {
  if (!qId) return false;
  return userFlaggedQuestionIdSet.has(String(qId));
}

function syncFlagButtonsVisual(qId, flagged) {
  document.querySelectorAll(`.btn-flag-q[data-flag-qid="${qId}"]`).forEach((btn) => {
    btn.classList.toggle("flagged", flagged);
    btn.title = flagged ? "Flagged (Tap to Edit or Remove)" : "Flag Question for Backend Fix";
  });
}

export async function fetchUserQuestionFlags() {
  if (!state.currentCandidate?.roll_number) return [];
  const roll = state.currentCandidate.roll_number;
  userFlaggedQuestions = appStorage.getJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  userFlaggedQuestionIdSet = new Set((userFlaggedQuestions || []).map((f) => String(f.question_id)));
  renderProfileFlaggedQueue();

  try {
    const { data, error } = await supabaseClient
      .from("question_flags")
      .select("*")
      .eq("student_roll", roll)
      .order("created_at", { ascending: false });
    if (!error && Array.isArray(data)) {
      userFlaggedQuestions = data;
      userFlaggedQuestionIdSet = new Set(data.map((f) => String(f.question_id)));
      appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
      renderProfileFlaggedQueue();
    }
  } catch (err) {
    console.warn("Question flags sync skipped:", err.message);
  }
  return userFlaggedQuestions;
}

export function openQuestionFlagSheet(mode, idx) {
  let q = null;
  if (mode === "flashcards") q = state.flashcardDeck[idx];
  else if (mode === "review") q = state.testQuestions[idx];
  else q = state.practiceQuestions[idx];

  if (!q || !q.id) return;

  const existing = (userFlaggedQuestions || []).find((f) => String(f.question_id) === String(q.id));
  const rawText = actions.getLocalizedText(q.content).replace(/\s+/g, " ").trim();
  const snippet = rawText.length > 115 ? rawText.substring(0, 112) + "..." : rawText;

  const meta = actions.resolveQuestionOriginMeta(q, idx);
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

  const { overlay, sheet } = actions.openBottomSheetDrawer(
    "questionFlagBottomSheetOverlay",
    "questionFlagBottomSheet",
    closeQuestionFlagSheet
  );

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
        ${FLAG_REASONS.map(
          (r) => `
          <button type="button" class="flag-reason-chip ${activeFlagTarget.reason === r ? "selected" : ""}" onclick="selectFlagReasonChip(this, '${r.replace(/'/g, "\\'")}')">
            <span>🚩</span><span>${r}</span>
          </button>
        `
        ).join("")}
      </div>
      <input type="text" id="inputFlagCustomNote" class="flag-note-input" placeholder="Optional note (e.g. Correct ans is B, or DROP)..." value="${escapeHtmlText(activeFlagTarget.note || "")}" onkeydown="if(event.key==='Enter'){event.preventDefault();submitQuestionFlag();}" />
      <div class="flag-sheet-actions">
        ${existing ? `<button type="button" class="btn-flag-remove" onclick="removeQuestionFlag('${String(q.id)}')">Remove Flag</button>` : ""}
        <button type="button" class="btn-flag-save" onclick="submitQuestionFlag()">${existing ? "Update Flag" : "Save Flag to Profile"}</button>
      </div>
    </div>
  `;

  actions.showBottomSheetDrawer(overlay, sheet);
}

export function selectFlagReasonChip(btnEl, reasonText) {
  if (!activeFlagTarget) return;
  activeFlagTarget.reason = reasonText;
  document.querySelectorAll("#questionFlagBottomSheet .flag-reason-chip").forEach((c) => c.classList.remove("selected"));
  if (btnEl) btnEl.classList.add("selected");
}

export function closeQuestionFlagSheet() {
  actions.closeBottomSheetDrawer("questionFlagBottomSheetOverlay", "questionFlagBottomSheet");
  activeFlagTarget = null;
}

export async function submitQuestionFlag() {
  if (!activeFlagTarget || !state.currentCandidate?.roll_number) return;
  const roll = state.currentCandidate.roll_number;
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
    ...(userFlaggedQuestions || []).filter((f) => String(f.question_id) !== String(record.question_id))
  ];
  userFlaggedQuestionIdSet.add(String(record.question_id));
  appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  syncFlagButtonsVisual(record.question_id, true);
  renderProfileFlaggedQueue();
  closeQuestionFlagSheet();
  actions.showSelectionToast("🚩 Flagged & saved to Profile Audit Queue");

  try {
    const { error } = await supabaseClient
      .from("question_flags")
      .upsert(record, { onConflict: "student_roll,question_id" });
    if (error) throw error;
  } catch (err) {
    console.error("Flag cloud sync failed:", err);
    actions.showSelectionToast("Saved locally (Cloud sync pending)");
  }
}

export async function removeQuestionFlag(questionId) {
  if (!state.currentCandidate?.roll_number || !questionId) return;
  const roll = state.currentCandidate.roll_number;
  const qIdStr = String(questionId);
  const removedRecord = (userFlaggedQuestions || []).find((f) => String(f.question_id) === qIdStr);

  closeQuestionFlagSheet();
  userFlaggedQuestions = (userFlaggedQuestions || []).filter((f) => String(f.question_id) !== qIdStr);
  userFlaggedQuestionIdSet.delete(qIdStr);
  appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  syncFlagButtonsVisual(qIdStr, false);
  renderProfileFlaggedQueue();

  const undoFn = removedRecord
    ? async () => {
        userFlaggedQuestions = [
          removedRecord,
          ...(userFlaggedQuestions || []).filter((f) => String(f.question_id) !== qIdStr)
        ];
        userFlaggedQuestionIdSet.add(qIdStr);
        appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
        syncFlagButtonsVisual(qIdStr, true);
        renderProfileFlaggedQueue();
        actions.showSelectionToast("🚩 Flag restored");
        try {
          await supabaseClient
            .from("question_flags")
            .upsert({ ...removedRecord, student_roll: roll }, { onConflict: "student_roll,question_id" });
        } catch (err) {
          console.error("Flag undo sync failed:", err);
        }
      }
    : null;

  actions.showSelectionToast("✓ Flag marked resolved", undoFn);

  try {
    await supabaseClient.from("question_flags").delete().eq("student_roll", roll).eq("question_id", qIdStr);
  } catch (err) {
    console.error("Flag delete failed:", err);
  }
}

function getFilteredAuditItems() {
  const allList = userFlaggedQuestions || [];
  const subKey = (auditQueueSubjectFilter || "all").trim().toLowerCase();
  const q = auditQueueSearchQuery.trim().toLowerCase();

  return allList.filter((item) => {
    const itemSub = (item.subject || "General Studies").trim().toLowerCase();
    const matchesSub = subKey === "all" || itemSub === subKey;
    const matchesReason = auditQueueFilter === "all" || item.reason === auditQueueFilter;
    const hay = `${item.subject} ${item.topic} ${item.test_title} ${item.question_id} ${item.question_preview} ${item.note || ""}`.toLowerCase();
    return matchesSub && matchesReason && (!q || hay.includes(q));
  });
}

export function copyFlaggedGpsText(questionId) {
  const item = (userFlaggedQuestions || []).find((f) => String(f.question_id) === String(questionId));
  if (!item) return;
  const cleanSearchText = String(item.question_preview || "").replace(/\.\.\.$/, "").trim();
  actions.copyTextToClipboardSafe(cleanSearchText, "📋 Question text copied");
}

export function copyAllFlaggedQueue() {
  const isWsOpen = document.getElementById("viewAuditQueue")?.style.display === "flex";
  const targetList = isWsOpen ? getFilteredAuditItems() : userFlaggedQuestions || [];
  if (!targetList.length) return;

  const lines = targetList
    .map(
      (item, i) =>
        `${i + 1}. ${item.subject} > ${item.topic} > ${item.test_title} (Q.${item.question_number}) | ${item.reason}${item.note ? " (" + item.note + ")" : ""} | ${item.question_preview}`
    )
    .join("\n");

  const isSubset = isWsOpen && targetList.length < (userFlaggedQuestions || []).length;
  actions.copyTextToClipboardSafe(
    lines,
    isSubset ? `📋 Copied ${targetList.length} filtered items` : `📋 Copied all ${targetList.length} flagged items`
  );
}

export async function verifyFlaggedQuestion(questionId) {
  const item = (userFlaggedQuestions || []).find((f) => String(f.question_id) === String(questionId));
  if (!item) return;

  if (isAuditSearchOpen) {
    isAuditSearchOpen = false;
    const defBar = document.getElementById("auditWsDefaultBar");
    const searchBar = document.getElementById("auditWsSearchBar");
    if (searchBar) searchBar.style.display = "none";
    if (defBar) defBar.style.display = "flex";
  }

  const numericTestId = Number(item.test_id);
  if (numericTestId > 0) {
    return actions.launchPracticeMode(numericTestId, "read", item.question_id);
  }

  actions.switchView("viewPractice", true);
  const tEl = document.getElementById("practiceSetTitle");
  const subEl = document.getElementById("practiceMetaSub");
  const container = document.getElementById("practiceContainer");
  if (tEl) tEl.innerText = item.test_title || "Flag Verification";
  if (subEl) subEl.innerText = `${item.subject || "General"} • Live Database Check`;
  if (container)
    container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13px; font-weight:700;">Fetching live question from Supabase...</div>`;

  try {
    const { data: row, error } = await supabaseClient
      .from("questions")
      .select("id, content, options, correct_answer, explanation")
      .eq("id", item.question_id)
      .maybeSingle();
    if (error || !row) throw new Error("Question not found in master bank.");

    const opts = parseQuestionOptions(row.options);
    state.currentPracticeContext = { type: "verify_flag", question_id: String(row.id) };
    state.practiceQuestions = [
      {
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
      }
    ];
    state.pendingVerifyQuestionId = String(row.id);
    actions.setPracticeMode("read");
  } catch (err) {
    if (container)
      container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--danger-dark); font-size:13px; font-weight:700;">⚠️ ${escapeHtmlText(err.message)}</div>`;
  }
}

export function isAuditWorkspaceSearchOpen() {
  return isAuditSearchOpen;
}

export function toggleAuditWsSearch(openState) {
  isAuditSearchOpen = typeof openState === "boolean" ? openState : !isAuditSearchOpen;
  const defBar = document.getElementById("auditWsDefaultBar");
  const searchBar = document.getElementById("auditWsSearchBar");
  const inp = document.getElementById("inputAuditWsSearchMob");

  if (isAuditSearchOpen) {
    if (defBar) defBar.style.display = "none";
    if (searchBar) searchBar.style.display = "flex";
    if (inp) {
      inp.value = auditQueueSearchQuery;
      setTimeout(() => inp.focus(), 40);
    }
  } else {
    if (searchBar) searchBar.style.display = "none";
    if (defBar) defBar.style.display = "flex";
    if (inp) inp.value = "";
    if (auditQueueSearchQuery) {
      auditQueueSearchQuery = "";
      renderAuditQueueWorkspace();
    }
  }
}

export function setAuditQueueSubjectFilter(subName) {
  auditQueueSubjectFilter = subName || "all";
  auditQueueFilter = "all";
  renderAuditQueueWorkspace();
}

export function setAuditQueueFilter(reasonKey) {
  auditQueueFilter = reasonKey || "all";
  renderAuditQueueWorkspace();
}

export function filterAuditQueueSearch(queryVal) {
  auditQueueSearchQuery = String(queryVal || "");
  const clearBtn = document.getElementById("btnAuditWsDeskClear");
  if (clearBtn) clearBtn.style.display = auditQueueSearchQuery.trim() ? "inline-flex" : "none";
  renderAuditQueueWorkspace(true);
}

export function clearAuditWsDeskSearch() {
  const inp = document.getElementById("inputAuditWsSearchDesk");
  if (inp) {
    inp.value = "";
    inp.focus();
  }
  filterAuditQueueSearch("");
}

export function openAuditQueueModal() {
  auditQueueSubjectFilter = "all";
  auditQueueFilter = "all";
  auditQueueSearchQuery = "";
  isAuditSearchOpen = false;

  const defBar = document.getElementById("auditWsDefaultBar");
  const searchBar = document.getElementById("auditWsSearchBar");
  const mobInp = document.getElementById("inputAuditWsSearchMob");
  if (searchBar) searchBar.style.display = "none";
  if (defBar) defBar.style.display = "flex";
  if (mobInp) mobInp.value = "";

  actions.closeAllOverlaysAndPopups();
  actions.renderViewDOM("viewAuditQueue");
  if (history.state?.view !== "viewAuditQueue") {
    history.pushState({ page: "audit-workspace", view: "viewAuditQueue" }, "", "#viewAuditQueue");
  }
  renderAuditQueueWorkspace();
}

export function closeAuditQueueModal(fromBackBtn = false) {
  if (isAuditSearchOpen) {
    toggleAuditWsSearch(false);
  }
  if (fromBackBtn && history.state?.view === "viewAuditQueue") {
    history.back();
    return;
  }
  actions.switchView("viewProfile", false);
}

function buildAuditFlagsListHtml(filtered, totalCount) {
  if (!filtered.length) {
    if (totalCount === 0) {
      return `
        <div class="notes-ws-empty">
          <div class="notes-ws-empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>
          </div>
          <div class="notes-ws-empty-title">Queue Clean — Zero Pending Flags</div>
          <div class="notes-ws-empty-sub">Tap 🚩 on any question while studying to bookmark it here for backend correction.</div>
        </div>
      `;
    }
    return `
      <div class="notes-ws-empty">
        <div class="notes-ws-empty-icon">${getSearchIconSvg(20)}</div>
        <div class="notes-ws-empty-title">No matching flags</div>
        <div class="notes-ws-empty-sub">Try clearing the search query or switching reason/subject filters.</div>
      </div>
    `;
  }

  return `
    <div class="audit-flags-list">
      ${filtered
        .map(
          (item) => `
        <article class="audit-flag-item">
          <div class="audit-flag-top">
            <span class="audit-reason-tag">🚩 ${escapeHtmlText(item.reason)}</span>
            <span class="audit-id-tag">ID: ${escapeHtmlText(item.question_id)}</span>
          </div>
          <div class="audit-gps-path">${escapeHtmlText(item.subject)} › ${escapeHtmlText(item.topic)} › ${escapeHtmlText(item.test_title)} • Q.${item.question_number}</div>
          <div class="audit-q-snippet">${escapeHtmlText(item.question_preview)}</div>
          ${item.note ? `<div class="audit-user-note">Note: ${escapeHtmlText(item.note)}</div>` : ""}
          <div class="audit-item-actions">
            <button type="button" class="btn-audit-verify" onclick="verifyFlaggedQuestion('${item.question_id}')">↗ Verify</button>
            <button type="button" class="btn-audit-copy" onclick="copyFlaggedGpsText('${item.question_id}')">📋 Copy</button>
            <button type="button" class="btn-audit-resolve" onclick="removeQuestionFlag('${item.question_id}')">✓ Resolved</button>
          </div>
        </article>
      `
        )
        .join("")}
    </div>
  `;
}

export function renderAuditQueueWorkspace(preserveSearchFocus = false) {
  const viewEl = document.getElementById("viewAuditQueue");
  const host = document.getElementById("auditWorkspaceContainer");
  if (!viewEl || viewEl.style.display !== "flex" || !host) return;

  const allList = userFlaggedQuestions || [];
  const totalCount = allList.length;

  // Build subject counts map
  const subjectMap = new Map();
  allList.forEach((item) => {
    const sName = (item.subject || "General Studies").trim();
    const sKey = sName.toLowerCase();
    if (!subjectMap.has(sKey)) subjectMap.set(sKey, { name: sName, count: 0 });
    subjectMap.get(sKey).count++;
  });
  const subjectEntries = Array.from(subjectMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );

  // Guard stale filters after resolving items
  if (
    auditQueueSubjectFilter !== "all" &&
    !subjectEntries.some((s) => s.name.toLowerCase() === auditQueueSubjectFilter.toLowerCase())
  ) {
    auditQueueSubjectFilter = "all";
  }

  const subjectScoped =
    auditQueueSubjectFilter === "all"
      ? allList
      : allList.filter(
          (item) => (item.subject || "General Studies").trim().toLowerCase() === auditQueueSubjectFilter.toLowerCase()
        );

  if (auditQueueFilter !== "all" && !subjectScoped.some((item) => item.reason === auditQueueFilter)) {
    auditQueueFilter = "all";
  }

  const filtered = getFilteredAuditItems();

  // Sync topbar subtitle & Copy button
  const subEl = document.getElementById("auditWsSubtitle");
  if (subEl) {
    subEl.innerText =
      totalCount === 0
        ? "Zero pending flags"
        : `${totalCount} Open ${totalCount === 1 ? "Flag" : "Flags"} • ${subjectEntries.length} ${subjectEntries.length === 1 ? "Subject" : "Subjects"}`;
  }

  const copyBtn = document.getElementById("btnAuditWsCopyAll");
  if (copyBtn) {
    if (filtered.length > 0) {
      copyBtn.style.display = "inline-flex";
      const isSubset = filtered.length < totalCount;
      copyBtn.innerText = isSubset ? `Copy (${filtered.length})` : `Copy All (${totalCount})`;
    } else {
      copyBtn.style.display = "none";
    }
  }

  // Fast in-place list update while typing in search (Zero focus/cursor flicker)
  if (preserveSearchFocus && document.getElementById("auditWsListScroll")) {
    const listScroll = document.getElementById("auditWsListScroll");
    listScroll.innerHTML = buildAuditFlagsListHtml(filtered, totalCount);
    const stageCount = document.getElementById("auditWsStageCount");
    if (stageCount) stageCount.innerText = `${filtered.length} shown`;
    return;
  }

  const prevListScroll = document.getElementById("auditWsListScroll")?.scrollTop || 0;
  const searchSvg = getSearchIconSvg(14);
  const allFlagSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>`;

  const railSubjectsHtml = subjectEntries
    .map((s) => {
      const mono = s.name.replace(/[^a-zA-Z0-9]/g, "").substring(0, 2).toUpperCase() || "GS";
      const isAct = auditQueueSubjectFilter.toLowerCase() === s.name.toLowerCase();
      const safeSub = s.name.replace(/'/g, "\\'");
      return `
        <button type="button" class="notes-rail-item ${isAct ? "active" : ""}" onclick="setAuditQueueSubjectFilter('${safeSub}')">
          <span class="notes-rail-left">
            <span class="notes-rail-mono">${mono}</span>
            <span class="notes-rail-name">${escapeHtmlText(s.name)}</span>
          </span>
          <span class="notes-rail-count">${s.count}</span>
        </button>
      `;
    })
    .join("");

  const mobileSubTabsHtml =
    subjectEntries.length > 0
      ? `
        <div class="notes-ws-sub-tabs hide-on-desktop">
          <button type="button" class="notes-sub-tab ${auditQueueSubjectFilter === "all" ? "active" : ""}" onclick="setAuditQueueSubjectFilter('all')">
            <span>All</span><span class="notes-tab-count">${totalCount}</span>
          </button>
          ${subjectEntries
            .map((s) => {
              const isAct = auditQueueSubjectFilter.toLowerCase() === s.name.toLowerCase();
              const safeSub = s.name.replace(/'/g, "\\'");
              return `<button type="button" class="notes-sub-tab ${isAct ? "active" : ""}" onclick="setAuditQueueSubjectFilter('${safeSub}')"><span>${escapeHtmlText(s.name)}</span><span class="notes-tab-count">${s.count}</span></button>`;
            })
            .join("")}
        </div>
      `
      : "";

  const activeReasons = FLAG_REASONS.map((r) => ({
    reason: r,
    shortName: r.split("/")[0].trim(),
    cnt: subjectScoped.filter((item) => item.reason === r).length
  })).filter((x) => x.cnt > 0);

  const reasonChipsHtml =
    activeReasons.length > 1
      ? `
        <div class="notes-ws-subfilters audit-ws-subfilters">
          <div class="notes-ws-chip-row">
            <button type="button" class="notes-micro-chip ${auditQueueFilter === "all" ? "active" : ""}" onclick="setAuditQueueFilter('all')">All <span class="micro-cnt">${subjectScoped.length}</span></button>
            ${activeReasons
              .map(
                (x) =>
                  `<button type="button" class="notes-micro-chip ${auditQueueFilter === x.reason ? "active" : ""}" onclick="setAuditQueueFilter('${x.reason.replace(/'/g, "\\'")}')">${escapeHtmlText(x.shortName)} <span class="micro-cnt">${x.cnt}</span></button>`
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const stageTitle = auditQueueSubjectFilter === "all" ? "All Flagged Questions" : auditQueueSubjectFilter;
  const hasSubfilters = activeReasons.length > 1;

  host.innerHTML = `
    <div class="notes-ws-layout audit-ws-layout">
      <aside class="notes-ws-rail hide-on-mobile">
        <div class="notes-ws-rail-section">
          <button type="button" class="notes-rail-item ${auditQueueSubjectFilter === "all" ? "active" : ""}" onclick="setAuditQueueSubjectFilter('all')">
            <span class="notes-rail-left">
              <span class="notes-rail-icon">${allFlagSvg}</span>
              <span class="notes-rail-name">All Open Flags</span>
            </span>
            <span class="notes-rail-count">${totalCount}</span>
          </button>
        </div>
        ${
          subjectEntries.length > 0
            ? `
          <div class="notes-ws-rail-divider">SUBJECTS (${subjectEntries.length})</div>
          <div class="notes-ws-rail-list">${railSubjectsHtml}</div>
        `
            : ""
        }
      </aside>

      <section class="notes-ws-stage audit-ws-stage">
        <div class="notes-ws-stage-head hide-on-mobile">
          <div class="notes-ws-stage-title-wrap">
            <h3 class="notes-ws-stage-title">${escapeHtmlText(stageTitle)}</h3>
            <span class="notes-ws-stage-count" id="auditWsStageCount">${filtered.length} shown</span>
          </div>
          ${
            totalCount > 0
              ? `
            <div class="yt-filter-search-pill notes-ws-desk-search">
              ${searchSvg}
              <input type="text" id="inputAuditWsSearchDesk" class="yt-filter-search-input" placeholder="Search topic, set, ID or text..." value="${escapeHtmlText(auditQueueSearchQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="filterAuditQueueSearch(this.value)" />
              <button type="button" class="btn-yt-filter-clear" id="btnAuditWsDeskClear" style="display:${auditQueueSearchQuery.trim() ? "inline-flex" : "none"};" onclick="clearAuditWsDeskSearch()" title="Clear Search">✕</button>
            </div>
          `
              : ""
          }
        </div>

        <div class="notes-ws-filters-dock ${!hasSubfilters ? "is-subfilters-empty" : ""}">
          ${mobileSubTabsHtml}
          ${reasonChipsHtml}
        </div>

        <div class="notes-ws-list-scroll audit-ws-list-scroll" id="auditWsListScroll">
          ${buildAuditFlagsListHtml(filtered, totalCount)}
        </div>
      </section>
    </div>
  `;

  if (prevListScroll > 0) {
    const newScroll = document.getElementById("auditWsListScroll");
    if (newScroll) newScroll.scrollTop = prevListScroll;
  }
}

export function renderProfileFlaggedQueue() {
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

  const topReasons = FLAG_REASONS.map((r) => ({
    label: r.split("/")[0].trim(),
    cnt: list.filter((item) => item.reason === r).length
  }))
    .filter((x) => x.cnt > 0)
    .map((x) => `${x.label} (${x.cnt})`)
    .join(" • ");

  const subText =
    count === 0
      ? "Zero pending flags • Tap 🚩 on any question to report"
      : topReasons || `${count} flagged items awaiting verification`;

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

  renderAuditQueueWorkspace();
}

// Global inline-handler bindings
window.openQuestionFlagSheet = openQuestionFlagSheet;
window.selectFlagReasonChip = selectFlagReasonChip;
window.closeQuestionFlagSheet = closeQuestionFlagSheet;
window.submitQuestionFlag = submitQuestionFlag;
window.removeQuestionFlag = removeQuestionFlag;
window.copyFlaggedGpsText = copyFlaggedGpsText;
window.copyAllFlaggedQueue = copyAllFlaggedQueue;
window.verifyFlaggedQuestion = verifyFlaggedQuestion;
window.setAuditQueueSubjectFilter = setAuditQueueSubjectFilter;
window.setAuditQueueFilter = setAuditQueueFilter;
window.filterAuditQueueSearch = filterAuditQueueSearch;
window.clearAuditWsDeskSearch = clearAuditWsDeskSearch;
window.toggleAuditWsSearch = toggleAuditWsSearch;
window.openAuditQueueModal = openAuditQueueModal;
window.closeAuditQueueModal = closeAuditQueueModal;
