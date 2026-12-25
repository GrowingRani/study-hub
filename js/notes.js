import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { escapeHtmlText, parseQuestionOptions, getNormalizedCorrectAnswerId } from "./utils.js";
import {
  noteIconSvg,
  threeDotsSvg,
  getPinOutlineSvg,
  getPinnedRedSvg,
  getSearchIconSvg
} from "./icons.js";
import { state, actions } from "./state.js";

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

// Small clean accessors for external modules (Router / Library Hub)
export function getTotalNotesCount() {
  return userNotesRecordsMap.size;
}

export function resetSubjectNotesFilters() {
  activeNotesTagFilter = "all";
  activeNotesTopicFilter = "all";
  activeNotesSearchQuery = "";
}

export function getActiveNotesSearchQuery() {
  return activeNotesSearchQuery;
}

export function clearActiveNotesSearch() {
  activeNotesSearchQuery = "";
}

export function isNotesWorkspaceSearchOpen() {
  return isNotesWsSearchOpen;
}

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

export function hydrateLocalNotesFromCache(roll) {
  if (!roll) return;
  const richArr = appStorage.getJSON("cache_question_notes_rich_" + roll, null);
  userNotesRecordsMap = new Map();
  userQuestionNotesMap = new Map();

  if (Array.isArray(richArr)) {
    richArr.forEach((item) => {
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

export function getQuestionNote(qId) {
  if (!qId) return "";
  return userQuestionNotesMap.get(String(qId)) || "";
}

function persistQuestionNotesCache() {
  if (!state.currentCandidate?.roll_number) return;
  const roll = state.currentCandidate.roll_number;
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
    const isColMissing = /column .* does not exist/i.test(error.message || "");
    if (!isColMissing) throw error;
    const { error: fallbackErr } = await supabaseClient
      .from("question_notes")
      .upsert(
        {
          student_roll: roll,
          question_id: rec.question_id,
          note_text: rec.note_text,
          updated_at: fullPayload.updated_at
        },
        { onConflict: "student_roll,question_id" }
      );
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

export async function fetchUserQuestionNotes() {
  if (!state.currentCandidate?.roll_number) return userQuestionNotesMap;
  const roll = state.currentCandidate.roll_number;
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

      data.forEach((row) => {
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
  if (actions.isLibraryExplorerVisible()) {
    state.libraryExplorerDirty = false;
    if (!(state.activeLibTopicKey === "__notes__" && syncSubjectNotesStageInPlace(state.activeSubject))) {
      actions.renderTopicSets();
    }
  } else if (state.activeSubject) {
    state.libraryExplorerDirty = true;
  }
  if (document.getElementById("viewNotes")?.style.display === "flex") {
    renderMyNotesWorkspace(true);
  }
}

function syncQuestionNoteVisuals(qId, noteText) {
  const qIdStr = String(qId);
  const cleanNote = String(noteText || "").trim();
  const hasNote = Boolean(cleanNote);

  document.querySelectorAll(`.btn-note-q[data-note-qid="${qIdStr}"]`).forEach((btn) => {
    btn.classList.toggle("has-note", hasNote);
    btn.title = hasNote ? "Edit Memory Trick / Note" : "Add Memory Trick / Note";
  });

  document.querySelectorAll(`.sol-personal-note[data-note-qid="${qIdStr}"]:not(.fc-note-strip)`).forEach((box) => {
    const textEl = box.querySelector(".sol-note-text");
    if (textEl) textEl.textContent = cleanNote;
    const mode = box.getAttribute("data-note-mode");
    const idx = Number(box.getAttribute("data-note-idx"));
    const isQuizUnrevealed =
      mode === "quiz" && !state.localQuizState.isFinished && state.localQuizState.answers?.[idx] === undefined;
    box.style.display = hasNote && !isQuizUnrevealed ? "block" : "none";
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
        punchline.insertAdjacentHTML(
          "afterend",
          `
          <div class="sol-personal-note fc-note-strip" data-note-qid="${qIdStr}" onclick="event.stopPropagation(); openQuestionNoteSheet('flashcards', 0)" title="Tap to edit note">
            <div class="sol-note-head">
              <span class="sol-note-label">💡 Memory Trick</span>
              <span class="sol-note-edit-hint">Edit</span>
            </div>
            <div class="sol-note-text">${escapeHtmlText(cleanNote)}</div>
          </div>
        `
        );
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

export function getSubjectNotesTelemetry(subName) {
  const cleanSub = (subName || state.activeSubject || "").trim().toLowerCase();
  const allNotes = sortNoteRecords(
    Array.from(userNotesRecordsMap.values()).filter(
      (n) => (n.subject || "General Studies").trim().toLowerCase() === cleanSub
    )
  );
  const topicMap = new Map();
  let ruleCount = 0;
  let qNoteCount = 0;
  allNotes.forEach((n) => {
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
  const found = NOTE_TAGS.find((t) => t.key === String(tagKey || "").toLowerCase());
  if (found) return found.icon;
  return `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
}

export function toggleNoteStripExpand(rowEl, event) {
  if (event && event.target.closest("button")) return;
  if (!rowEl) return;
  rowEl.classList.toggle("is-expanded");
}

export function toggleNoteGroupCollapse(encodedGroupKey, headerEl) {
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
}

export function openNoteActionMenu(event, encodedId) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  actions.closeThreeDotsMenu();
  actions.closePlaylistActionMenu();
  actions.closeSubjectActionMenu();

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

  actions.openAnchoredPopupMenu(event.currentTarget, menu, overlay, 162, rec.note_type !== "standalone" ? 185 : 150, 4, 12);
  if (overlay) overlay.style.zIndex = "3300";
  menu.style.zIndex = "3310";
}

export function closeNoteActionMenu() {
  actions.closeAnchoredPopupMenu("noteActionMenu", "noteActionMenuOverlay");
  activeNoteMenuTargetId = null;
}

export function triggerEditNoteFromMenu() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) openEditNoteById(encodeURIComponent(id));
}

export function triggerPinNoteFromMenu() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) togglePinNoteById(encodeURIComponent(id));
}

export function triggerViewNoteQFromMenu() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) viewNoteQuestion(encodeURIComponent(id));
}

export function triggerCopyNoteFromMenu() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  const rec = id ? userNotesRecordsMap.get(id) : null;
  if (!rec) return;
  const plainText = `${rec.title ? rec.title + "\n" : ""}${rec.note_text}`;
  actions.copyTextToClipboardSafe(plainText, "Note copied to clipboard");
}

export function triggerDeleteNoteFromMenu() {
  const id = activeNoteMenuTargetId;
  closeNoteActionMenu();
  if (id) deleteQuestionNote(id);
}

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

  const pinnedItems = list.filter((n) => n.is_pinned);
  const regularItems = list.filter((n) => !n.is_pinned);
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
  regularItems.forEach((n) => {
    const label =
      groupByMode === "subject"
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
      ${groups
        .map((grp) => {
          const keyEnc = encodeURIComponent(grp.key);
          const isCollapsed = collapsedNoteGroups.has(grp.key);
          const rowsHtml = grp.items
            .map((rec) => {
              const ctx = grp.isPinnedGroup
                ? groupByMode === "subject"
                  ? `${rec.subject} › ${rec.topic}`
                  : rec.topic
                : groupByMode === "subject"
                  ? rec.topic
                  : "";
              return buildNoteStripRowHtml(rec, ctx);
            })
            .join("");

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
        })
        .join("")}
    </div>
  `;
}

function compileSubjectNotesViewData(subName) {
  const tel = getSubjectNotesTelemetry(subName);
  const safeSubEnc = encodeURIComponent(subName);

  if (
    activeNotesTopicFilter !== "all" &&
    !tel.topicCounts.some((tc) => tc.topic.toLowerCase() === activeNotesTopicFilter.toLowerCase())
  ) {
    activeNotesTopicFilter = "all";
  }

  const q = activeNotesSearchQuery.trim().toLowerCase();
  const filtered = tel.allNotes.filter((n) => {
    const matchTag = activeNotesTagFilter === "all" || n.tag === activeNotesTagFilter;
    const matchTopic =
      activeNotesTopicFilter === "all" ||
      (n.topic || "").toLowerCase() === activeNotesTopicFilter.toLowerCase();
    const hay = `${n.title} ${n.note_text} ${n.topic} ${n.test_title} ${n.question_preview}`.toLowerCase();
    const matchSearch = !q || hay.includes(q);
    return matchTag && matchTopic && matchSearch;
  });

  const activeTagCounts = NOTE_TAGS.map((t) => ({
    ...t,
    cnt: tel.allNotes.filter((n) => n.tag === t.key).length
  })).filter((t) => t.cnt > 0 || activeNotesTagFilter === t.key);

  const tagChipsHtml =
    activeTagCounts.length > 0
      ? [
          `<button type="button" class="notes-micro-chip ${activeNotesTagFilter === "all" ? "active" : ""}" onclick="setSubjectNotesTagFilter('all')"><span>All Types</span><span class="micro-cnt">${tel.totalCount}</span></button>`,
          ...activeTagCounts.map(
            (t) =>
              `<button type="button" class="notes-micro-chip ${activeNotesTagFilter === t.key ? "active" : ""}" onclick="setSubjectNotesTagFilter('${t.key}')">${t.icon}<span>${t.label}</span><span class="micro-cnt">${t.cnt}</span></button>`
          )
        ].join("")
      : "";

  const topicChipsHtml =
    tel.topicCounts.length > 1
      ? `<button type="button" class="notes-micro-chip ${activeNotesTopicFilter === "all" ? "active" : ""}" onclick="setSubjectNotesTopicFilter('all')">All Topics</button>` +
        tel.topicCounts
          .map((tc) => {
            const isAct = activeNotesTopicFilter.toLowerCase() === tc.topic.toLowerCase();
            return `<button type="button" class="notes-micro-chip ${isAct ? "active" : ""}" onclick="setSubjectNotesTopicFilter(decodeURIComponent('${encodeURIComponent(tc.topic)}'))"><span>${escapeHtmlText(tc.topic)}</span><span class="micro-cnt">${tc.count}</span></button>`;
          })
          .join("")
      : "";

  const hasSubFilters = Boolean(tagChipsHtml || topicChipsHtml);

  const cardsHtml =
    filtered.length > 0
      ? buildGroupedNotesStreamHtml(filtered, "topic")
      : `<div class="notes-ws-empty">
        <div class="notes-ws-empty-icon">${noteIconSvg}</div>
        <div class="notes-ws-empty-title">${tel.totalCount === 0 ? `No Notes in ${escapeHtmlText(subName)}` : "No Matching Notes"}</div>
        <div class="notes-ws-empty-sub">${tel.totalCount === 0 ? "Save rules, formulas, or question shortcuts—they auto-file by topic." : "Clear an active filter or try a different keyword."}</div>
        ${tel.totalCount === 0 ? `<button type="button" class="btn-notes-ws-new" style="margin-top:10px; height:34px; padding:0 14px;" onclick="openStandaloneNoteSheet(null, decodeURIComponent('${safeSubEnc}'), '')">+ Create First Note</button>` : ""}
      </div>`;

  return { tel, tagChipsHtml, topicChipsHtml, hasSubFilters, cardsHtml };
}

export function openNewNoteForActiveSubject(subName = "") {
  openStandaloneNoteSheet(
    null,
    subName || state.activeSubject,
    activeNotesTopicFilter !== "all" ? activeNotesTopicFilter : ""
  );
}

export function buildSubjectNotesStageHtml(subName, stageTopBarHtml) {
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
        <button type="button" class="btn-notes-ws-new" id="btnSubNotesNew" onclick="openNewNoteForActiveSubject(decodeURIComponent('${safeSubEnc}'))">${plusSvg}<span>New</span></button>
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

  if (heroSub)
    heroSub.innerText = `${tel.totalCount} ${tel.totalCount === 1 ? "Note" : "Notes"} · ${tel.ruleCount} Rules · ${tel.qNoteCount} Q-Linked`;
  if (tagEl) tagEl.innerHTML = tagChipsHtml;
  if (topicEl) topicEl.innerHTML = topicChipsHtml;
  if (subfiltersEl) subfiltersEl.classList.toggle("is-empty", !hasSubFilters);
  if (clearBtn) clearBtn.style.display = activeNotesSearchQuery ? "inline-flex" : "none";
  cardsHost.innerHTML = cardsHtml;

  const utilNotesTile = document.getElementById("libUtilTileNotes");
  const utilNotesCount = document.getElementById("libUtilNotesCount");
  if (utilNotesCount) utilNotesCount.innerText = String(tel.totalCount);
  if (utilNotesTile) utilNotesTile.classList.toggle("is-muted", tel.totalCount === 0);

  return true;
}

export function setSubjectNotesTagFilter(tagKey) {
  activeNotesTagFilter = tagKey || "all";
  if (!syncSubjectNotesStageInPlace(state.activeSubject)) actions.renderTopicSets();
}

export function setSubjectNotesTopicFilter(topicName) {
  activeNotesTopicFilter = topicName || "all";
  if (!syncSubjectNotesStageInPlace(state.activeSubject)) actions.renderTopicSets();
}

export function filterSubjectNotesSearch(val) {
  activeNotesSearchQuery = String(val || "");
  if (!syncSubjectNotesStageInPlace(state.activeSubject)) actions.renderTopicSets();
}

export function clearSubjectNotesSearch() {
  const inp = document.getElementById("inputSubNotesSearch");
  if (inp) {
    inp.value = "";
    inp.focus();
  }
  filterSubjectNotesSearch("");
}

// 📚 CROSS-SUBJECT MY NOTES WORKSPACE
export function openMyNotesModal(initialSubject = null) {
  if (initialSubject) {
    myNotesModalSubjectFilter = initialSubject;
  } else if (myNotesModalSubjectFilter !== "all" && myNotesModalSubjectFilter !== "__pinned__") {
    const hasStill = Array.from(userNotesRecordsMap.values()).some(
      (r) => (r.subject || "General Studies").trim().toLowerCase() === myNotesModalSubjectFilter.toLowerCase()
    );
    if (!hasStill) myNotesModalSubjectFilter = "all";
  }

  myNotesModalTopicFilter = "all";
  myNotesModalTagFilter = "all";
  myNotesModalSearchQuery = "";
  isNotesWsSearchOpen = false;
  syncNotesWsSearchBarDOM(false);

  actions.closeAllOverlaysAndPopups();
  actions.renderViewDOM("viewNotes");
  renderMyNotesWorkspace();

  history.pushState({ page: "notes-workspace", view: "viewNotes" }, "", "#viewNotes");
}

export function closeMyNotesModal(fromBackBtn = false) {
  isNotesWsSearchOpen = false;
  syncNotesWsSearchBarDOM(false);
  if (fromBackBtn && history.state?.page === "notes-workspace") {
    return history.back();
  }
  if (fromBackBtn) {
    actions.switchView("viewLibrary", false);
  }
}

function syncNotesWsSearchBarDOM(isOpen) {
  const defBar = document.getElementById("notesWsDefaultBar");
  const searchBar = document.getElementById("notesWsSearchBar");
  const mobInp = document.getElementById("inputNotesWsSearchMob");
  if (defBar) defBar.style.display = isOpen ? "none" : "flex";
  if (searchBar) searchBar.style.display = isOpen ? "flex" : "none";
  if (mobInp) mobInp.value = myNotesModalSearchQuery;
}

export function toggleNotesWsSearch(openState) {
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
}

export function openNewNoteFromWorkspace() {
  const prefillSub =
    myNotesModalSubjectFilter !== "all" && myNotesModalSubjectFilter !== "__pinned__"
      ? myNotesModalSubjectFilter
      : "";
  const prefillTopic = myNotesModalTopicFilter !== "all" ? myNotesModalTopicFilter : "";
  openStandaloneNoteSheet(null, prefillSub, prefillTopic);
}

export function setMyNotesModalSubject(subKey) {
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
}

export function setMyNotesModalTopic(topicKey) {
  myNotesModalTopicFilter = topicKey || "all";
  renderMyNotesWorkspace(true);
}

export function setMyNotesModalTag(tagKey) {
  myNotesModalTagFilter = tagKey || "all";
  renderMyNotesWorkspace(true);
}

export function filterMyNotesModalSearch(val) {
  myNotesModalSearchQuery = String(val || "");
  const mobInp = document.getElementById("inputNotesWsSearchMob");
  const deskInp = document.getElementById("inputNotesWsSearchDesk");
  if (mobInp && mobInp !== document.activeElement) mobInp.value = myNotesModalSearchQuery;
  if (deskInp && deskInp !== document.activeElement) deskInp.value = myNotesModalSearchQuery;
  const clearDesk = document.getElementById("btnNotesWsDeskClear");
  if (clearDesk) clearDesk.style.display = myNotesModalSearchQuery.trim() ? "inline-flex" : "none";
  renderMyNotesWorkspace(true);
}

export function clearNotesWsDeskSearch() {
  myNotesModalSearchQuery = "";
  const deskInp = document.getElementById("inputNotesWsSearchDesk");
  if (deskInp) {
    deskInp.value = "";
    deskInp.focus();
  }
  filterMyNotesModalSearch("");
}

export function renderMyNotesWorkspace(preserveSearchFocus = false) {
  const container = document.getElementById("notesWorkspaceContainer");
  if (!container) return;

  const allRecords = Array.from(userNotesRecordsMap.values()).sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
    return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
  });

  const pinnedTotal = allRecords.filter((r) => r.is_pinned).length;
  const subjectCountsMap = new Map();
  allRecords.forEach((r) => {
    const s = (r.subject || "General Studies").trim();
    subjectCountsMap.set(s, (subjectCountsMap.get(s) || 0) + 1);
  });
  const subjectList = Array.from(subjectCountsMap.entries()).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
  );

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

  const subjectScoped = allRecords.filter((r) => {
    if (myNotesModalSubjectFilter === "all") return true;
    if (myNotesModalSubjectFilter === "__pinned__") return Boolean(r.is_pinned);
    return (r.subject || "General Studies").trim().toLowerCase() === myNotesModalSubjectFilter.toLowerCase();
  });

  const isSpecificSubject = myNotesModalSubjectFilter !== "all" && myNotesModalSubjectFilter !== "__pinned__";
  const topicCountsMap = new Map();
  if (isSpecificSubject) {
    subjectScoped.forEach((r) => {
      const t = (r.topic || "General Notes").trim();
      topicCountsMap.set(t, (topicCountsMap.get(t) || 0) + 1);
    });
  }
  const topicList = Array.from(topicCountsMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
  );
  if (
    myNotesModalTopicFilter !== "all" &&
    !topicList.some(([t]) => t.toLowerCase() === myNotesModalTopicFilter.toLowerCase())
  ) {
    myNotesModalTopicFilter = "all";
  }

  const q = myNotesModalSearchQuery.trim().toLowerCase();
  const filtered = subjectScoped.filter((r) => {
    const matchTopic =
      !isSpecificSubject ||
      myNotesModalTopicFilter === "all" ||
      (r.topic || "General Notes").trim().toLowerCase() === myNotesModalTopicFilter.toLowerCase();
    const matchTag = myNotesModalTagFilter === "all" || r.tag === myNotesModalTagFilter;
    const hay = `${r.title} ${r.note_text} ${r.subject} ${r.topic} ${r.test_title} ${r.question_preview}`.toLowerCase();
    const matchSearch = !q || hay.includes(q);
    return matchTopic && matchTag && matchSearch;
  });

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
    ${
      subjectList.length > 0
        ? `
      <div class="notes-ws-rail-divider">SUBJECTS (${subjectList.length})</div>
      <div class="notes-ws-rail-list">
        ${subjectList
          .map(([subName, cnt]) => {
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
          })
          .join("")}
      </div>
    `
        : ""
    }
  `;

  const mobSubChipsHtml = [
    `<button type="button" class="notes-sub-tab ${myNotesModalSubjectFilter === "all" ? "active" : ""}" onclick="setMyNotesModalSubject('all')"><span>All</span><span class="notes-tab-count">${allRecords.length}</span></button>`,
    pinnedTotal > 0
      ? `<button type="button" class="notes-sub-tab ${myNotesModalSubjectFilter === "__pinned__" ? "active" : ""}" onclick="setMyNotesModalSubject('__pinned__')">${getPinnedRedSvg(10, 1.3)}<span>Pinned</span><span class="notes-tab-count">${pinnedTotal}</span></button>`
      : "",
    ...subjectList.map(([subName, cnt]) => {
      const isAct = myNotesModalSubjectFilter.toLowerCase() === subName.toLowerCase();
      return `<button type="button" class="notes-sub-tab ${isAct ? "active" : ""}" onclick="setMyNotesModalSubject(decodeURIComponent('${encodeURIComponent(subName)}'))"><span>${escapeHtmlText(subName)}</span><span class="notes-tab-count">${cnt}</span></button>`;
    })
  ]
    .filter(Boolean)
    .join("");

  const activeTagCounts = NOTE_TAGS.map((t) => ({
    ...t,
    cnt: subjectScoped.filter((r) => r.tag === t.key).length
  })).filter((t) => t.cnt > 0 || myNotesModalTagFilter === t.key);

  const tagChipsHtml =
    activeTagCounts.length > 0
      ? [
          `<button type="button" class="notes-micro-chip ${myNotesModalTagFilter === "all" ? "active" : ""}" onclick="setMyNotesModalTag('all')"><span>All Types</span><span class="micro-cnt">${subjectScoped.length}</span></button>`,
          ...activeTagCounts.map(
            (t) =>
              `<button type="button" class="notes-micro-chip ${myNotesModalTagFilter === t.key ? "active" : ""}" onclick="setMyNotesModalTag('${t.key}')">${t.icon}<span>${t.label}</span><span class="micro-cnt">${t.cnt}</span></button>`
          )
        ].join("")
      : "";

  const topicChipsHtml =
    isSpecificSubject && topicList.length > 1
      ? `<div class="notes-ws-chip-row notes-ws-topic-row">
        <button type="button" class="notes-micro-chip ${myNotesModalTopicFilter === "all" ? "active" : ""}" onclick="setMyNotesModalTopic('all')">All Topics</button>
        ${topicList
          .map(([tName, cnt]) => {
            const isAct = myNotesModalTopicFilter.toLowerCase() === tName.toLowerCase();
            return `<button type="button" class="notes-micro-chip ${isAct ? "active" : ""}" onclick="setMyNotesModalTopic(decodeURIComponent('${encodeURIComponent(tName)}'))"><span>${escapeHtmlText(tName)}</span><span class="micro-cnt">${cnt}</span></button>`;
          })
          .join("")}
      </div>`
      : "";

  const hasSubFilters = Boolean(tagChipsHtml || topicChipsHtml);

  const groupMode = isSpecificSubject ? "topic" : "subject";
  const stageHeading =
    myNotesModalSubjectFilter === "all"
      ? "All Notes"
      : myNotesModalSubjectFilter === "__pinned__"
        ? "Pinned Notes"
        : myNotesModalSubjectFilter;

  const listHtml =
    filtered.length > 0
      ? buildGroupedNotesStreamHtml(filtered, groupMode)
      : `<div class="notes-ws-empty">
        <div class="notes-ws-empty-icon">${noteIconSvg}</div>
        <div class="notes-ws-empty-title">${allRecords.length === 0 ? "Notebook Empty" : "No Matching Notes"}</div>
        <div class="notes-ws-empty-sub">${allRecords.length === 0 ? "Save rules, formulas, or question shortcuts—they auto-file by subject and topic." : "Clear an active filter or try a different keyword."}</div>
        ${allRecords.length === 0 ? `<button type="button" class="btn-notes-ws-new" style="margin-top:10px; height:34px; padding:0 14px;" onclick="openNewNoteFromWorkspace()">+ Create First Note</button>` : ""}
      </div>`;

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

export async function togglePinNoteById(encodedId) {
  const qIdStr = decodeURIComponent(encodedId || "");
  const rec = userNotesRecordsMap.get(qIdStr);
  if (!rec) return;

  rec.is_pinned = !rec.is_pinned;
  rec.updated_at = new Date().toISOString();
  userNotesRecordsMap.set(qIdStr, rec);
  persistQuestionNotesCache();
  refreshVisibleNotesSurfaces();
  actions.showSelectionToast(rec.is_pinned ? "📌 Note pinned to top" : "Note unpinned");

  const roll = state.currentCandidate?.roll_number;
  if (!roll) return;
  queuePendingNoteOp(roll, qIdStr, { action: "upsert", ...rec });
  try {
    await upsertNoteRecordToCloud(roll, rec);
    clearPendingNoteOp(roll, qIdStr);
  } catch (err) {
    console.error("Note pin sync failed:", err);
  }
}

export async function viewNoteQuestion(encodedId) {
  const qIdStr = decodeURIComponent(encodedId || "");
  const rec = userNotesRecordsMap.get(qIdStr);
  if (!rec || rec.note_type === "standalone") return;

  closeMyNotesModal();
  actions.switchView("viewPractice", true);
  const tEl = document.getElementById("practiceSetTitle");
  const subEl = document.getElementById("practiceMetaSub");
  const container = document.getElementById("practiceContainer");
  if (tEl) tEl.innerText = rec.test_title || "Noted Question";
  if (subEl) subEl.innerText = `${rec.subject || "General"} • Note Reference`;
  if (container)
    container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--text-muted); font-size:13px; font-weight:700;">Loading linked question...</div>`;

  try {
    let row = state._questionHydrationCache.get(qIdStr);
    if (!row) {
      const { data, error } = await supabaseClient
        .from("questions")
        .select("id, content, options, correct_answer, explanation")
        .eq("id", qIdStr)
        .maybeSingle();
      if (error || !data) throw new Error("Linked question not found in question bank.");
      row = data;
      state._questionHydrationCache.set(qIdStr, row);
    }

    const opts = parseQuestionOptions(row.options);
    state.currentPracticeContext = { type: "verify_note", question_id: qIdStr };
    state.practiceQuestions = [
      {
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
      }
    ];
    actions.setPracticeMode("read");
  } catch (err) {
    if (container)
      container.innerHTML = `<div style="text-align:center; padding:48px 16px; color:var(--danger-dark); font-size:13px; font-weight:700;">⚠️ ${escapeHtmlText(err.message)}</div>`;
  }
}

// 🎙️ HYBRID VOICE-TO-NOTE ENGINE (Primary: Gemini Transcribe | Fallback: Native Live STT)
const noteVoiceEngine = {
  recognition: null,
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  isRecording: false,
  isProcessing: false,
  _activeMode: null,
  _discardOnStop: false,
  _autoStopTimer: null,
  _tickTimer: null,
  _recordStartMs: 0,
  _aiFallbackUntil: 0,
  lang: appStorage.get("note_voice_lang", "auto"),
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
      actions.showSelectionToast("Voice input not supported in this browser");
    }
  },

  async startAI() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
      const chosenMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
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
          return actions.showSelectionToast("🎙️ Recording too short — hold & speak clearly");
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
        actions.showSelectionToast("⚠️ Microphone permission denied");
      } else if (this.isNativeSupported()) {
        this.startNative();
      } else {
        actions.showSelectionToast("⚠️ Could not access microphone");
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
        actions.showSelectionToast("No speech detected");
      } else {
        this.insertTranscript(text);
      }
    } catch (err) {
      console.warn("AI transcription fallback:", err);
      if (this.isNativeSupported()) {
        this._aiFallbackUntil = Date.now() + 5 * 60 * 1000;
        actions.showSelectionToast("⚠️ AI voice unavailable — switched to device mic. Tap Speak again.");
      } else {
        actions.showSelectionToast("⚠️ AI voice unavailable — try again shortly");
      }
    } finally {
      this.isProcessing = false;
      this.syncUI("");
    }
  },

  startNative() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return actions.showSelectionToast("Voice input not supported in this browser");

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
          actions.showSelectionToast("🎙️ Voice capture paused (45s limit)");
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
        actions.showSelectionToast("⚠️ Microphone permission denied");
      }
    };

    rec.onend = () => {
      if (this.isRecording && this._activeMode === "native") {
        try {
          rec.start();
        } catch (e) {
          this.isRecording = false;
          this._activeMode = null;
          this.syncUI("");
        }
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
      this.mediaStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch (e) {}
      });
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
      try {
        this.recognition.stop();
      } catch (e) {}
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
    try {
      ta.setSelectionRange(nextPos, nextPos);
    } catch (e) {}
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

export const toggleNoteVoiceDictation = () => noteVoiceEngine.toggle();
export const toggleNoteVoiceLanguage = () => noteVoiceEngine.toggleLang();

export function selectEditorNoteTag(tagKey) {
  if (!activeNoteTarget) return;
  activeNoteTarget.tag = activeNoteTarget.tag === tagKey ? "" : tagKey;
  document.querySelectorAll("#noteTagSelector .btn-note-tag-opt").forEach((btn) => {
    btn.classList.toggle("selected", btn.getAttribute("data-tag") === activeNoteTarget.tag);
  });
}

export function toggleEditorNotePin() {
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
}

function getNoteTopicsForSubject(subName) {
  const cleanSub = String(subName || "General Studies").trim().toLowerCase();
  const topicSet = new Set();

  (state.catalogBySubjectMap.get(cleanSub) || []).forEach((r) => {
    const t = (r.topic || "").trim();
    if (t) topicSet.add(t);
  });

  userNotesRecordsMap.forEach((rec) => {
    if ((rec.subject || "General Studies").trim().toLowerCase() === cleanSub) {
      const t = (rec.topic || "").trim();
      if (t) topicSet.add(t);
    }
  });

  const sorted = Array.from(topicSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
  if (!sorted.some((t) => t.toLowerCase() === "general notes")) {
    sorted.unshift("General Notes");
  }
  return sorted;
}

export function toggleNoteMetaPicker(forceState) {
  const panel = document.getElementById("noteMetaPickerPanel");
  const trigger = document.getElementById("btnNoteMetaPicker");
  if (!panel || !trigger) return;
  const nextOpen = typeof forceState === "boolean" ? forceState : !panel.classList.contains("open");
  panel.classList.toggle("open", nextOpen);
  trigger.classList.toggle("open", nextOpen);
}

export function selectNoteEditorSubject(encodedSub) {
  if (!activeNoteTarget) return;
  const subName = decodeURIComponent(encodedSub || "");
  if (!subName) return;

  activeNoteTarget.subject = subName;
  const subLabel = document.getElementById("notePickerSubjectLabel");
  if (subLabel) subLabel.textContent = subName;

  document.querySelectorAll("#notePickerSubjectsWrap .btn-note-pick-chip").forEach((btn) => {
    btn.classList.toggle("selected", btn.getAttribute("data-sub") === subName);
  });

  const topics = getNoteTopicsForSubject(subName);
  const currentTopic = (activeNoteTarget.topic || "").trim();
  if (!currentTopic || !topics.some((t) => t.toLowerCase() === currentTopic.toLowerCase())) {
    activeNoteTarget.topic = topics[0] || "General Notes";
  }

  const topicLabel = document.getElementById("notePickerTopicLabel");
  if (topicLabel) topicLabel.textContent = activeNoteTarget.topic;
  const topicInput = document.getElementById("inputStandaloneNoteTopic");
  if (topicInput) topicInput.value = activeNoteTarget.topic;

  const topicsWrap = document.getElementById("notePickerTopicsWrap");
  if (topicsWrap) {
    topicsWrap.innerHTML = topics
      .map(
        (t) =>
          `<button type="button" class="btn-note-pick-chip ${t.toLowerCase() === activeNoteTarget.topic.toLowerCase() ? "selected" : ""}" data-topic="${escapeHtmlText(t)}" onclick="selectNoteEditorTopic('${encodeURIComponent(t)}')">${escapeHtmlText(t)}</button>`
      )
      .join("");
  }
}

export function selectNoteEditorTopic(encodedTopic) {
  if (!activeNoteTarget) return;
  const topicName = decodeURIComponent(encodedTopic || "").trim() || "General Notes";
  activeNoteTarget.topic = topicName;

  const topicLabel = document.getElementById("notePickerTopicLabel");
  if (topicLabel) topicLabel.textContent = topicName;
  const topicInput = document.getElementById("inputStandaloneNoteTopic");
  if (topicInput) topicInput.value = topicName;

  document.querySelectorAll("#notePickerTopicsWrap .btn-note-pick-chip").forEach((btn) => {
    btn.classList.toggle("selected", (btn.getAttribute("data-topic") || "").toLowerCase() === topicName.toLowerCase());
  });
  toggleNoteMetaPicker(false);
}

export function onCustomNoteTopicInput(val) {
  if (!activeNoteTarget) return;
  const cleaned = String(val || "").trim();
  activeNoteTarget.topic = cleaned || "General Notes";
  const topicLabel = document.getElementById("notePickerTopicLabel");
  if (topicLabel) topicLabel.textContent = activeNoteTarget.topic;

  document.querySelectorAll("#notePickerTopicsWrap .btn-note-pick-chip").forEach((btn) => {
    btn.classList.toggle(
      "selected",
      (btn.getAttribute("data-topic") || "").toLowerCase() === activeNoteTarget.topic.toLowerCase()
    );
  });
}

function renderUnifiedNoteEditorSheet(config) {
  noteVoiceEngine.stop(true);
  const isStandalone = config.note_type === "standalone";
  const qIdStr = String(config.question_id);
  const MAX_LEN = isStandalone ? 1000 : 500;
  noteVoiceEngine.maxLen = MAX_LEN;

  const initialSub = (config.subject || state.activeSubject || "General Studies").trim();
  const initialTopic = (config.topic || (isStandalone ? "General Notes" : "Question Notes")).trim();

  activeNoteTarget = {
    ...config,
    question_id: qIdStr,
    subject: initialSub,
    topic: initialTopic,
    tag: config.tag || "",
    is_pinned: Boolean(config.is_pinned)
  };

  const { overlay, sheet } = actions.openBottomSheetDrawer(
    "questionNoteBottomSheetOverlay",
    "questionNoteBottomSheet",
    closeQuestionNoteSheet
  );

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
    const subjects = actions.getSortedCatalogSubjects();
    if (!subjects.some((s) => s.toLowerCase() === initialSub.toLowerCase())) {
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
            ${subjects.map((s) => `<button type="button" class="btn-note-pick-chip ${s.toLowerCase() === initialSub.toLowerCase() ? "selected" : ""}" data-sub="${escapeHtmlText(s)}" onclick="selectNoteEditorSubject('${encodeURIComponent(s)}')">${escapeHtmlText(s)}</button>`).join("")}
          </div>
        </div>
        <div>
          <span class="note-picker-sec-label">Sub-Topic</span>
          <div id="notePickerTopicsWrap" class="note-picker-chips-wrap">
            ${topics.map((t) => `<button type="button" class="btn-note-pick-chip ${t.toLowerCase() === initialTopic.toLowerCase() ? "selected" : ""}" data-topic="${escapeHtmlText(t)}" onclick="selectNoteEditorTopic('${encodeURIComponent(t)}')">${escapeHtmlText(t)}</button>`).join("")}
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
        ${NOTE_TAGS.map((t) => `<button type="button" class="btn-note-tag-opt ${activeNoteTarget.tag === t.key ? "selected" : ""}" data-tag="${t.key}" onclick="selectEditorNoteTag('${t.key}')">${t.icon}<span>${t.label}</span></button>`).join("")}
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
        <h4 class="note-topbar-heading">${config.hasExisting ? "Edit Note" : isStandalone ? "New Rule / Note" : "Question Note"}</h4>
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

  actions.showBottomSheetDrawer(overlay, sheet);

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
        const focusTarget = isStandalone && !existingTitle ? titleEl : ta;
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

export function openStandaloneNoteSheet(noteId = null, defaultSubject = "", defaultTopic = "") {
  const existingRec = noteId ? userNotesRecordsMap.get(String(noteId)) : null;
  const generatedId = existingRec
    ? existingRec.question_id
    : `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const sub =
    existingRec?.subject ||
    defaultSubject ||
    state.activeSubject ||
    actions.getSortedCatalogSubjects()[0] ||
    "General Studies";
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
}

export function openEditNoteById(encodedId) {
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
}

export function openQuestionNoteSheet(mode, idx) {
  let q = null;
  if (mode === "flashcards") q = state.flashcardDeck[idx];
  else if (mode === "review") q = state.testQuestions[idx];
  else q = state.practiceQuestions[idx];

  if (!q || !q.id) return;

  const qIdStr = String(q.id);
  const existingRec = userNotesRecordsMap.get(qIdStr);
  const existingText = existingRec?.note_text || getQuestionNote(qIdStr);
  const origin = actions.resolveQuestionOriginMeta(q, idx);
  const rawText = actions.getLocalizedText(q.content).replace(/\s+/g, " ").trim();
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
}

export function closeQuestionNoteSheet() {
  noteVoiceEngine.stop(true);
  actions.closeBottomSheetDrawer("questionNoteBottomSheetOverlay", "questionNoteBottomSheet");
  activeNoteTarget = null;
}

export async function submitQuestionNote() {
  noteVoiceEngine.stop(true);
  if (!activeNoteTarget) return;

  const qIdStr = activeNoteTarget.question_id;
  const noteVal = (document.getElementById("inputQuestionNoteText")?.value || "").trim();
  const titleVal = (document.getElementById("inputQuestionNoteTitle")?.value || "").trim();

  if (!noteVal) {
    if (activeNoteTarget.hasExisting) return deleteQuestionNote(qIdStr);
    return actions.showSelectionToast("Write or speak a note before saving");
  }

  const isStandalone = activeNoteTarget.note_type === "standalone";
  const subVal = (activeNoteTarget.subject || "General Studies").trim();
  const topicVal = isStandalone
    ? (document.getElementById("inputStandaloneNoteTopic")?.value || activeNoteTarget.topic || "").trim() ||
      "General Notes"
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
  actions.showSelectionToast(isStandalone ? "📝 Rule / Note saved" : "💡 Note saved");

  const roll = state.currentCandidate?.roll_number;
  if (!roll) return;
  queuePendingNoteOp(roll, qIdStr, { action: "upsert", ...record });
  try {
    await upsertNoteRecordToCloud(roll, record);
    clearPendingNoteOp(roll, qIdStr);
  } catch (err) {
    console.error("Note cloud sync failed:", err);
    actions.showSelectionToast("Saved locally (Cloud sync pending)");
  }
}

export async function deleteQuestionNote(questionId) {
  if (!questionId) return;
  const qIdStr = String(questionId);
  const prevRec =
    userNotesRecordsMap.get(qIdStr) ||
    (getQuestionNote(qIdStr) ? normalizeNoteRecord({ question_id: qIdStr, note_text: getQuestionNote(qIdStr) }) : null);

  closeQuestionNoteSheet();
  userNotesRecordsMap.delete(qIdStr);
  userQuestionNotesMap.delete(qIdStr);
  persistQuestionNotesCache();
  syncQuestionNoteVisuals(qIdStr, "");
  refreshVisibleNotesSurfaces();

  actions.showSelectionToast(
    "Note deleted",
    prevRec
      ? async () => {
          userNotesRecordsMap.set(qIdStr, prevRec);
          if (prevRec.note_type !== "standalone") {
            userQuestionNotesMap.set(qIdStr, prevRec.note_text);
            syncQuestionNoteVisuals(qIdStr, prevRec.note_text);
          }
          persistQuestionNotesCache();
          refreshVisibleNotesSurfaces();
          actions.showSelectionToast("Note restored");
          if (state.currentCandidate?.roll_number) {
            try {
              await upsertNoteRecordToCloud(state.currentCandidate.roll_number, prevRec);
            } catch (e) {}
          }
        }
      : null
  );

  const roll = state.currentCandidate?.roll_number;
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
}

// Global inline-handler bindings
window.toggleNoteStripExpand = toggleNoteStripExpand;
window.toggleNoteGroupCollapse = toggleNoteGroupCollapse;
window.openNoteActionMenu = openNoteActionMenu;
window.closeNoteActionMenu = closeNoteActionMenu;
window.triggerEditNoteFromMenu = triggerEditNoteFromMenu;
window.triggerPinNoteFromMenu = triggerPinNoteFromMenu;
window.triggerViewNoteQFromMenu = triggerViewNoteQFromMenu;
window.triggerCopyNoteFromMenu = triggerCopyNoteFromMenu;
window.triggerDeleteNoteFromMenu = triggerDeleteNoteFromMenu;
window.openNewNoteForActiveSubject = openNewNoteForActiveSubject;
window.setSubjectNotesTagFilter = setSubjectNotesTagFilter;
window.setSubjectNotesTopicFilter = setSubjectNotesTopicFilter;
window.filterSubjectNotesSearch = filterSubjectNotesSearch;
window.clearSubjectNotesSearch = clearSubjectNotesSearch;
window.openMyNotesModal = openMyNotesModal;
window.closeMyNotesModal = closeMyNotesModal;
window.toggleNotesWsSearch = toggleNotesWsSearch;
window.openNewNoteFromWorkspace = openNewNoteFromWorkspace;
window.setMyNotesModalSubject = setMyNotesModalSubject;
window.setMyNotesModalTopic = setMyNotesModalTopic;
window.setMyNotesModalTag = setMyNotesModalTag;
window.filterMyNotesModalSearch = filterMyNotesModalSearch;
window.clearNotesWsDeskSearch = clearNotesWsDeskSearch;
window.togglePinNoteById = togglePinNoteById;
window.viewNoteQuestion = viewNoteQuestion;
window.toggleNoteVoiceDictation = toggleNoteVoiceDictation;
window.toggleNoteVoiceLanguage = toggleNoteVoiceLanguage;
window.selectEditorNoteTag = selectEditorNoteTag;
window.toggleEditorNotePin = toggleEditorNotePin;
window.toggleNoteMetaPicker = toggleNoteMetaPicker;
window.selectNoteEditorSubject = selectNoteEditorSubject;
window.selectNoteEditorTopic = selectNoteEditorTopic;
window.onCustomNoteTopicInput = onCustomNoteTopicInput;
window.openStandaloneNoteSheet = openStandaloneNoteSheet;
window.openEditNoteById = openEditNoteById;
window.openQuestionNoteSheet = openQuestionNoteSheet;
window.closeQuestionNoteSheet = closeQuestionNoteSheet;
window.submitQuestionNote = submitQuestionNote;
window.deleteQuestionNote = deleteQuestionNote;
