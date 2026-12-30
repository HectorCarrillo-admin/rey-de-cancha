// Componentes de presentación compartidos (funciones puras que devuelven html).
// Los usan la vista pública y el panel de gestión. No hacen llamadas a datos.

import { html, raw, fmtDate, safeColor } from '../core/dom.js';
import { getSport } from '../sports/index.js';
import { knockoutWinner } from '../lib/fixture.js';
import { matchStage, matchOrder } from '../lib/phases.js';
import { safeImageUrl } from '../core/image.js';
import { liveClockTag } from './live-clock.js';

export const FORMAT_LABELS = { league: 'Liga (todos contra todos)', knockout: 'Eliminación directa', groups: 'Grupos + eliminatoria', custom: 'Fases a medida' };
export const STATUS_LABELS = { draft: 'Borrador', active: 'En curso', finished: 'Finalizado' };

export function statusTag(t) {
  const cls = { draft: 'warn', active: 'ok', finished: '' }[t.status] || '';
  return html`<span class="tag ${cls}">${STATUS_LABELS[t.status] || t.status}</span>`;
}

export function tournamentCard(t, href = `#/t/${t.id}`) {
  const sport = getSport(t.sport);
  return html`
    <a class="card" href="${href}">
      <div class="row between"><span class="muted small">${sport.icon} ${sport.name}${t.modality ? ` · ${t.modality}` : ''}</span>${statusTag(t)}</div>
      <h3 style="margin-top:.4rem">${t.name}</h3>
      <div class="muted small">${t.location || 'Sin sede definida'}</div>
      <div class="card-meta">
        <span class="tag">${FORMAT_LABELS[t.format] || t.format}</span>
        ${t.season ? html`<span class="tag">${t.season}</span>` : ''}
        ${t.is_public ? '' : html`<span class="tag danger">Privado</span>`}
      </div>
    </a>`;
}

export const teamMap = (teams) => new Map(teams.map((t) => [t.id, t]));

/** Escudo pequeño o punto de color. */
export function teamMark(t) {
  const logo = safeImageUrl(t?.logo);
  return logo ? html`<img class="mini-crest" src="${logo}" alt="" loading="lazy">`
    : html`<span class="dot" style="background:${safeColor(t?.color)};margin:0"></span>`;
}

export function teamLabel(teamsById, id) {
  if (!id) return html`<span class="muted">Por definir</span>`;
  const t = teamsById.get(id);
  if (!t) return html`<span class="muted">Equipo eliminado</span>`;
  return html`<span style="display:inline-flex;align-items:center;gap:.35rem">
    ${teamMark(t)}${t.name}</span>`;
}

const FORM_CLS = { G: 'ok', E: '', P: 'danger' };

export function standingsTable(rows, sport, { qualify = 0 } = {}) {
  if (!rows.length) return html`<div class="empty">Aún no hay equipos.</div>`;
  const [f, c] = sport.scoreShort;
  const showDraw = sport.allowDraw;
  return html`
    <div class="table-wrap"><table>
      <thead><tr>
        <th class="num">#</th><th>Equipo</th><th class="num">PJ</th><th class="num">G</th>
        ${showDraw ? html`<th class="num">E</th>` : ''}<th class="num">P</th>
        <th class="num">${f}</th><th class="num">${c}</th><th class="num">DIF</th><th class="num">PTS</th><th>Racha</th>
      </tr></thead>
      <tbody>${rows.map((r, i) => html`
        <tr class="${i < qualify ? 'qualify' : ''}">
          <td class="num">${i + 1}</td>
          <td>${teamLabel(new Map([[r.team.id, r.team]]), r.team.id)}</td>
          <td class="num">${r.pj}</td><td class="num">${r.pg}</td>
          ${showDraw ? html`<td class="num">${r.pe}</td>` : ''}<td class="num">${r.pp}</td>
          <td class="num">${r.gf}</td><td class="num">${r.gc}</td>
          <td class="num">${r.dif > 0 ? `+${r.dif}` : r.dif}</td>
          <td class="num strong" title="${r.adj ? `Incluye ajuste de ${r.adj > 0 ? '+' : ''}${r.adj}` : ''}">${r.pts}${r.adj ? '*' : ''}</td>
          <td>${r.form.map((x) => html`<span class="tag ${FORM_CLS[x]}" style="padding:0 .35rem">${x}</span> `)}</td>
        </tr>`)}
      </tbody></table></div>`;
}

export function scoreBox(m, sport) {
  if (m.status === 'live') {
    return html`<div class="score live"><span class="live-badge">En vivo</span>
      <span class="live-score">${m.home_score ?? 0} - ${m.away_score ?? 0}</span>${liveClockTag(m, sport || getSport(), 'small')}</div>`;
  }
  if (m.status === 'played') {
    const pen = m.extra?.pen_home != null && m.extra?.pen_away != null ? html`<div class="small" style="font-size:.7rem;opacity:.85">pen. ${m.extra.pen_home}-${m.extra.pen_away}</div>` : '';
    return html`<div class="score">${m.home_score} - ${m.away_score}${pen}</div>`;
  }
  if (m.status === 'cancelled') return html`<div class="score pending">Suspendido</div>`;
  if (m.status === 'bye') return html`<div class="score pending">Pasa directo</div>`;
  return html`<div class="score pending">${m.scheduled_at ? fmtDate(m.scheduled_at, true) : 'vs'}</div>`;
}

/**
 * Lista de partidos agrupada por fecha/ronda.
 * `actions(match)` opcional devuelve html con botones (solo en el panel).
 * `link: true` convierte cada partido en enlace a su página en vivo / detalle.
 * `phases`: fases del torneo, para ordenar y titular los partidos.
 * `sport` (definición) se usa para el reloj de los partidos en vivo.
 */
export function matchList(matches, teamsById, { actions, phases = [], link = false, sport } = {}) {
  if (!matches.length) return html`<div class="empty">Todavía no hay partidos programados.</div>`;
  const groups = new Map();
  for (const m of [...matches].sort(matchOrder(phases))) {
    const key = matchStage(m, phases);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  return html`${[...groups.entries()].map(([title, list]) => html`
    <div class="round-title">${title}</div>
    ${list.map((m) => {
      const linked = link && m.status !== 'bye' && m.home_team_id && m.away_team_id;
      const tag = linked ? 'a' : 'div';
      return html`
      <${raw(tag)} class="match ${m.status === 'live' ? 'is-live' : ''}" ${linked ? html`href="#/partido/${m.id}"` : ''}>
        <div class="home">${teamLabel(teamsById, m.home_team_id)}</div>
        ${scoreBox(m, sport)}
        <div class="away">${m.status === 'bye' ? html`<span class="muted">—</span>` : teamLabel(teamsById, m.away_team_id)}</div>
        ${m.venue || m.referee || (m.status === 'played' && m.scheduled_at) ? html`
          <div class="match-meta">
            ${m.status === 'played' && m.scheduled_at ? html`<span>${fmtDate(m.scheduled_at, true)}</span>` : ''}
            ${m.venue ? html`<span>📍 ${m.venue}</span>` : ''}
            ${m.referee ? html`<span>Árbitro: ${m.referee}</span>` : ''}
          </div>` : ''}
        ${actions ? html`<div class="match-actions">${actions(m)}</div>` : ''}
      </${raw(tag)}>`;
    })}`)}`;
}

/** Llave de eliminación por rondas. */
export function bracketView(matches, teamsById) {
  const ko = matches.filter((m) => m.phase === 'knockout');
  if (!ko.length) return html`<div class="empty">La llave aún no se ha generado.</div>`;
  const rounds = [...new Set(ko.map((m) => m.round))].sort((a, b) => a - b);
  const last = ko.filter((m) => m.round === rounds.at(-1));
  const champion = last.length === 1 ? knockoutWinner(last[0]) : null;
  return html`
    ${champion ? html`<div class="card" style="margin-bottom:1rem;border-color:var(--c-accent)">🏆 <strong>Campeón:</strong> ${teamLabel(teamsById, champion)}</div>` : ''}
    <div class="bracket">${rounds.map((r) => {
      const list = ko.filter((m) => m.round === r).sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0));
      return html`<div class="bracket-round">
        <h4>${list[0]?.stage_label || `Ronda ${r}`}</h4>
        ${list.map((m) => {
          const w = knockoutWinner(m);
          const side = (id, score, pen) => html`<div class="${w && w === id ? 'winner' : ''}">
            <span>${teamLabel(teamsById, id)}</span>
            <span>${m.status === 'played' ? score : ''}${pen != null && m.status === 'played' && m.home_score === m.away_score ? ` (${pen})` : ''}</span></div>`;
          return html`<div class="bracket-match">
            ${side(m.home_team_id, m.home_score, m.extra?.pen_home)}
            ${m.status === 'bye' ? html`<div class="muted"><span>Pasa directo</span></div>` : side(m.away_team_id, m.away_score, m.extra?.pen_away)}
          </div>`;
        })}
      </div>`;
    })}</div>`;
}

export function scorersTable(rows, sport, limit = 50) {
  if (!rows.length) return html`<div class="empty">Aún no hay ${sport.statUnit.toLowerCase()} registrados con jugador.</div>`;
  return html`<div class="table-wrap"><table>
    <thead><tr><th class="num">#</th><th>Jugador</th><th>Equipo</th><th class="num">PJ con anotación</th><th class="num">${sport.statUnit}</th></tr></thead>
    <tbody>${rows.slice(0, limit).map((r, i) => html`<tr>
      <td class="num">${i + 1}</td><td>${r.player.full_name}${r.player.number != null ? html` <span class="muted">#${r.player.number}</span>` : ''}</td>
      <td>${r.team?.name || ''}</td><td class="num">${r.matches}</td><td class="num strong">${r.total}</td></tr>`)}
    </tbody></table></div>`;
}

export function disciplineTable(rows, sport) {
  if (!rows.length) return html`<div class="empty">Sin sanciones registradas.</div>`;
  const y = sport.events.find((e) => e.discipline === 'yellow')?.label || 'Amarillas';
  const r = sport.events.find((e) => e.discipline === 'red')?.label || 'Rojas';
  return html`<div class="table-wrap"><table>
    <thead><tr><th>Jugador</th><th>Equipo</th><th class="num"><span class="card-icon yellow"></span> ${y}</th><th class="num"><span class="card-icon red"></span> ${r}</th><th>Próxima fecha</th></tr></thead>
    <tbody>${rows.map((x) => html`<tr>
      <td>${x.player.full_name}</td><td>${x.team?.name || ''}</td>
      <td class="num">${x.yellow}</td><td class="num">${x.red}</td>
      <td>${x.suspended ? html`<span class="tag danger">Suspendido · ${x.reason}</span>` : html`<span class="tag ok">Habilitado</span>`}</td></tr>`)}
    </tbody></table></div>`;
}

/** Pestañas accesibles. `tabs` = [{ id, label }]. Llama onSelect(id) al cambiar. */
export function tabsBar(tabs, activeId) {
  return html`<div class="tabs" role="tablist">${tabs.map((t) => html`
    <button role="tab" data-tab="${t.id}" aria-selected="${t.id === activeId}">${t.label}</button>`)}</div>`;
}
