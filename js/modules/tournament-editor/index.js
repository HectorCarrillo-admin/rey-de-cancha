// Módulo: crear un torneo nuevo.

import { html, mount } from '../../core/dom.js';
import { navigate } from '../../core/router.js';
import { createTournament, listMyLeagues, getTournamentBundle } from '../../data/repo.js';
import { toast, toastError } from '../../core/ui.js';
import { tournamentFormHtml, bindTournamentForm } from '../../components/tournament-form.js';

async function view(el, ctx) {
  // ?liga=<id> crea dentro de una liga; ?base=<id> prepara una nueva edición copiando otra.
  const [leagues, source] = await Promise.all([
    listMyLeagues(),
    ctx.query.base ? getTournamentBundle(ctx.query.base) : null,
  ]);
  if (ctx.stale) return;
  const base = source?.tournament || null;
  const league_id = leagues.some((l) => l.id === (base?.league_id || ctx.query.liga)) ? base?.league_id || ctx.query.liga : null;
  const league = leagues.find((l) => l.id === league_id);
  const initial = base
    ? { ...base, name: `${base.name} (nueva edición)`, status: 'draft', season: '', start_date: null, end_date: null, league_id }
    : { status: 'draft', is_public: true, league_id, sport: league?.sport, location: league?.location, name: league ? `${league.name} · ` : '' };
  mount(el, html`
    <div class="crumbs"><a href="#/panel">Mi panel</a>${league ? html` / <a href="#/panel/liga/${league.id}">${league.name}</a>` : ''} / ${base ? 'Nueva edición' : 'Nuevo torneo'}</div>
    <h1>${base ? 'Nueva edición' : 'Crear torneo'}</h1>
    <p class="muted">Después podrás agregar equipos, generar el fixture e invitar colaboradores.</p>
    <div class="card">${tournamentFormHtml(initial, { leagues, creating: true, base })}</div>`);

  bindTournamentForm(el.querySelector('[data-tournament-form]'), async (data, extra) => {
    try {
      const t = await createTournament(data, { ...extra, base: base?.id });
      toast('Torneo creado', 'ok');
      navigate(`/panel/t/${t.id}?tab=equipos`);
    } catch (err) { toastError(err, 'No se pudo crear'); }
  }, base ? { format: base.format, settings: base.settings } : {});
}

export default {
  id: 'tournament-editor',
  routes: [{ path: '/panel/nuevo', view, auth: true, cap: 'tournament.create', title: 'Crear torneo' }],
};
