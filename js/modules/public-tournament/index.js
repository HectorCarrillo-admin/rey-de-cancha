// Módulo: página pública de un torneo. No requiere cuenta.
// Cada pestaña se pinta con su propio límite de error.

import { html, mount, on, fmtDate } from '../../core/dom.js';
import { safeRender, navigate } from '../../core/router.js';
import { getTournamentBundle, watchTournamentMatches } from '../../data/repo.js';
import { getSport, effectiveSettings } from '../../sports/index.js';
import { PHASE_KINDS, phaseTables, phaseMatches, phaseGroups } from '../../lib/phases.js';
import { coverImage } from '../../components/media.js';
import { computePlayerStats, computeDiscipline } from '../../lib/stats.js';
import { getSession } from '../../core/session.js';
import { canOpenAdmin } from '../../core/permissions.js';
import { toast } from '../../core/ui.js';
import {
  statusTag, teamMark, teamMap, standingsTable, matchList, bracketView,
  scorersTable, disciplineTable, tabsBar,
} from '../../components/views.js';

const TABS = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'posiciones', label: 'Posiciones' },
  { id: 'partidos', label: 'Partidos' },
  { id: 'estadisticas', label: 'Anotadores' },
  { id: 'disciplina', label: 'Disciplina' },
  { id: 'equipos', label: 'Equipos' },
];

function standingsSection(b, sport, settings, teamsById) {
  const { phases, teams, matches } = b;
  if (!phases.length) return html`<div class="empty">El organizador aún no ha definido las fases.</div>`;
  return html`${phases.map((phase) => {
    const title = phases.length > 1 ? html`<h2 class="phase-title">${phase.name}</h2>` : '';
    if (phase.kind === 'knockout') return html`<section>${title}${bracketView(phaseMatches(phase, matches), teamsById)}</section>`;
    const tables = phaseTables({ phase, teams, matches, sport, settings });
    if (!tables.length) return html`<section>${title}<div class="empty">Los grupos aún no se han definido.</div></section>`;
    return html`<section>${title}
      ${tables.map((x) => html`${x.group ? html`<h3 style="margin-top:1rem">Grupo ${x.group}</h3>` : ''}${standingsTable(x.rows, sport, { qualify: x.qualify })}`)}
      ${tables[0].qualify ? html`<p class="small muted">Barra verde: puestos de clasificación (${tables[0].qualify}${phase.kind === 'groups' ? ' por grupo' : ''}).</p>` : ''}</section>`;
  })}`;
}

const TAB_RENDERERS = {
  resumen(el, b, sport, settings, teamsById) {
    const t = b.tournament;
    const upcoming = b.matches.filter((m) => m.status === 'scheduled' && m.home_team_id && m.away_team_id)
      .sort((x, y) => String(x.scheduled_at).localeCompare(String(y.scheduled_at))).slice(0, 4);
    const recent = b.matches.filter((m) => m.status === 'played')
      .sort((x, y) => String(y.scheduled_at).localeCompare(String(x.scheduled_at))).slice(0, 4);
    const owner = b.people.find((p) => p.id === t.owner_id);
    const live = b.matches.filter((m) => m.status === 'live');
    mount(el, html`
      ${live.length ? html`<section class="live-strip"><h3><span class="live-badge">En vivo</span> ahora</h3>${matchList(live, teamsById, { link: true, sport, phases: b.phases })}</section>` : ''}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))">
        <div class="card stack">
          <h3>Información</h3>
          <div><strong>Deporte:</strong> ${sport.icon} ${sport.name}${t.modality ? ` · ${t.modality}` : ''}</div>
          <div><strong>Formato:</strong> ${b.phases.map((p) => (b.phases.length > 1 ? p.name : PHASE_KINDS[p.kind].label)).join(' → ') || 'Por definir'}</div>
          ${t.entry_fee ? html`<div><strong>Inscripción:</strong> ${t.entry_fee}</div>` : ''}
          ${t.location ? html`<div><strong>Sede:</strong> ${t.location}</div>` : ''}
          ${t.start_date ? html`<div><strong>Fechas:</strong> ${fmtDate(t.start_date)}${t.end_date ? ` – ${fmtDate(t.end_date)}` : ''}</div>` : ''}
          <div><strong>Equipos:</strong> ${b.teams.length}${t.max_teams ? ` de ${t.max_teams}` : ''} · <strong>Partidos jugados:</strong> ${b.matches.filter((m) => m.status === 'played').length} de ${b.matches.filter((m) => m.status !== 'bye').length}</div>
          <div><strong>Puntos:</strong> victoria ${settings.points.win}${sport.allowDraw ? ` · empate ${settings.points.draw}` : ''} · derrota ${settings.points.loss}</div>
          ${owner ? html`<div class="muted small">Organiza: ${owner.full_name}</div>` : ''}
        </div>
        ${t.description || t.prizes ? html`<div class="card stack">
          ${t.description ? html`<div><h3>Descripción</h3><p style="white-space:pre-line">${t.description}</p></div>` : ''}
          ${t.prizes ? html`<div><h3>Premios</h3><p style="white-space:pre-line">${t.prizes}</p></div>` : ''}
        </div>` : ''}
      </div>
      ${t.rules_text ? html`<details class="card" style="margin-top:1rem"><summary><strong>Bases y reglamento</strong></summary><p style="white-space:pre-line;margin-top:.6rem">${t.rules_text}</p></details>` : ''}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));margin-top:1rem">
        <div><h3>Próximos partidos</h3>${matchList(upcoming, teamsById, { link: true, sport, phases: b.phases })}</div>
        <div><h3>Últimos resultados</h3>${matchList(recent, teamsById, { link: true, sport, phases: b.phases })}</div>
      </div>`);
  },

  posiciones(el, b, sport, settings, teamsById) {
    mount(el, standingsSection(b, sport, settings, teamsById));
  },

  partidos(el, b, sport, settings, teamsById, ui) {
    const filter = html`<div class="row" style="margin-bottom:.5rem">
      <select data-team-filter style="width:auto" aria-label="Filtrar por equipo"><option value="">Todos los equipos</option>
      ${b.teams.map((t) => html`<option value="${t.id}">${t.name}</option>`)}</select></div><div data-list></div>`;
    mount(el, filter);
    const list = el.querySelector('[data-list]');
    const paint = (teamId) => mount(list, matchList(teamId ? b.matches.filter((m) => m.home_team_id === teamId || m.away_team_id === teamId) : b.matches, teamsById, { link: true, sport, phases: b.phases }));
    const select = el.querySelector('[data-team-filter]');
    select.value = ui.team || '';
    select.addEventListener('change', (e) => { ui.team = e.target.value; paint(ui.team); });
    paint(select.value);
  },

  estadisticas(el, b, sport) {
    const rows = computePlayerStats({ events: b.events, players: b.players, teams: b.teams, sport });
    mount(el, html`<h3>${sport.statLabel}</h3>${scorersTable(rows, sport)}`);
  },

  disciplina(el, b, sport, settings) {
    const rows = computeDiscipline({ events: b.events, players: b.players, teams: b.teams, matches: b.matches, phases: b.phases, sport, settings });
    mount(el, html`
      <p class="muted small">${settings.yellowLimit ? `Regla: ${settings.yellowLimit} amonestaciones acumuladas = 1 fecha de suspensión. ` : ''}Una expulsión suspende la fecha siguiente.</p>
      ${disciplineTable(rows, sport)}`);
  },

  equipos(el, b) {
    if (!b.teams.length) { mount(el, html`<div class="empty">Aún no hay equipos inscritos.</div>`); return; }
    const groupsPhase = b.phases.find((p) => p.kind === 'groups');
    const groups = groupsPhase ? phaseGroups(groupsPhase, b.teams) : {};
    const letter = (id) => Object.keys(groups).find((g) => groups[g].some((x) => x.id === id));
    mount(el, html`<div class="grid">${b.teams.map((team) => {
      const squad = b.players.filter((p) => p.team_id === team.id && p.active);
      return html`<details class="card">
        <summary style="cursor:pointer">${teamMark(team)} <strong>${team.name}</strong>
          ${letter(team.id) ? html`<span class="tag">Grupo ${letter(team.id)}</span>` : ''} <span class="muted small">${squad.length} jugadores</span></summary>
        <ul style="margin:.6rem 0 0;padding-left:1.1rem">${squad.map((p) => html`<li>${p.number != null ? html`<span class="muted">#${p.number}</span> ` : ''}${p.full_name}${p.position ? html` <span class="muted small">· ${p.position}</span>` : ''}</li>`)}</ul>
      </details>`;
    })}</div>`);
  },
};

async function view(el, ctx) {
  let b = await getTournamentBundle(ctx.params.id);
  if (ctx.stale) return;
  if (!b) {
    mount(el, html`<div class="empty"><h2>Torneo no disponible</h2><p>No existe o es privado.</p><a class="btn" href="#/explorar">Explorar torneos</a></div>`);
    return;
  }
  const t = b.tournament;
  const sport = getSport(t.sport);
  const settings = effectiveSettings(t);
  let teamsById = teamMap(b.teams);
  const active = TABS.some((x) => x.id === ctx.query.tab) ? ctx.query.tab : 'resumen';
  const { profile } = getSession();
  document.title = `${t.name} · Rey de Cancha`;

  mount(el, html`
    ${coverImage(t.cover)}
    <div class="page-head">
      <div>
        <div class="crumbs">${b.league ? html`<a href="#/l/${b.league.slug}">${b.league.name}</a>` : html`<a href="#/explorar">Torneos</a>`} / ${sport.name}</div>
        <h1>${t.name}</h1>
        <div class="row small muted">${statusTag(t)} <span>${sport.icon} ${sport.name}</span>${t.season ? html`<span>· ${t.season}</span>` : ''}${t.is_public ? '' : html`<span class="tag danger">Privado</span>`}</div>
      </div>
      <div class="row">
        <button class="btn" data-share>Copiar enlace</button>
        ${canOpenAdmin(profile, t, b.staff) ? html`<a class="btn primary" href="#/panel/t/${t.id}">Gestionar</a>` : ''}
      </div>
    </div>
    ${tabsBar(TABS, active)}
    <section data-tab-body></section>`);

  on(el, 'click', '[data-tab]', (_e, btn) => navigate(`/t/${t.id}?tab=${btn.dataset.tab}`));
  el.querySelector('[data-share]').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#/t/${t.id}`;
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado', 'ok'); } catch { toast(url); }
  });

  const body = el.querySelector('[data-tab-body]');
  const tabLabel = TABS.find((x) => x.id === active).label;
  const ui = { team: '' }; // estado de filtros que se conserva al actualizar en vivo
  const renderBody = () => safeRender(body, (box) => TAB_RENDERERS[active](box, b, sport, settings, teamsById, ui), tabLabel);
  await renderBody();

  // Tiempo real: si cambia algún partido del torneo, se recargan los datos y se repinta la pestaña.
  let timer = null;
  const stop = watchTournamentMatches(t.id, () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const fresh = await getTournamentBundle(t.id);
        if (!fresh || ctx.stale) return;
        b = fresh;
        teamsById = teamMap(b.teams);
        await renderBody();
      } catch (e) { console.warn('No se pudo actualizar el torneo', e); }
    }, 400);
  });
  ctx.onCleanup(() => { stop(); clearTimeout(timer); });
}

export default {
  id: 'public-tournament',
  routes: [{ path: '/t/:id', view, title: 'Torneo' }],
};
