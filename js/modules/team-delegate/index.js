// Módulo: panel del delegado de un equipo (gestiona solo la plantilla de su equipo).

import { html, mount } from '../../core/dom.js';
import { safeRender } from '../../core/router.js';
import { getTeam, getTournamentBundle } from '../../data/repo.js';
import { getSession } from '../../core/session.js';
import { canManagePlayers } from '../../core/permissions.js';
import { teamMark } from '../../components/views.js';
import { renderRoster } from '../../components/roster.js';

async function view(el, ctx) {
  const team = await getTeam(ctx.params.id);
  if (ctx.stale) return;
  if (!team) {
    mount(el, html`<div class="empty"><h2>Equipo no encontrado</h2><a class="btn" href="#/panel">Volver</a></div>`);
    return;
  }
  const bundle = await getTournamentBundle(team.tournament_id);
  if (ctx.stale) return;
  const { profile } = getSession();
  const canEdit = !!bundle && canManagePlayers(profile, bundle.tournament, bundle.staff, team);

  mount(el, html`
    <div class="crumbs"><a href="#/panel">Mi panel</a> / Equipo</div>
    <div class="page-head">
      <div><h1>${teamMark(team)} ${team.name}</h1>
        <div class="muted">${bundle?.tournament.name || ''}</div></div>
      ${bundle ? html`<a class="btn" href="#/t/${bundle.tournament.id}">Ver torneo ↗</a>` : ''}
    </div>
    ${canEdit ? '' : html`<p class="tag warn">Solo lectura: no eres delegado de este equipo.</p>`}
    <div class="card" data-roster></div>`);

  await safeRender(el.querySelector('[data-roster]'), (box) => renderRoster(box, { team, canEdit }), 'plantilla');
}

export default {
  id: 'team-delegate',
  routes: [{ path: '/panel/equipo/:id', view, auth: true, title: 'Mi equipo' }],
};
