// Bus de eventos global. Es la única vía de comunicación entre módulos:
// un módulo emite ("tournament:updated") y otros escuchan, sin importarse entre sí.
// Cada oyente corre aislado: si uno falla, los demás siguen recibiendo el evento.

const listeners = new Map();

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => off(event, fn);
}

export function off(event, fn) {
  listeners.get(event)?.delete(fn);
}

export function emit(event, payload) {
  for (const fn of listeners.get(event) ?? []) {
    try {
      fn(payload);
    } catch (err) {
      console.error(`[events] Oyente de "${event}" falló:`, err);
    }
  }
}
