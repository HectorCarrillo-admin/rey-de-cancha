// Cronómetro en vivo para cualquier vista.
// liveClockTag() pinta un <span> con el estado del reloj; un único temporizador
// global actualiza cada segundo todos los que haya en pantalla. Si no hay ninguno,
// el temporizador no hace nada.

import { html } from '../core/dom.js';
import { serverNow } from '../core/time.js';
import { getSport } from '../sports/index.js';
import { liveLabel } from '../lib/clock.js';

let timer = null;

function tick() {
  const els = document.querySelectorAll('[data-live-clock]');
  if (!els.length) return;
  const now = serverNow();
  for (const el of els) {
    try {
      const clock = JSON.parse(el.dataset.clock || '{}');
      const text = liveLabel({ clock }, getSport(el.dataset.sport), now);
      if (el.textContent !== text) el.textContent = text;
    } catch { /* un reloj mal formado no detiene a los demás */ }
  }
}

// Cada 200 ms: el cambio de minuto/segundo depende del instante en que arrancó el
// reloj (no del segundo del sistema), así que se revisa a menudo para que el
// público vea el cambio con menos de 0,2 s de retraso. Es solo texto: no consume.
export function startLiveTicker() {
  if (timer) return;
  timer = setInterval(tick, 200);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
}

/** <span> que muestra el minuto / tiempo del partido y se actualiza solo. */
export function liveClockTag(match, sport, cls = '') {
  startLiveTicker();
  const s = typeof sport === 'string' ? getSport(sport) : sport;
  return html`<span class="live-clock ${cls}" data-live-clock data-sport="${s.id}" data-clock="${JSON.stringify(match.clock || {})}">${liveLabel(match, s, serverNow())}</span>`;
}
