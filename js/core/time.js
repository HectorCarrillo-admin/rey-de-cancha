// Hora del servidor. Los relojes de los partidos se calculan con esta hora y no
// con la del dispositivo, para que el árbitro y los visitantes vean el mismo minuto
// aunque sus teléfonos tengan la hora un poco desajustada.

let offsetMs = 0;
let quality = { rtt: null, at: null }; // precisión de la última sincronización

/** Guarda la diferencia entre la hora del servidor y la del dispositivo. */
export function setServerOffset(ms, rtt = null) {
  if (!Number.isFinite(ms)) return;
  offsetMs = ms;
  quality = { rtt, at: Date.now() };
}

/** { offset, rtt, at }: el error máximo posible es rtt / 2. */
export function timeSyncInfo() { return { offset: offsetMs, ...quality }; }

/** Milisegundos actuales según el servidor. */
export function serverNow() { return Date.now() + offsetMs; }

export function serverNowIso() { return new Date(serverNow()).toISOString(); }
