// Módulo: página pública de un partido (en vivo o terminado). No requiere cuenta.
// Se actualiza sola en tiempo real cuando la mesa de control registra algo.

import { html, mount, on, fmtDate, safeColor } from '../../core/dom.js';
import { getMatch, getTournamentBundle, listMatchEvents, watchMatch } from '../../data/repo.js';
import { matchStage } from '../../lib/phases.js';
import { crest } from '../../components/media.js';
import { getSession } from '../../core/session.js';
import { canScore } from '../../core/permissions.js';
import { getSport } from '../../sports/index.js';
import { toast } from '../../core/ui.js';
import { timelineList, matchStatusLine, setsLine, shootoutView } from '../../components/live-views.js';
import { periodSummary, fmtMMSS } from '../../lib/clock.js';

function statsTable(events, sport, match, home, away) {
  const rows = sport.events.map((def) => {
    const count = (teamId) => events.filter((e) => e.type === def.type && e.team_id === teamId)
      .reduce((n, e) => n + (Number(e.value) || 1), 0);
    return { def, h: count(match.home_team_id), a: count(match.away_team_id) };
  }).filter((r) => r.h || r.a);
  if (!rows.length) return '';
  return html`<section class="card">
    <h3>Estadísticas del partido</h3>
    <div class="table-wrap"><table>
      <thead><tr><th class="num">${home?.short_name || home?.name}</th><th style="text-align:center">Evento</th><th class="num">${away?.short_name || away?.name}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td class="num strong">${r.h}</td><td style="text-align:center">${r.def.label}</td><td class="num strong">${r.a}</td></tr>`)}</tbody>
    </table></div></section>`;
}

function timesCard(match, sport) {
  const rows = periodSummary(sport, match.clock || {}).filter((r) => r.played_ms != null);
  if (!rows.length) return '';
  return html`<section class="card"><h3>Tiempo jugado</h3>
    <ul class="plain-list">${rows.map((r) => {
      const extra = r.played_ms - r.regular_ms;
      return html`<li class="row between"><span>${r.name}</span><span><strong>${fmtMMSS(r.played_ms)}</strong>${extra > 0 ? html` <span class="muted small">(+${fmtMMSS(extra)} añadido)</span>` : ''}</span></li>`;
    })}</ul></section>`;
}

function lineups(bundle, home, away) {
  const list = (team) => bundle.players.filter((p) => p.team_id === team?.id && p.active);
  const col = (team) => html`<div><h4 style="margin:.2rem 0 .4rem"><span class="dot" style="background:${safeColor(team?.color)}"></span> ${team?.name}</h4>
    <ul class="plain-list">${list(team).map((p) => html`<li><span class="muted">${p.number ?? ''}</span> ${p.full_name}</li>`)}</ul></div>`;
  return html`<details class="card"><summary><strong>Plantillas</strong></summary>
    <div class="two-cols" style="margin-top:.6rem">${col(home)}${col(away)}</div></details>`;
}

async function view(el, ctx) {
  let match = await getMatch(ctx.params.id);
  if (ctx.stale) return;
  const bundle = match ? await getTournamentBundle(match.tournament_id) : null;
  if (ctx.stale) return;
  if (!match || !bundle) {
    mount(el, html`<div class="empty"><h2>Partido no disponible</h2><p>No existe o pertenece a un torneo privado.</p><a class="btn" href="#/explorar">Explorar torneos</a></div>`);
    return;
  }
  const t = bundle.tournament;
  const sport = getSport(t.sport);
  const teams = new Map(bundle.teams.map((x) => [x.id, x]));
  const playersById = new Map(bundle.players.map((p) => [p.id, p]));
  const home = teams.get(match.home_team_id);
  const away = teams.get(match.away_team_id);
  let events = bundle.events.filter((e) => e.match_id === match.id);
  const { profile } = getSession();
  const staff = canScore(profile, t, bundle.staff);
  document.title = `${home?.name || '?'} vs ${away?.name || '?'} · ${t.name}`;

  function paint(flash = false) {
    const stage = matchStage(match, bundle.phases);
    const showScore = ['live', 'played'].includes(match.status);
    const pens = match.extra?.pen_home != null && match.extra?.pen_away != null;
    const c = match.clock || {};
    mount(el, html`
      <div class="crumbs"><a href="#/t/${t.id}">${t.name}</a> / ${stage}</div>
      <section class="live-card ${match.status === 'live' ? 'is-live' : ''}">
        <div class="lc-teams">
          <div class="lc-team">${crest(home)}<span>${home?.name || 'Por definir'}</span></div>
          <div class="lc-center">
            ${showScore
              ? html`<div class="lc-score ${flash ? 'flash' : ''}">${match.home_score ?? 0}<span>-</span>${match.away_score ?? 0}</div>`
              : html`<div class="lc-date">${match.scheduled_at ? fmtDate(match.scheduled_at, true) : 'Fecha por definir'}</div>`}
            ${pens ? html`<div class="small">Penales ${match.extra.pen_home}-${match.extra.pen_away}</div>` : ''}
            <div class="lc-status">${matchStatusLine(match, sport)}</div>
            ${match.status === 'live' && !sport.clock ? html`<div class="small">Set ${c.period || 1}: <strong>${c.set_home || 0}-${c.set_away || 0}</strong></div>` : ''}
            ${setsLine(match)}
          </div>
          <div class="lc-team">${crest(away)}<span>${away?.name || 'Por definir'}</span></div>
        </div>
        ${c.shootout ? html`<div class="lc-shootout"><div class="small muted center">Tanda de penales</div>${shootoutView(c, home, away)}</div>` : ''}
        <div class="lc-meta small">
          ${match.venue ? html`<span>📍 ${match.venue}</span>` : ''}
          ${match.referee ? html`<span>Árbitro: ${match.referee}</span>` : ''}
          <span>${sport.icon} ${sport.name}</span>
        </div>
      </section>
      <div class="row" style="margin:1rem 0">
        <a class="btn" href="#/t/${t.id}?tab=partidos">← Ver torneo</a>
        <button class="btn" data-share>Copiar enlace</button>
        ${staff ? html`<a class="btn primary" href="#/panel/partido/${match.id}">Mesa de control</a>` : ''}
      </div>
      ${match.status === 'live' ? html`<p class="small muted live-note">● Se actualiza solo, no hace falta recargar.</p>` : ''}
      <div class="live-grid">
        <section class="card"><h3>Cronología</h3>${timelineList(events, { sport, match, playersById })}</section>
        <div class="stack">${statsTable(events, sport, match, home, away)}${timesCard(match, sport)}${lineups(bundle, home, away)}</div>
      </div>`);
  }

  on(el, 'click', '[data-share]', async () => {
    const url = `${location.origin}${location.pathname}#/partido/${match.id}`;
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado', 'ok'); } catch { toast(url); }
  });

  async function refresh() {
    try {
      const [m, evs] = await Promise.all([getMatch(match.id), listMatchEvents(match.id)]);
      if (!m) return;
      const scored = (m.home_score ?? 0) + (m.away_score ?? 0) > (match.home_score ?? 0) + (match.away_score ?? 0);
      match = m;
      events = evs;
      paint(scored);
    } catch (e) { console.warn('No se pudo actualizar el partido', e); }
  }
  const stop = watchMatch(match.id, refresh);
  // Respaldo: si la conexión en tiempo real se corta, se revisa cada 20 s y al volver a la pestaña.
  const poll = setInterval(() => { if (match.status === 'live') refresh(); }, 20000);
  const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
  document.addEventListener('visibilitychange', onVisible);
  ctx.onCleanup(() => { stop(); clearInterval(poll); document.removeEventListener('visibilitychange', onVisible); });

  paint();
}

export default {
  id: 'live-match',
  routes: [{ path: '/partido/:id', view, title: 'Partido' }],
};
