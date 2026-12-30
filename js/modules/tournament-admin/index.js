// Módulo: panel de gestión de un torneo.
// Cada pestaña vive en ./tabs/<id>.js y se carga por separado con import() dinámico:
// un error en una pestaña (incluso de sintaxis) no afecta a las demás.
//
// Interfaz de una pestaña:
//   export default { id, label, visible(perms) → bool, render(el, ctx) }
//   ctx = { bundle, perms, sport, settings, teamsById, reload() }

import { html, mount, on } from '../../core/dom.js';
import { navigate, safeRender, renderError, refresh } from '../../core/router.js';
import { getTournamentBundle } from '../../data/repo.js';
import { getSession } from '../../core/session.js';
import * as P from '../../core/permissions.js';
import { getSport, effectiveSettings } from '../../sports/index.js';
import { statusTag, teamMap, tabsBar } from '../../components/views.js';

// Orden y etiquetas de las pestañas (la etiqueta se repite aquí para pintar
// la barra aunque el archivo de la pestaña no cargue).
const TAB_LIST = [
  { id: 'general', label: 'General' },
  { id: 'equipos', label: 'Equipos' },
  { id: 'jugadores', label: 'Jugadores' },
  { id: 'fases', label: 'Fases' },
  { id: 'fixture', label: 'Fixture' },
  { id: 'resultados', label: 'Resultados' },
  { id: 'staff', label: 'Staff' },
];

// Visibilidad por permiso (duplicada a propósito: no depende de que el archivo cargue).
const VISIBLE = {
  general: (p) => p.manage,
  equipos: (p) => p.manage,
  jugadores: (p) => p.manage,
  fases: (p) => p.manage,
  fixture: (p) => p.manage,
  resultados: (p) => p.score,
  staff: (p) => p.manage,
};

async function view(el, ctx) {
  const bundle = await getTournamentBundle(ctx.params.id);
  if (ctx.stale) return;
  if (!bundle) {
    mount(el, html`<div class="empty"><h2>Torneo no encontrado</h2><a class="btn" href="#/panel">Volver</a></div>`);
    return;
  }

  const { profile } = getSession();
  const t = bundle.tournament;
  const perms = {
    role: P.tournamentRole(profile, t, bundle.staff),
    manage: P.canManageTournament(profile, t, bundle.staff),
    score: P.canScore(profile, t, bundle.staff),
    staff: P.canManageStaff(profile, t),
    delete: P.canDeleteTournament(profile, t),
    isAdmin: profile?.role === 'admin',
  };

  if (!perms.score) {
    mount(el, html`<div class="empty"><h2>Sin permiso</h2><p>No formas parte del staff de este torneo.</p>
      <a class="btn" href="#/t/${t.id}">Ver página pública</a></div>`);
    return;
  }

  const tabs = TAB_LIST.filter((x) => VISIBLE[x.id](perms));
  const active = tabs.some((x) => x.id === ctx.query.tab) ? ctx.query.tab : tabs[0].id;
  const sport = getSport(t.sport);
  const roleLabel = perms.isAdmin && !perms.role ? 'Administrador' : P.TOURNAMENT_ROLES[perms.role]?.label;
  document.title = `Gestionar ${t.name} · Rey de Cancha`;

  mount(el, html`
    <div class="page-head">
      <div>
        <div class="crumbs"><a href="#/panel">Mi panel</a> / Gestionar</div>
        <h1>${t.name}</h1>
        <div class="row small">${statusTag(t)} <span>${sport.icon} ${sport.name}</span>
          <span class="tag role">Tu rol: ${roleLabel}</span></div>
      </div>
      <a class="btn" href="#/t/${t.id}">Ver página pública ↗</a>
    </div>
    ${tabsBar(tabs, active)}
    <section data-tab-body></section>`);

  on(el, 'click', '[data-tab]', (_e, btn) => navigate(`/panel/t/${t.id}?tab=${btn.dataset.tab}`));

  const body = el.querySelector('[data-tab-body]');
  const label = tabs.find((x) => x.id === active).label;
  let tab;
  try {
    tab = (await import(`./tabs/${active}.js`)).default;
  } catch (err) {
    renderError(body, err, `pestaña ${label}`);
    return;
  }

  const tabCtx = {
    bundle,
    perms,
    sport,
    settings: effectiveSettings(t),
    teamsById: teamMap(bundle.teams),
    reload: () => refresh(),
  };
  await safeRender(body, (box) => tab.render(box, tabCtx), label);
}

export default {
  id: 'tournament-admin',
  routes: [{ path: '/panel/t/:id', view, auth: true, title: 'Gestionar torneo' }],
};
