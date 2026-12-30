// Módulo: página pública de una liga, con todas sus ediciones. No requiere cuenta.

import { html, mount } from '../../core/dom.js';
import { getLeagueBySlug, listEditions } from '../../data/repo.js';
import { getSession } from '../../core/session.js';
import { canManageLeague } from '../../core/permissions.js';
import { getSport } from '../../sports/index.js';
import { tournamentCard } from '../../components/views.js';
import { crest, coverImage } from '../../components/media.js';
import { LEAGUE_KINDS } from '../../components/league-form.js';
import { toast } from '../../core/ui.js';

async function view(el, ctx) {
  const league = await getLeagueBySlug(ctx.params.slug.toLowerCase());
  const editions = league ? await listEditions(league.id) : [];
  if (ctx.stale) return;
  if (!league) {
    mount(el, html`<div class="empty"><h2>Liga no disponible</h2><p>No existe o es privada.</p><a class="btn" href="#/explorar">Explorar torneos</a></div>`);
    return;
  }
  const sport = getSport(league.sport);
  document.title = `${league.name} · Rey de Cancha`;
  const current = editions.filter((t) => t.status !== 'finished');
  const past = editions.filter((t) => t.status === 'finished');

  mount(el, html`
    ${coverImage(league.cover)}
    <div class="page-head">
      <div class="row" style="flex-wrap:nowrap">${crest(league, 'lg')}
        <div style="min-width:0"><h1>${league.name}</h1>
          <div class="row small muted"><span>${sport.icon} ${sport.name}</span><span>· Liga ${LEAGUE_KINDS[league.kind].toLowerCase()}</span>
            ${league.gender ? html`<span>· ${league.gender}</span>` : ''}${league.location ? html`<span>· 📍 ${league.location}</span>` : ''}
            ${league.is_public ? '' : html`<span class="tag danger">Privada</span>`}</div></div></div>
      <div class="row"><button class="btn" data-share>Copiar enlace</button>
        ${canManageLeague(getSession().profile, league) ? html`<a class="btn primary" href="#/panel/liga/${league.id}">Gestionar</a>` : ''}</div>
    </div>
    ${league.description ? html`<p style="white-space:pre-line;max-width:70ch">${league.description}</p>` : ''}
    ${current.length ? html`<h2>Ediciones actuales</h2><div class="grid">${current.map((t) => tournamentCard(t))}</div>` : ''}
    ${past.length ? html`<h2 style="margin-top:2rem">Ediciones anteriores</h2><div class="grid">${past.map((t) => tournamentCard(t))}</div>` : ''}
    ${editions.length ? '' : html`<div class="empty">Esta liga todavía no tiene ediciones públicas.</div>`}`);

  el.querySelector('[data-share]').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#/l/${league.slug}`;
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado', 'ok'); } catch { toast(url); }
  });
}

export default {
  id: 'league-public',
  routes: [{ path: '/l/:slug', view, title: 'Liga' }],
};
