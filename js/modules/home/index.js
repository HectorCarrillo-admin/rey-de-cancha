// Módulo: portada y explorador público de torneos.

import { html, mount, $, safeColor } from '../../core/dom.js';
import { crest } from '../../components/media.js';
import { listPublicTournaments, listPublicLeagues, listLiveMatches, watchAllMatches } from '../../data/repo.js';
import { listSports, getSport } from '../../sports/index.js';
import { liveClockTag } from '../../components/live-clock.js';
import { safeRender } from '../../core/router.js';
import { tournamentCard } from '../../components/views.js';
import { getSession } from '../../core/session.js';
import { can } from '../../core/permissions.js';

function filterBar() {
  return html`
    <div class="row" style="margin-bottom:1rem">
      <input type="search" data-q placeholder="Buscar por nombre o sede…" style="flex:1 1 220px;min-width:0" aria-label="Buscar torneo">
      <select data-sport aria-label="Filtrar por deporte" style="width:auto">
        <option value="">Todos los deportes</option>
        ${listSports().map((s) => html`<option value="${s.id}">${s.icon} ${s.name}</option>`)}
      </select>
      <select data-status aria-label="Filtrar por estado" style="width:auto">
        <option value="">Cualquier estado</option><option value="active">En curso</option>
        <option value="draft">Borrador</option><option value="finished">Finalizado</option>
      </select>
    </div>`;
}

/** Partidos en vivo de todos los torneos públicos, como en un buscador. */
function liveTiles({ matches, teams, tournaments }) {
  if (!matches.length) return '';
  const T = new Map(teams.map((t) => [t.id, t]));
  const TT = new Map(tournaments.map((t) => [t.id, t]));
  const row = (team, score) => html`<div class="lt-row"><span><span class="dot" style="background:${safeColor(team?.color)}"></span>${team?.name || '?'}</span><b>${score ?? 0}</b></div>`;
  return html`<section style="margin-bottom:2rem">
    <div class="page-head"><h2><span class="live-badge">En vivo</span> ahora</h2></div>
    <div class="live-tiles">${matches.map((m) => {
      const tour = TT.get(m.tournament_id);
      const sport = getSport(tour?.sport);
      return html`<a class="live-tile" href="#/partido/${m.id}">
        <div class="row between small muted"><span>${sport.icon} ${tour?.name || ''}</span>${liveClockTag(m, sport, 'strong')}</div>
        ${row(T.get(m.home_team_id), m.home_score)}${row(T.get(m.away_team_id), m.away_score)}
      </a>`;
    })}</div></section>`;
}

/** Pinta la sección en vivo y la mantiene al día en tiempo real. */
async function mountLive(box, ctx) {
  const paint = () => safeRender(box, async (b) => mount(b, liveTiles(await listLiveMatches())), 'En vivo');
  await paint();
  let timer = null;
  const stop = watchAllMatches(() => { clearTimeout(timer); timer = setTimeout(paint, 500); });
  ctx.onCleanup(() => { stop(); clearTimeout(timer); });
}

function leagueCards(leagues) {
  if (!leagues.length) return '';
  return html`<h2>Ligas</h2><div class="grid" style="margin-bottom:2rem">${leagues.map((l) => html`<a class="card" href="#/l/${l.slug}">
    <div class="row" style="flex-wrap:nowrap">${crest(l)}<div style="min-width:0"><h3 style="margin:0">${l.name}</h3>
      <div class="muted small">${getSport(l.sport).icon} ${getSport(l.sport).name}${l.location ? ` · ${l.location}` : ''}</div></div></div></a>`)}</div>`;
}

function bindFilters(el, all) {
  const grid = $('[data-grid]', el);
  const apply = () => {
    const q = $('[data-q]', el).value.trim().toLowerCase();
    const sport = $('[data-sport]', el).value;
    const status = $('[data-status]', el).value;
    const list = all.filter((t) => (!sport || t.sport === sport) && (!status || t.status === status)
      && (!q || `${t.name} ${t.location}`.toLowerCase().includes(q)));
    mount(grid, list.length ? html`${list.map((t) => tournamentCard(t))}` : html`<div class="empty" style="grid-column:1/-1">No hay torneos con esos filtros.</div>`);
  };
  el.querySelectorAll('[data-q],[data-sport],[data-status]').forEach((i) => i.addEventListener('input', apply));
  apply();
}

async function homeView(el, ctx) {
  const all = await listPublicTournaments();
  const { profile } = getSession();
  const cta = profile
    ? (can(profile, 'tournament.create') ? html`<a class="btn accent" href="#/panel/nuevo">Crear torneo</a>` : html`<a class="btn accent" href="#/panel">Ir a mi panel</a>`)
    : html`<a class="btn accent" href="#/registro">Crear cuenta gratis</a>`;

  mount(el, html`
    <section class="hero">
      <h1>Organiza tu torneo <span>sin hojas de cálculo</span></h1>
      <p>Fixture automático, resultados, tablas de posiciones, goleadores y tarjetas para fútbol, futsal, baloncesto y voleibol. Comparte el enlace público con jugadores y aficionados.</p>
      <div class="row">${cta}<a class="btn" href="#/explorar">Ver torneos</a></div>
    </section>
    <section class="stats" style="margin-bottom:2rem">
      <div class="stat"><b>${all.length}</b><span>Torneos públicos</span></div>
      <div class="stat"><b>${all.filter((t) => t.status === 'active').length}</b><span>En curso ahora</span></div>
      <div class="stat"><b>${new Set(all.map((t) => t.sport)).size}</b><span>Deportes con torneos</span></div>
      <div class="stat"><b>∞</b><span>Fases: liga, grupos y llaves, en el orden que quieras</span></div>
    </section>
    <div data-live></div>
    <div class="page-head"><h2>Torneos recientes</h2><a href="#/explorar">Ver todos →</a></div>
    <div class="grid">${all.slice(0, 6).map((t) => tournamentCard(t))}</div>
    ${all.length ? '' : html`<div class="empty">Aún no hay torneos públicos. ¡Crea el primero!</div>`}`);
  await mountLive($('[data-live]', el), ctx);
}

async function exploreView(el, ctx) {
  const [all, leagues] = await Promise.all([listPublicTournaments(), listPublicLeagues()]);
  mount(el, html`
    <div class="page-head"><div><h1>Explorar torneos</h1><p class="muted" style="margin:0">Todos los torneos públicos. No necesitas cuenta para verlos.</p></div></div>
    <div data-live></div>
    ${leagueCards(leagues)}
    <h2>Torneos</h2>
    ${filterBar()}
    <div class="grid" data-grid></div>`);
  bindFilters(el, all);
  await mountLive($('[data-live]', el), ctx);
}

export default {
  id: 'home',
  nav: [{ label: 'Explorar', path: '/explorar', order: 10 }],
  routes: [
    { path: '/', view: homeView },
    { path: '/explorar', view: exploreView, title: 'Explorar torneos' },
  ],
};
