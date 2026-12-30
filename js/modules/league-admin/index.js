// Módulo: crear y gestionar una liga. Cada pestaña se carga por separado, como en
// el panel de torneo. Interfaz: export default { render(el, { league, editions, reload }) }

import { html, mount, on } from '../../core/dom.js';
import { navigate, refresh, renderError, safeRender } from '../../core/router.js';
import { getLeague, listEditions, saveLeague } from '../../data/repo.js';
import { getSession } from '../../core/session.js';
import { canManageLeague } from '../../core/permissions.js';
import { toast, toastError } from '../../core/ui.js';
import { tabsBar } from '../../components/views.js';
import { crest } from '../../components/media.js';
import { leagueFormHtml, bindLeagueForm } from '../../components/league-form.js';

const TABS = [
  { id: 'ediciones', label: 'Ediciones' },
  { id: 'deportistas', label: 'Deportistas' },
  { id: 'datos', label: 'Datos de la liga' },
];

function createView(el) {
  mount(el, html`
    <div class="crumbs"><a href="#/panel">Mi panel</a> / Nueva liga</div>
    <h1>Crear liga</h1>
    <p class="muted">Una liga reúne todas las ediciones de tu competencia, tiene su propia dirección y su registro de deportistas.</p>
    <div class="card">${leagueFormHtml()}</div>`);
  bindLeagueForm(el.querySelector('[data-league-form]'), async (v, images) => {
    try {
      const l = await saveLeague(await images(v));
      toast('Liga creada', 'ok');
      navigate(`/panel/liga/${l.id}`);
    } catch (err) { toastError(err, 'No se pudo crear'); }
  });
}

async function view(el, ctx) {
  const league = await getLeague(ctx.params.id);
  if (ctx.stale) return;
  if (!league || !canManageLeague(getSession().profile, league)) {
    mount(el, html`<div class="empty"><h2>Liga no disponible</h2><p>No existe o no la gestionas tú.</p><a class="btn" href="#/panel">Volver al panel</a></div>`);
    return;
  }
  const editions = await listEditions(league.id);
  if (ctx.stale) return;
  const active = TABS.find((x) => x.id === ctx.query.tab) || TABS[0];
  document.title = `Gestionar ${league.name} · Rey de Cancha`;

  mount(el, html`
    <div class="page-head">
      <div class="row" style="flex-wrap:nowrap">${crest(league)}
        <div style="min-width:0"><div class="crumbs"><a href="#/panel">Mi panel</a> / Liga</div><h1>${league.name}</h1></div></div>
      <a class="btn" href="#/l/${league.slug}">Ver página pública ↗</a>
    </div>
    ${tabsBar(TABS, active.id)}
    <section data-tab-body></section>`);
  on(el, 'click', '[data-tab]', (_e, b) => navigate(`/panel/liga/${league.id}?tab=${b.dataset.tab}`));

  const body = el.querySelector('[data-tab-body]');
  let tab;
  try { tab = (await import(`./tabs/${active.id}.js`)).default; } catch (err) { renderError(body, err, `pestaña ${active.label}`); return; }
  await safeRender(body, (box) => tab.render(box, { league, editions, reload: () => refresh() }), active.label);
}

export default {
  id: 'league-admin',
  routes: [
    { path: '/panel/liga-nueva', view: createView, auth: true, cap: 'tournament.create', title: 'Crear liga' },
    { path: '/panel/liga/:id', view, auth: true, title: 'Gestionar liga' },
  ],
};
