// Funciones compartidas por las definiciones de deporte.

/** Puntos estándar: victoria / empate / derrota según settings.points. */
export function standardPoints(hs, as, settings) {
  const { win, draw, loss } = settings.points;
  if (hs > as) return [win, loss];
  if (hs < as) return [loss, win];
  return [draw, draw];
}
