// Piezas visuales de los partidos en vivo, compartidas por la mesa de control
// y la página pública del partido. Funciones puras que devuelven html.

import { html } from '../core/dom.js';
import { liveClockTag } from './live-clock.js';
import { periodName, fmtEventMinute, announcedAdded, shootoutScore } from '../lib/clock.js';

/** Aporte de un evento al marcador: [local, visitante]. */
export function scoreDelta(ev, def, match) {
  const v = Number(ev.value) || 1;
  const isHome = ev.team_id === match.home_team_id;
  if (def?.stat) return isHome ? [def.stat * v, 0] : [0, def.stat * v];
  if (def?.forOpponent) return isHome ? [0, v] : [v, 0];
  return [0, 0];
}

function eventIcon(def, sport) {
  if (def?.discipline === 'yellow') return html`<span class="card-icon yellow" aria-hidden="true"></span>`;
  if (def?.discipline === 'red') return html`<span class="card-icon red" aria-hidden="true"></span>`;
  if (def?.forOpponent) return html`<span class="ev-ico" aria-hidden="true">${sport.icon}</span><span class="tag danger" style="padding:0 .3rem">AG</span>`;
  if (def?.stat) return html`<span class="ev-ico" aria-hidden="true">${sport.icon}</span>`;
  if (def?.timeout) return html`<span class="ev-ico" aria-hidden="true">⏱</span>`;
  return html`<span class="ev-ico" aria-hidden="true">•</span>`;
}

/**
 * Cronología del partido: los eventos del local a la izquierda y los del visitante a la derecha.
 * `undo: true` añade el botón para quitar cada evento (solo en la mesa).
 */
export function timelineList(events, { sport, match, playersById, undo = false }) {
  if (!events.length) return html`<div class="empty small">Aún no hay eventos.</div>`;
  const defs = new Map(sport.events.map((e) => [e.type, e]));
  const sorted = [...events].sort((a, b) => (b.minute ?? 0) - (a.minute ?? 0)
    || (b.added_minute ?? 0) - (a.added_minute ?? 0) || String(b.created_at).localeCompare(String(a.created_at)));
  return html`<ol class="timeline">${sorted.map((e) => {
    const def = defs.get(e.type);
    const side = e.team_id === match.home_team_id ? 'home' : 'away';
    const p = playersById.get(e.player_id);
    const v = Number(e.value) || 1;
    return html`<li class="tl-item ${side}">
      <span class="tl-min">${fmtEventMinute(e)}</span>
      <span class="tl-body">${eventIcon(def, sport)}
        <span><strong>${p ? p.full_name : (def?.label || e.type)}</strong>${p ? html` <span class="muted small">${def?.label || e.type}${v > 1 ? ` ×${v}` : ''}</span>` : (v > 1 ? ` ×${v}` : '')}</span>
      </span>
      ${undo ? html`<button type="button" class="btn ghost sm" data-undo="${e.id}" aria-label="Quitar evento">✕</button>` : ''}
    </li>`;
  })}</ol>`;
}

/** Estado corto del partido debajo del marcador. */
export function matchStatusLine(match, sport) {
  if (match.status === 'live') {
    const c = match.clock || {};
    const added = announcedAdded(c);
    return html`<span class="live-badge">En vivo</span> ${liveClockTag(match, sport)}
      ${added && !c.break && !c.shootout ? html`<span class="added-tag" title="Tiempo añadido anunciado">+${added}</span>` : ''}
      ${sport.clock && !c.break && !c.shootout ? html`<span class="muted small">· ${periodName(sport, c)}${c.running ? '' : ' (pausa)'}</span>` : ''}`;
  }
  if (match.status === 'played') return html`<span class="tag">Finalizado</span>`;
  if (match.status === 'cancelled') return html`<span class="tag danger">Suspendido</span>`;
  return html`<span class="tag warn">Por jugar</span>`;
}

/** Sets cerrados del voleibol: "25-20 · 23-25 · …". */
export function setsLine(match) {
  const sets = match.clock?.sets || [];
  if (!sets.length) return '';
  return html`<div class="sets-line">${sets.map(([h, a], i) => html`<span class="tag" title="Set ${i + 1}">${h}-${a}</span>`)}</div>`;
}

/** Tanda de penales: ●●○ por equipo y marcador. */
export function shootoutView(clock, home, away) {
  const so = clock?.shootout;
  if (!so) return '';
  const sc = shootoutScore(clock);
  const dots = (arr) => html`${arr.map((g) => html`<span class="so-dot ${g ? 'in' : 'out'}" title="${g ? 'Gol' : 'Falla'}"></span>`)}`;
  return html`<div class="shootout">
    <div class="so-row"><span class="so-name">${home?.short_name || home?.name}</span><span class="so-dots">${dots(so.home)}</span><b>${sc.home}</b></div>
    <div class="so-row"><span class="so-name">${away?.short_name || away?.name}</span><span class="so-dots">${dots(so.away)}</span><b>${sc.away}</b></div>
  </div>`;
}
