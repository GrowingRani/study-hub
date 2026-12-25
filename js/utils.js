export function isOptionMatching(optId, answerKey) {
  if (optId === null || optId === undefined || answerKey === null || answerKey === undefined) return false;
  const o = String(optId).trim().toUpperCase();
  const a = String(answerKey).trim().toUpperCase();
  if (o === a) return true;

  const toOptionIndex = (val) => {
    if (/^[A-Z]$/.test(val)) return val.charCodeAt(0) - 64;
    if (/^\d+$/.test(val)) return Number(val);
    return null;
  };

  const idxO = toOptionIndex(o);
  const idxA = toOptionIndex(a);
  return idxO !== null && idxA !== null && idxO === idxA;
}

export function getNormalizedCorrectAnswerId(rawAnswer, optionsArray) {
  if (!optionsArray || !Array.isArray(optionsArray)) return String(rawAnswer || "");
  let ca = "";
  if (typeof rawAnswer === "object" && rawAnswer !== null) {
    ca = String(rawAnswer.en || rawAnswer.text || rawAnswer.id || "").trim();
  } else {
    ca = String(rawAnswer || "").trim();
    if (ca.startsWith("{") && ca.endsWith("}")) {
      try {
        const p = JSON.parse(ca);
        ca = String(p.en || p.text || p.id || "").trim();
      } catch (e) {
        ca = ca.trim();
      }
    }
  }
  const matched = optionsArray.find((o) => {
    const oid = String(o.id || "").trim();
    const ot = String(o.en || o.text || "").trim();
    return (
      isOptionMatching(oid, ca) ||
      (ot !== "" && ot.toUpperCase() === ca.toUpperCase()) ||
      o.isCorrect === true ||
      o.is_correct === true
    );
  });
  return matched ? String(matched.id) : (ca || String(rawAnswer));
}

export function parseQuestionOptions(optionsRaw) {
  if (Array.isArray(optionsRaw)) return optionsRaw;
  if (!optionsRaw) return [];
  try {
    return typeof optionsRaw === "string" ? JSON.parse(optionsRaw) : optionsRaw;
  } catch (e) {
    return [];
  }
}

export function getLocalDateString(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split("T")[0];
}

const _attemptDateCache = new Map();
export function getAttemptLocalDate(dateVal) {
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

export function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isSunday() {
  return new Date().getDay() === 0;
}

export function escapeHtmlText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function resolveBilingualField(raw) {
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

export function flipReorderElements(container, items, sortedItems, insertBeforeEl = null) {
  if (!container || !items.length) return;
  const firstRects = new Map();
  items.forEach((el) => firstRects.set(el, el.getBoundingClientRect()));

  sortedItems.forEach((el) => container.insertBefore(el, insertBeforeEl));

  const moved = [];
  sortedItems.forEach((el) => {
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
        moved.forEach((el) => {
          el.style.transition = "transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)";
          el.style.transform = "";
        });
      });
    });
    setTimeout(() => {
      moved.forEach((el) => { el.style.transition = ""; });
    }, 300);
  }
}
