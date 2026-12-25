import { supabaseClient } from "./config.js";
import { appStorage } from "./storage.js";
import { getLocalDateString, getAttemptLocalDate, isSunday } from "./utils.js";
import { state, actions } from "./state.js";
import { closeThreeDotsMenu } from "./stage-ui.js";

// ==========================================================================
// PLAYLIST ENGINE (CRUD MODALS, ROLLOVER, MEMBERSHIP, SWIPE-REMOVE & SHEET)
// ==========================================================================
let selectedTestForPlaylist = null;
let activePlaylistMenuTarget = null;
let pendingDeleteTarget = null;
let lastDeletedPlaylistSnapshot = null;
let lastRemovedPayload = null;

// ==========================================================================
// 1. PLAYLIST VISUAL METADATA & SHARED HELPERS
// ==========================================================================
export function getPlaylistAddBtnHtml(pId, pName) {
  return `<button type="button" class="btn-create-playlist-trigger" style="margin-top: 10px; grid-column: 1 / -1;" onclick="enableLibrarySelectionMode('${pId}', '${pName.replace(/'/g, "\\'")}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg><span>Add Sets to ${pName}</span></button>`;
}

export function getPlaylistVisualTheme(pName) {
  const n = (pName || "").trim().toLowerCase();
  if (n === "today")
    return {
      theme: "theme-today",
      heroClass: "hero-today",
      category: "execution",
      icon: "🔥",
      label: "Today's Payload",
      tag: "PRIMARY EXECUTION",
      artBg: "linear-gradient(135deg, #1e3a8a, #2563eb)"
    };
  if (n === "tomorrow")
    return {
      theme: "theme-tomorrow",
      heroClass: "hero-tomorrow",
      category: "staging",
      icon: "⏳",
      label: "Tomorrow's Queue",
      tag: "NEXT DAY STAGING",
      artBg: "linear-gradient(135deg, #0c4a6e, #0284c7)"
    };
  if (n === "this week")
    return {
      theme: "theme-week",
      heroClass: "hero-week",
      category: "staging",
      icon: "📅",
      label: "This Week Backlog",
      tag: "ROLLOVER & WEEKLY",
      artBg: "linear-gradient(135deg, #78350f, #d97706)"
    };
  if (n === "starred sets")
    return {
      theme: "theme-starred",
      heroClass: "hero-starred",
      category: "curated",
      icon: "⭐",
      label: "Starred Sets",
      tag: "VIP BOOKMARKS",
      artBg: "linear-gradient(135deg, #92400e, #f59e0b)"
    };
  return {
    theme: "theme-custom",
    heroClass: "",
    category: "curated",
    icon: "📁",
    label: pName,
    tag: "CUSTOM COLLECTION",
    artBg: "linear-gradient(135deg, #4c1d95, #7c3aed)"
  };
}

// ==========================================================================
// 2. CREATE, EDIT, CLEAR & DELETE PLAYLIST MODALS + ACTION MENU
// ==========================================================================
export function openCreatePlaylistModal(fromSpecificTest = false) {
  if (!fromSpecificTest) selectedTestForPlaylist = null;
  const inp = document.getElementById("inputNewPlaylistName");
  if (inp) inp.value = "";
  actions.toggleModalDOM("createPlaylistModal", true);
  setTimeout(() => inp?.focus(), 60);
}

export const closeCreatePlaylistModal = () => actions.toggleModalDOM("createPlaylistModal", false);

export async function handleCreatePlaylistSubmit(e) {
  e.preventDefault();
  const inp = document.getElementById("inputNewPlaylistName");
  const name = inp ? inp.value.trim() : "";
  if (!name) return;
  const btn = document.getElementById("btnSubmitNewPlaylist");
  if (btn) {
    btn.innerText = "Creating...";
    btn.disabled = true;
  }
  try {
    const existing = state.userPlaylists.find((p) => p.playlist_name.trim().toLowerCase() === name.toLowerCase());
    if (existing) {
      closeCreatePlaylistModal();
      actions.showSelectionToast(`Playlist "${name}" already exists`);
      return;
    }
    const { error } = await supabaseClient.from("playlists").insert({
      student_roll: state.currentCandidate.roll_number,
      playlist_name: name,
      is_system_playlist: false,
      display_order: 10
    });
    if (error) throw error;

    closeCreatePlaylistModal();
    await fetchPlaylistsAndCheckRollover();
    if (!actions.autoExpandPlaylistCard(name)) await actions.renderHomePlaylists();

    if (selectedTestForPlaylist) {
      openPlaylistBottomSheet(selectedTestForPlaylist);
    }
  } catch (err) {
    actions.showAppNoticeModal(
      "Playlist Error",
      "Could Not Create Playlist",
      err.message,
      "⚠️",
      "Retry",
      () => openCreatePlaylistModal(Boolean(selectedTestForPlaylist))
    );
  } finally {
    if (btn) {
      btn.innerText = "Create Playlist";
      btn.disabled = false;
    }
  }
}

export const promptNewPlaylistFromSheet = () => openCreatePlaylistModal(true);

export function openPlaylistActionMenu(event, playlistId, playlistName, isSystem = false) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  closeThreeDotsMenu();
  let realId = playlistId;
  if (String(playlistId).startsWith("system_")) {
    const matched = state.userPlaylists.find((p) => p.playlist_name === playlistName);
    realId = matched ? matched.id : playlistId;
  }
  activePlaylistMenuTarget = { id: realId, name: playlistName, isSystem };

  const menu = document.getElementById("playlistActionMenu");
  const overlay = document.getElementById("playlistActionMenuOverlay");
  const btnEdit = document.getElementById("btnPlaylistActionEdit");
  const btnClear = document.getElementById("btnPlaylistActionClear");
  const btnDel = document.getElementById("btnPlaylistActionDelete");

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

  actions.openAnchoredPopupMenu(event.currentTarget, menu, overlay, 160, 100);
}

export function closePlaylistActionMenu() {
  actions.closeAnchoredPopupMenu("playlistActionMenu", "playlistActionMenuOverlay");
  activePlaylistMenuTarget = null;
}

export function triggerEditPlaylistFromMenu() {
  const t = activePlaylistMenuTarget;
  closePlaylistActionMenu();
  if (!t || t.isSystem) return;
  openEditPlaylistModal(t.id, t.name);
}

export function triggerClearPlaylistFromMenu() {
  const t = activePlaylistMenuTarget;
  closePlaylistActionMenu();
  if (!t) return;
  openDeletePlaylistModal(t.id, t.name, true);
}

export function triggerDeletePlaylistFromMenu() {
  const t = activePlaylistMenuTarget;
  closePlaylistActionMenu();
  if (!t || t.isSystem) return;
  openDeletePlaylistModal(t.id, t.name, false);
}

export function openEditPlaylistModal(pId, pName) {
  const idIn = document.getElementById("editPlaylistId");
  const nameIn = document.getElementById("inputEditPlaylistName");
  if (idIn) idIn.value = pId;
  if (nameIn) nameIn.value = pName;
  actions.toggleModalDOM("editPlaylistModal", true);
  setTimeout(() => nameIn?.focus(), 60);
}

export const closeEditPlaylistModal = () => actions.toggleModalDOM("editPlaylistModal", false);

export async function handleEditPlaylistSubmit(e) {
  e.preventDefault();
  const pId = document.getElementById("editPlaylistId")?.value;
  const newName = document.getElementById("inputEditPlaylistName")?.value.trim();
  if (!pId || !newName) return;
  const btn = document.getElementById("btnSubmitEditPlaylist");
  if (btn) {
    btn.innerText = "Saving...";
    btn.disabled = true;
  }
  try {
    const { error } = await supabaseClient.from("playlists").update({ playlist_name: newName }).eq("id", pId);
    if (error) throw error;
    closeEditPlaylistModal();
    await fetchPlaylistsAndCheckRollover();
    await actions.renderHomePlaylists();
  } catch (err) {
    actions.showAppNoticeModal("Update Error", "Failed to Rename Playlist", err.message, "⚠️", "Dismiss");
  } finally {
    if (btn) {
      btn.innerText = "Save Changes";
      btn.disabled = false;
    }
  }
}

export function openDeletePlaylistModal(pId, pName, isClearOnly) {
  pendingDeleteTarget = { id: pId, name: pName, isClearOnly };
  const modal = document.getElementById("deletePlaylistConfirmModal");
  const tEl = document.getElementById("deleteModalTitle");
  const hEl = document.getElementById("deleteModalHeading");
  const msgEl = document.getElementById("deleteModalMessage");
  const btn = document.getElementById("btnConfirmDeletePlaylist");
  const badge = modal?.querySelector(".notice-icon-badge");

  if (modal) modal.classList.toggle("is-clear-mode", Boolean(isClearOnly));

  const items = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(pId));
  let totalQs = 0;
  items.forEach((i) => {
    const c = state.catalogMap.get(String(i.test_id));
    totalQs += c ? c.total_questions || 10 : 10;
  });

  if (hEl) {
    let scopePill = document.getElementById("deleteModalScopePill");
    if (!scopePill) {
      scopePill = document.createElement("div");
      scopePill.id = "deleteModalScopePill";
      scopePill.className = "delete-scope-pill";
      hEl.parentNode.insertBefore(scopePill, hEl);
    }
    scopePill.innerText =
      items.length > 0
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
    if (msgEl)
      msgEl.innerText = `All queued sets will be removed from this playlist. Your playlist folder will remain intact.`;
    if (btn) {
      btn.innerText = "Clear Sets";
      btn.onclick = confirmDeletePlaylist;
    }
  } else {
    if (tEl) tEl.innerText = "Permanent Removal";
    if (hEl) hEl.innerText = `Delete "${pName}"?`;
    if (msgEl)
      msgEl.innerText = `This playlist and its queued references will be removed. You can undo immediately from the toast.`;
    if (btn) {
      btn.innerText = "Delete Playlist";
      btn.onclick = confirmDeletePlaylist;
    }
  }
  actions.toggleModalDOM("deletePlaylistConfirmModal", true);
}

export function closeDeletePlaylistModal() {
  actions.toggleModalDOM("deletePlaylistConfirmModal", false);
  pendingDeleteTarget = null;
}

export async function triggerUndoPlaylistDelete() {
  if (!lastDeletedPlaylistSnapshot || !state.currentCandidate) return;
  const snap = lastDeletedPlaylistSnapshot;
  lastDeletedPlaylistSnapshot = null;
  const roll = state.currentCandidate.roll_number;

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
      const rowsToInsert = snap.items.map((it) => ({
        playlist_id: targetPlaylistId,
        test_id: it.test_id,
        student_roll: roll,
        is_rollover: Boolean(it.is_rollover)
      }));
      const { error: itemsErr } = await supabaseClient.from("playlist_items").insert(rowsToInsert);
      if (itemsErr) throw itemsErr;
    }

    await fetchPlaylistsAndCheckRollover();
    if (!actions.autoExpandPlaylistCard(snap.playlist.playlist_name)) await actions.renderHomePlaylists();
    actions.showSelectionToast(`Restored "${snap.playlist.playlist_name}"`);
  } catch (err) {
    console.error("Undo playlist delete failed:", err);
    actions.showSelectionToast("Could not restore playlist.");
  }
}

export async function confirmDeletePlaylist() {
  if (!pendingDeleteTarget) return;
  const { id, name, isClearOnly } = pendingDeleteTarget;
  const btn = document.getElementById("btnConfirmDeletePlaylist");
  if (btn) {
    btn.innerText = "Processing...";
    btn.disabled = true;
  }

  const playlistObj = state.userPlaylists.find((p) => String(p.id) === String(id)) || {
    id,
    playlist_name: name,
    is_system_playlist: false,
    display_order: 10
  };
  const itemsBackup = state.userPlaylistItems
    .filter((pi) => String(pi.playlist_id) === String(id))
    .map((pi) => ({ ...pi }));

  try {
    if (isClearOnly) {
      const { error } = await supabaseClient
        .from("playlist_items")
        .delete()
        .eq("playlist_id", id)
        .eq("student_roll", state.currentCandidate.roll_number);
      if (error) throw error;
    } else {
      await supabaseClient.from("playlist_items").delete().eq("playlist_id", id);
      const { error } = await supabaseClient.from("playlists").delete().eq("id", id);
      if (error) throw error;
    }
    lastDeletedPlaylistSnapshot = { playlist: { ...playlistObj }, items: itemsBackup, isClearOnly };
    closeDeletePlaylistModal();
    await fetchPlaylistsAndCheckRollover();
    await actions.renderHomePlaylists();
    actions.showSelectionToast(
      isClearOnly ? `Cleared "${name}"` : `Deleted "${name}"`,
      triggerUndoPlaylistDelete
    );
  } catch (err) {
    actions.showAppNoticeModal("Error", "Action Failed", err.message, "⚠️", "Dismiss");
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ==========================================================================
// 3. PLAYLIST SYNC & DATE-AWARE SMART ROLLOVER ENGINE
// ==========================================================================
export async function fetchPlaylistsAndCheckRollover() {
  if (!state.currentCandidate) return;
  const roll = state.currentCandidate.roll_number;
  try {
    let { data: pData, error: pErr } = await supabaseClient
      .from("playlists")
      .select("*")
      .eq("student_roll", roll)
      .order("display_order", { ascending: true });
    if (pErr) console.error("Playlists fetch error:", pErr);

    const required = [
      { name: "Today", order: 1 },
      { name: "Tomorrow", order: 2 },
      { name: "This Week", order: 3 },
      { name: "Starred Sets", order: 4 }
    ];
    let missing = [];
    if (!pData || pData.length === 0) {
      missing = required.map((r) => ({
        student_roll: roll,
        playlist_name: r.name,
        is_system_playlist: true,
        display_order: r.order
      }));
    } else {
      required.forEach((r) => {
        if (!pData.some((p) => p.playlist_name === r.name)) {
          missing.push({
            student_roll: roll,
            playlist_name: r.name,
            is_system_playlist: true,
            display_order: r.order
          });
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
    (pData || []).forEach((p) => {
      const pNameKey = (p.playlist_name || "").trim().toLowerCase();
      if (!seenPlaylistNames.has(pNameKey)) {
        seenPlaylistNames.add(pNameKey);
        uniquePlaylists.push(p);
      }
    });
    state.userPlaylists = uniquePlaylists;

    const { data: piData } = await supabaseClient.from("playlist_items").select("*").eq("student_roll", roll);
    const uniqueItems = [];
    const seenItemKeys = new Set();
    (piData || []).forEach((item) => {
      const key = `${item.playlist_id}_${item.test_id}`;
      if (!seenItemKeys.has(key)) {
        seenItemKeys.add(key);
        uniqueItems.push(item);
      }
    });
    state.userPlaylistItems = uniqueItems;

    const todayStr = getLocalDateString();
    const todayAttRows = await actions.syncAttemptHistory(false);

    const uniqueSetsAttemptedToday = new Map();
    let customMockAttemptedToday = 0;
    (todayAttRows || []).forEach((a) => {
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

    const actualExamAttemptedToday =
      Array.from(uniqueSetsAttemptedToday.values()).reduce((sum, q) => sum + q, 0) + customMockAttemptedToday;

    let { data: dpData } = await supabaseClient
      .from("daily_performance")
      .select("*")
      .eq("student_roll", roll)
      .eq("target_date", todayStr)
      .maybeSingle();

    const isSun = isSunday();
    const savedSunPool = isSun ? appStorage.getJSON(`daily_booster_pool_${roll}_${todayStr}`, []) : [];
    const sunReq = savedSunPool.length > 0 ? Math.min(50, Math.ceil(savedSunPool.length * 0.7)) : 0;
    const sunCrucibleAtt = uniqueSetsAttemptedToday.get(-1) || 0;

    const targetHitToday = isSun
      ? Boolean(
          dpData?.is_century_hit ||
            (state.dailyPerf?.target_date === todayStr && state.dailyPerf?.is_century_hit) ||
            (sunReq > 0 && sunCrucibleAtt >= sunReq)
        )
      : actualExamAttemptedToday >= 100;

    const yesterday = getLocalDateString(new Date(Date.now() - 86400000));
    const { data: yData } = await supabaseClient
      .from("daily_performance")
      .select("streak_count, is_century_hit")
      .eq("student_roll", roll)
      .eq("target_date", yesterday)
      .maybeSingle();

    const baseStreak = yData && yData.is_century_hit ? yData.streak_count || 0 : 0;
    const correctStreakToday = targetHitToday ? baseStreak + 1 : baseStreak;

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

        await supabaseClient
          .from("daily_performance")
          .update({
            total_questions_attempted: resolvedAttempted,
            is_century_hit: resolvedHit,
            streak_count: correctStreakToday
          })
          .eq("id", dpData.id);
      }
      state.dailyPerf = dpData;
    } else {
      const { data: insData } = await supabaseClient
        .from("daily_performance")
        .insert({
          student_roll: roll,
          target_date: todayStr,
          total_questions_attempted: resolvedAttempted,
          is_century_hit: resolvedHit,
          streak_count: correctStreakToday
        })
        .select()
        .single();
      if (insData) state.dailyPerf = insData;
    }

    actions.updateHeaderBadges();

    appStorage.setJSON("cache_daily_perf_" + roll, state.dailyPerf);
    appStorage.setJSON("cache_playlists_" + roll, state.userPlaylists);
    appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);

    const serverLastRollover = state.currentCandidate?.last_rollover_date;
    if (serverLastRollover !== todayStr && !isSunday()) {
      const todayList = actions.getSystemPlaylist("Today");
      const tomorrowList = actions.getSystemPlaylist("Tomorrow");
      const weekList = actions.getSystemPlaylist("This Week");

      if (todayList && tomorrowList) {
        const targetRolloverDate = serverLastRollover || getLocalDateString(new Date(Date.now() - 86400000));
        const todayItems = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(todayList.id));
        const weekItemTestIds = new Set(
          state.userPlaylistItems
            .filter((pi) => weekList && String(pi.playlist_id) === String(weekList.id))
            .map((pi) => String(pi.test_id))
        );

        const testIdsToDelete = [];
        const testIdsToBacklog = [];

        todayItems.forEach((item) => {
          const tid = String(item.test_id);
          const wasAttemptedOnDate = (todayAttRows || []).some(
            (a) =>
              String(a.test_id) === tid &&
              (getAttemptLocalDate(a.attempt_date) === targetRolloverDate ||
                getAttemptLocalDate(a.attempt_date) === todayStr)
          );

          if (wasAttemptedOnDate || weekItemTestIds.has(tid)) {
            testIdsToDelete.push(item.test_id);
          } else {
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
      if (state.currentCandidate) state.currentCandidate.last_rollover_date = todayStr;

      const { data: piData2 } = await supabaseClient.from("playlist_items").select("*").eq("student_roll", roll);
      state.userPlaylistItems = piData2 || [];
      appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
    }
  } catch (error) {
    console.error("Playlist Init Error:", error);
  }
}

// ==========================================================================
// 4. SWIPE-REMOVE, STAR SET, MOVE TO TODAY & MEMBERSHIP SHEET
// ==========================================================================
function animateAndRemoveWrapper(wrapper, onComplete) {
  if (!wrapper || !wrapper.parentElement) {
    if (onComplete) onComplete();
    return;
  }
  const container = wrapper.parentElement;
  const siblings = Array.from(container.children).filter((child) => child !== wrapper && child.nodeType === 1);

  const firstPositions = new Map();
  siblings.forEach((child) => {
    firstPositions.set(child, child.getBoundingClientRect());
  });

  wrapper.style.display = "none";

  siblings.forEach((child) => {
    const firstRect = firstPositions.get(child);
    const lastRect = child.getBoundingClientRect();
    const deltaX = firstRect.left - lastRect.left;
    const deltaY = firstRect.top - lastRect.top;

    if (deltaX !== 0 || deltaY !== 0) {
      child.style.transition = "none";
      child.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
    }
  });

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      siblings.forEach((child) => {
        child.style.transition = "transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)";
        child.style.transform = "";
      });
    });
  });

  setTimeout(() => {
    siblings.forEach((child) => {
      child.style.transition = "";
    });
    if (onComplete) onComplete();
  }, 280);
}

export async function triggerUndoPlaylistRemove() {
  if (!lastRemovedPayload) return;
  const { pId, testId, pName } = lastRemovedPayload;
  lastRemovedPayload = null;
  await togglePlaylistMembership(pId, Number(testId) || testId, false);
  actions.showSelectionToast(`Restored to "${pName}"`);
}

export async function executeSwipeRemove(pId, testId, pName, el) {
  const numericTestId = Number(testId) || testId;
  const isViewingThisPlaylist = String(state.activeDashboardPlaylistId) === String(pId);
  const wrapper =
    el?.closest(".swipe-item-wrapper") ||
    (isViewingThisPlaylist
      ? document.querySelector(
          `.yt-playlist-stage .swipe-item-wrapper[data-playlist-id="${pId}"][data-test-id="${numericTestId}"]`
        )
      : null);
  lastRemovedPayload = { pId, testId: numericTestId, pName };

  if (wrapper && wrapper.offsetParent !== null) {
    animateAndRemoveWrapper(wrapper, async () => {
      wrapper.remove();
      await togglePlaylistMembership(pId, numericTestId, true, true);
      actions.showSelectionToast(`Removed from "${pName}"`, triggerUndoPlaylistRemove);
    });
  } else {
    await togglePlaylistMembership(pId, numericTestId, true, true);
    actions.showSelectionToast(`Removed from "${pName}"`, triggerUndoPlaylistRemove);
  }
}

export async function toggleStarSet(event, testId) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const btnEl = event?.currentTarget;
  if (btnEl) btnEl.blur();

  const starredList = actions.getSystemPlaylist("Starred Sets");
  if (!starredList || !state.currentCandidate) return;
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate(10);
    } catch (e) {}
  }

  const inList = state.userPlaylistItems.some(
    (pi) => String(pi.playlist_id) === String(starredList.id) && String(pi.test_id) === String(testId)
  );

  if (inList) {
    await executeSwipeRemove(starredList.id, testId, "Starred Sets", null);
  } else {
    await togglePlaylistMembership(starredList.id, testId, false, true);
    actions.showSelectionToast(`Added to "Starred Sets"`);
  }
}

export async function moveSetToToday(event, fromPlaylistId, testId) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (!state.currentCandidate) return;
  const roll = state.currentCandidate.roll_number;
  const todayList = actions.getSystemPlaylist("Today");
  if (!todayList || String(todayList.id) === String(fromPlaylistId)) return;
  const numTestId = Number(testId) || testId;
  const alreadyInToday = state.userPlaylistItems.some(
    (pi) => String(pi.playlist_id) === String(todayList.id) && String(pi.test_id) === String(numTestId)
  );
  const backupItems = state.userPlaylistItems.map((pi) => ({ ...pi }));

  state.userPlaylistItems = state.userPlaylistItems.filter(
    (pi) => !(String(pi.playlist_id) === String(fromPlaylistId) && String(pi.test_id) === String(numTestId))
  );
  if (!alreadyInToday) {
    state.userPlaylistItems.push({ playlist_id: todayList.id, test_id: numTestId, student_roll: roll, is_rollover: false });
  }
  appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);

  syncPlaylistTelemetryInPlace(fromPlaylistId, true, numTestId);
  syncPlaylistTelemetryInPlace(todayList.id, false, numTestId);

  actions.showSelectionToast(`Moved to "Today's Payload"`, async () => {
    state.userPlaylistItems = backupItems;
    appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);
    actions.renderHomePlaylists();
    await supabaseClient
      .from("playlist_items")
      .upsert({ playlist_id: fromPlaylistId, test_id: numTestId, student_roll: roll });
    if (!alreadyInToday) {
      await supabaseClient
        .from("playlist_items")
        .delete()
        .match({ playlist_id: todayList.id, test_id: numTestId, student_roll: roll });
    }
    actions.showSelectionToast("Move undone");
  });

  try {
    await supabaseClient
      .from("playlist_items")
      .delete()
      .match({ playlist_id: fromPlaylistId, test_id: numTestId, student_roll: roll });
    if (!alreadyInToday) {
      await supabaseClient
        .from("playlist_items")
        .insert({ playlist_id: todayList.id, test_id: numTestId, student_roll: roll });
    }
  } catch (err) {
    console.error("Move to Today sync failed:", err);
  }
}

export function openPlaylistBottomSheet(testId) {
  selectedTestForPlaylist = testId;
  const bs = document.getElementById("playlistBottomSheet");
  const overlay = document.getElementById("playlistBottomSheetOverlay");
  const opts = document.getElementById("bottomSheetOptionsContainer");
  if (!bs || !opts) return;
  let html = "";
  state.userPlaylists.forEach((p) => {
    const inList = state.userPlaylistItems.some(
      (pi) => String(pi.playlist_id) === String(p.id) && String(pi.test_id) === String(testId)
    );
    const icon =
      p.playlist_name === "Today"
        ? "🔥"
        : p.playlist_name === "Tomorrow"
          ? "⏳"
          : p.playlist_name === "This Week"
            ? "📅"
            : p.playlist_name === "Starred Sets"
              ? "⭐"
              : "📁";

    const bookmarkSvg = inList
      ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="var(--tcs-blue-accent)" stroke="var(--tcs-blue-accent)" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path><polyline points="9 10 12 13 16 8" stroke="#ffffff" stroke-width="2" fill="none"></polyline></svg>`
      : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;
    html += `
      <div class="playlist-select-row" onclick="togglePlaylistMembership('${p.id}', ${testId}, ${inList})">
        <div class="playlist-select-left"><span class="playlist-select-icon">${icon}</span><span class="playlist-select-title">${p.playlist_name}</span></div>
        <div style="display:flex; align-items:center; gap:8px;">${inList ? '<span style="color:var(--success-dark); font-weight:800; font-size:11.5px; letter-spacing:0.3px;">SAVED</span>' : ""}<span class="playlist-select-checkbox">${bookmarkSvg}</span></div>
      </div>
    `;
  });
  opts.innerHTML = html;
  actions.showBottomSheetDrawer(overlay, bs);
}

export const closePlaylistBottomSheet = () =>
  actions.closeBottomSheetDrawer("playlistBottomSheetOverlay", "playlistBottomSheet");

function syncStarButtonsVisual(testId, isStarred, animatePop = false) {
  document.querySelectorAll(`.btn-star-set[data-test-id="${testId}"]`).forEach((btn) => {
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
  const pl = state.userPlaylists.find((p) => String(p.id) === String(pId));
  if (!pl) return false;

  const isTodayPl = pl.playlist_name === "Today";
  const items = state.userPlaylistItems.filter((pi) => String(pi.playlist_id) === String(pId));
  let totalQs = 0;
  let unattCnt = 0,
    revCnt = 0,
    mastCnt = 0;
  let doneTodayCnt = 0,
    pendingTodayCnt = 0;
  items.forEach((i) => {
    const m = actions.getSetScoreMeta(i.test_id);
    totalQs += m.qCount;
    if (isTodayPl) {
      if (actions.isSetAttemptedToday(i.test_id)) doneTodayCnt++;
      else pendingTodayCnt++;
    } else {
      if (!m.isAtt) unattCnt++;
      else if (m.status === "mastered") mastCnt++;
      else revCnt++;
    }
  });

  const railRow = document.querySelector(`.yt-playlists-rail .yt-folder-row[onclick*="'${pId}'"]`);
  if (railRow) {
    const badge = railRow.querySelector(".yt-thumb-badge");
    if (badge) badge.innerText = `${items.length} ${items.length === 1 ? "set" : "sets"}`;
    const metaEl = railRow.querySelector(".yt-folder-meta");
    if (metaEl) {
      const totalCrossStarred = (state.userStarredQuestions || []).length;
      const starredQsTag =
        pl.playlist_name === "Starred Sets" && totalCrossStarred > 0 ? ` • ⭐ ${totalCrossStarred} Qs` : "";
      const railSummary =
        isTodayPl && items.length > 0
          ? `${doneTodayCnt}/${items.length} Done • ${totalQs} Qs`
          : `${items.length} Sets • ${totalQs} Qs`;
      metaEl.innerText = `${railSummary}${starredQsTag}`;
    }
  }

  const isStageOpenForThis = String(state.activeDashboardPlaylistId) === String(pId);
  if (!isStageOpenForThis) return true;

  if (wasRemoved) {
    if (testId !== null) {
      const leftoverCard = document.querySelector(
        `.yt-playlist-stage .swipe-item-wrapper[data-playlist-id="${pId}"][data-test-id="${testId}"]`
      );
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
      if (
        stageGridEl &&
        state.ytStageFilter === "all" &&
        pendingTodayCnt === 0 &&
        doneTodayCnt > 0 &&
        !stageGridEl.querySelector(".yt-today-all-done-banner")
      ) {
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
      emptyDiv.style.cssText =
        "text-align:center; padding:28px 16px; color:var(--text-muted); font-size:12.5px; font-weight:600; grid-column:1 / -1;";
      emptyDiv.innerHTML = `No sets in "${vis.label}" yet. Tap <strong>+</strong> to stage sets from Library.`;
      stageGrid.insertBefore(emptyDiv, stageGrid.querySelector(".btn-create-playlist-trigger") || null);
    }
    return true;
  }

  return false;
}

export async function togglePlaylistMembership(pId, testId, inList, skipFullRerender = false) {
  if (!state.currentCandidate) return;
  const roll = state.currentCandidate.roll_number;

  if (inList) {
    state.userPlaylistItems = state.userPlaylistItems.filter(
      (pi) => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId))
    );
  } else {
    state.userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
  }

  appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);

  const starredList = actions.getSystemPlaylist("Starred Sets");
  if (starredList && String(starredList.id) === String(pId)) {
    syncStarButtonsVisual(testId, !inList, true);
  }

  const overlay = document.getElementById("playlistBottomSheetOverlay");
  if (overlay && overlay.classList.contains("open")) {
    openPlaylistBottomSheet(testId);
    const plObj = state.userPlaylists.find((p) => String(p.id) === String(pId));
    const plName = plObj ? plObj.playlist_name : "Playlist";
    if (inList) {
      lastRemovedPayload = { pId, testId: Number(testId) || testId, pName: plName };
      actions.showSelectionToast(`Removed from "${plName}"`, triggerUndoPlaylistRemove);
    } else {
      actions.showSelectionToast(`Added to "${plName}"`);
    }
  }

  const handledInPlace = syncPlaylistTelemetryInPlace(pId, inList, testId);
  if (!handledInPlace && !skipFullRerender) {
    actions.renderHomePlaylists();
  }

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
      state.userPlaylistItems.push({ playlist_id: pId, test_id: testId, student_roll: roll });
    } else {
      state.userPlaylistItems = state.userPlaylistItems.filter(
        (pi) => !(String(pi.playlist_id) === String(pId) && String(pi.test_id) === String(testId))
      );
    }

    appStorage.setJSON("cache_playlist_items_" + roll, state.userPlaylistItems);

    if (starredList && String(starredList.id) === String(pId)) {
      syncStarButtonsVisual(testId, inList, false);
    }

    if (overlay && overlay.classList.contains("open")) {
      openPlaylistBottomSheet(testId);
    }
    if (!syncPlaylistTelemetryInPlace(pId, !inList, testId)) {
      actions.renderHomePlaylists();
    }
    actions.showSelectionToast("Network sync failed. Changes reverted.");
  }
}

// Global inline-handler bindings
window.openCreatePlaylistModal = openCreatePlaylistModal;
window.closeCreatePlaylistModal = closeCreatePlaylistModal;
window.handleCreatePlaylistSubmit = handleCreatePlaylistSubmit;
window.promptNewPlaylistFromSheet = promptNewPlaylistFromSheet;
window.openPlaylistActionMenu = openPlaylistActionMenu;
window.closePlaylistActionMenu = closePlaylistActionMenu;
window.triggerEditPlaylistFromMenu = triggerEditPlaylistFromMenu;
window.triggerClearPlaylistFromMenu = triggerClearPlaylistFromMenu;
window.triggerDeletePlaylistFromMenu = triggerDeletePlaylistFromMenu;
window.openEditPlaylistModal = openEditPlaylistModal;
window.closeEditPlaylistModal = closeEditPlaylistModal;
window.handleEditPlaylistSubmit = handleEditPlaylistSubmit;
window.openDeletePlaylistModal = openDeletePlaylistModal;
window.closeDeletePlaylistModal = closeDeletePlaylistModal;
window.triggerUndoPlaylistDelete = triggerUndoPlaylistDelete;
window.confirmDeletePlaylist = confirmDeletePlaylist;
window.triggerUndoPlaylistRemove = triggerUndoPlaylistRemove;
window.executeSwipeRemove = executeSwipeRemove;
window.toggleStarSet = toggleStarSet;
window.moveSetToToday = moveSetToToday;
window.openPlaylistBottomSheet = openPlaylistBottomSheet;
window.closePlaylistBottomSheet = closePlaylistBottomSheet;
window.togglePlaylistMembership = togglePlaylistMembership;
