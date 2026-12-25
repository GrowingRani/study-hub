// Crash-proof centralized storage engine (with in-memory fallback)
export const appStorage = {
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
