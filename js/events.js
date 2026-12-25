const _listeners = new Map();

export function on(eventName, handler) {
  if (!_listeners.has(eventName)) _listeners.set(eventName, new Set());
  _listeners.get(eventName).add(handler);
  return () => off(eventName, handler);
}

export function off(eventName, handler) {
  _listeners.get(eventName)?.delete(handler);
}

export function emit(eventName, payload) {
  const handlers = _listeners.get(eventName);
  if (!handlers) return;
  handlers.forEach((fn) => {
    try {
      fn(payload);
    } catch (err) {
      console.error(`Event listener error [${eventName}]:`, err);
    }
  });
}
