import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { escapeHtmlText, parseQuestionOptions, getNormalizedCorrectAnswerId } from "./utils.js";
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
let auditQueueFilter = "all";
let auditQueueSearchQuery = "";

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

  closeQuestionFlagSheet();
  userFlaggedQuestions = (userFlaggedQuestions || []).filter((f) => String(f.question_id) !== qIdStr);
  userFlaggedQuestionIdSet.delete(qIdStr);
  appStorage.setJSON("cache_question_flags_" + roll, userFlaggedQuestions);
  syncFlagButtonsVisual(qIdStr, false);
  renderProfileFlaggedQueue();
  actions.showSelectionToast("✓ Flag removed");

  try {
    await supabaseClient.from("question_flags").delete().eq("student_roll", roll).eq("question_id", qIdStr);
  } catch (err) {
    console.error("Flag delete failed:", err);
  }
}

export function copyFlaggedGpsText(questionId) {
  const item = (userFlaggedQuestions || []).find((f) => String(f.question_id) === String(questionId));
  if (!item) return;
  const cleanSearchText = String(item.question_preview || "").replace(/\.\.\.$/, "").trim();
  actions.copyTextToClipboardSafe(cleanSearchText, "📋 Question text copied");
}

export function copyAllFlaggedQueue() {
  if (!userFlaggedQuestions?.length) return;
  const lines = userFlaggedQuestions
    .map(
      (item, i) =>
        `${i + 1}. ${item.subject} > ${item.topic} > ${item.test_title} (Q.${item.question_number}) | ${item.reason}${item.note ? " (" + item.note + ")" : ""} | ${item.question_preview}`
    )
    .join("\n");
  actions.copyTextToClipboardSafe(lines, `📋 Copied all ${userFlaggedQuestions.length} flagged items`);
}

export async function verifyFlaggedQuestion(questionId) {
  const item = (userFlaggedQuestions || []).find((f) => String(f.question_id) === String(questionId));
  if (!item) return;

  closeAuditQueueModal();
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

export function setAuditQueueFilter(reasonKey) {
  auditQueueFilter = reasonKey || "all";
  renderAuditQueueModalBody();
}

export function filterAuditQueueSearch(queryVal) {
  auditQueueSearchQuery = String(queryVal || "");
  renderAuditQueueModalBody();
}

export function openAuditQueueModal() {
  auditQueueFilter = "all";
  auditQueueSearchQuery = "";

  let modal = document.getElementById("auditQueueModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "auditQueueModal";
    modal.className = "tcs-modal-overlay";
    modal.style.zIndex = "3250";
    modal.onclick = (e) => {
      if (e.target === modal) closeAuditQueueModal();
    };
    document.body.appendChild(modal);
  }

  modal.style.setProperty("display", "flex", "important");
  modal.style.pointerEvents = "auto";
  renderAuditQueueModalBody();
}

export function closeAuditQueueModal() {
  actions.toggleModalDOM("auditQueueModal", false);
}

function renderAuditQueueModalBody() {
  const modal = document.getElementById("auditQueueModal");
  if (!modal || modal.style.display === "none") return;

  const allList = userFlaggedQuestions || [];
  const q = auditQueueSearchQuery.trim().toLowerCase();
  const filtered = allList.filter((item) => {
    const matchesReason = auditQueueFilter === "all" || item.reason === auditQueueFilter;
    const hay = `${item.subject} ${item.topic} ${item.test_title} ${item.question_preview} ${item.note || ""}`.toLowerCase();
    return matchesReason && (!q || hay.includes(q));
  });

  const reasonChipsHtml = FLAG_REASONS.map((r) => {
    const cnt = allList.filter((item) => item.reason === r).length;
    if (cnt === 0) return "";
    const shortName = r.split("/")[0].trim();
    return `<button type="button" class="yt-chip ${auditQueueFilter === r ? "active" : ""}" onclick="setAuditQueueFilter('${r.replace(/'/g, "\\'")}')">${shortName} (${cnt})</button>`;
  }).join("");

  const listHtml =
    filtered.length === 0
      ? `<div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600;">${allList.length === 0 ? "✓ Zero pending flags. All questions clean!" : "No flagged questions match this filter."}</div>`
      : filtered
          .map(
            (item) => `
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
      `
          )
          .join("");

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
    ${
      allList.length > 0
        ? `
      <div class="audit-queue-controls">
        <input type="text" id="inputAuditQueueSearch" class="audit-search-input" placeholder="Search subject, topic, set or question..." value="${escapeHtmlText(auditQueueSearchQuery)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" oninput="filterAuditQueueSearch(this.value)" />
        <div class="audit-filter-chips">
          <button type="button" class="yt-chip ${auditQueueFilter === "all" ? "active" : ""}" onclick="setAuditQueueFilter('all')">All (${allList.length})</button>
          ${reasonChipsHtml}
        </div>
      </div>
    `
        : ""
    }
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

  renderAuditQueueModalBody();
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
window.setAuditQueueFilter = setAuditQueueFilter;
window.filterAuditQueueSearch = filterAuditQueueSearch;
window.openAuditQueueModal = openAuditQueueModal;
window.closeAuditQueueModal = closeAuditQueueModal;
