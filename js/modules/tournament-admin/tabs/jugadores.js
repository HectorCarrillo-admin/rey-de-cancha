// Pestaña Jugadores: plantilla de cada equipo (reutiliza el componente roster).

import { html, mount } from '../../../core/dom.js';
import { safeRender, navigate } from '../../../core/router.js';
import { canManageLeague } from '../../../core/permissions.js';
import { getSession } from '../../../core/session.js';
import { renderRoster } from '../../../components/roster.js';

export default {
  id: 'jugadores',
  label: 'Jugadores',
  async render(el, { bundle, perms }) {
    const t = bundle.tournament;
    if (!bundle.teams.length) {
      mount(el, html`<div class="empty">Primero agrega equipos en la pestaña <a href="#/panel/t/${t.id}?tab=equipos">Equipos</a>.</div>`);
      return;
    }
    const wanted = new URLSearchParams(location.hash.split('?')[1] || '').get('team');
    const team = bundle.teams.find((x) => x.id === wanted) || bundle.teams[0];

    const league = bundle.league && canManageLeague(getSession().profile, bundle.league) ? bundle.league : null;

    mount(el, html`
      <div class="row" style="margin-bottom:1rem">
        <label for="pick-team"><strong>Equipo:</strong></label>
        <select id="pick-team" style="width:auto">${bundle.teams.map((x) => html`<option value="${x.id}" ${x.id === team.id ? html`selected` : ''}>${x.name}</option>`)}</select>
      </div>
      <div data-roster></div>`);

    el.querySelector('#pick-team').addEventListener('change', (e) => navigate(`/panel/t/${t.id}?tab=jugadores&team=${e.target.value}`));
    await safeRender(el.querySelector('[data-roster]'), (box) => renderRoster(box, { team, canEdit: perms.manage, league }), 'plantilla');
  },
};
