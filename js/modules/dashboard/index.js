// Módulo: panel personal. Muestra lo que cada cuenta puede gestionar según su rol.

import { html, mount, safeColor } from '../../core/dom.js';
import { listMyTournaments, listMyLeagues, updateMyName } from '../../data/repo.js';
import { getSession } from '../../core/session.js';
import { can, ACCOUNT_ROLES, TOURNAMENT_ROLES } from '../../core/permissions.js';
import { tournamentCard } from '../../components/views.js';
import { crest } from '../../components/media.js';
import { openModal, toast } from '../../core/ui.js';
import { refresh } from '../../core/router.js';

async function view(el) {
  const { profile } = getSession();
  const canCreate = can(profile, 'tournament.create');
  const [mine, leagues] = await Promise.all([listMyTournaments(), canCreate ? listMyLeagues() : []]);
  const role = ACCOUNT_ROLES[profile.role];

  mount(el, html`
    <div class="page-head">
      <div>
        <h1>Hola, ${profile.full_name}</h1>
        <div class="row small"><span class="tag role">${role?.label}</span><span class="muted">${role?.description}</span>
          <button class="btn ghost sm" data-rename>Cambiar nombre</button></div>
      </div>
      ${canCreate ? html`<div class="row"><a class="btn" href="#/panel/equipos">Mis equipos</a><a class="btn" href="#/panel/liga-nueva">+ Crear liga</a><a class="btn primary" href="#/panel/nuevo">+ Crear torneo</a></div>` : ''}
    </div>

    ${leagues.length ? html`
      <h2>Mis ligas</h2>
      <div class="grid" style="margin-bottom:2rem">${leagues.map((l) => html`<a class="card" href="#/panel/liga/${l.id}">
        <div class="row" style="flex-wrap:nowrap">${crest(l)}<div style="min-width:0"><h3 style="margin:0">${l.name}</h3>
          <div class="muted small">${mine.owned.filter((t) => t.league_id === l.id).length} ediciones${l.is_public ? '' : ' · Privada'}</div></div></div></a>`)}</div>` : ''}

    ${canCreate ? html`
      <h2>Mis torneos</h2>
      ${mine.owned.length
        ? html`<div class="grid">${mine.owned.map((t) => tournamentCard(t, `#/panel/t/${t.id}`))}</div>`
        : html`<div class="empty">Aún no creaste torneos. <a href="#/panel/nuevo">Crea el primero</a>.</div>`}` : ''}

    ${mine.staff.length ? html`
      <h2 style="margin-top:2rem">Torneos donde colaboro</h2>
      <div class="grid">${mine.staff.map((t) => html`<div>
        ${tournamentCard(t, `#/panel/t/${t.id}`)}
        <div class="small muted" style="margin-top:.3rem">Tu rol: <span class="tag role">${TOURNAMENT_ROLES[t.myRole]?.label}</span></div></div>`)}</div>` : ''}

    ${mine.delegateTeams.length ? html`
      <h2 style="margin-top:2rem">Equipos que delego</h2>
      <div class="grid">${mine.delegateTeams.map((tm) => html`
        <a class="card" href="#/panel/equipo/${tm.id}">
          <h3><span style="color:${safeColor(tm.color)}">●</span> ${tm.name}</h3>
          <div class="muted small">${tm.tournament?.name || 'Torneo'}</div>
          <div class="card-meta"><span class="tag role">Delegado</span></div>
        </a>`)}</div>` : ''}

    ${!canCreate && !mine.staff.length && !mine.delegateTeams.length ? html`
      <div class="empty">
        <p>Tu cuenta es de tipo <strong>${role?.label}</strong> y todavía no participa en ningún torneo.</p>
        <p class="small">Pide a un organizador que te agregue como colaborador, anotador o delegado usando tu correo,
        o a un administrador que convierta tu cuenta en Organizador.</p>
        <a class="btn" href="#/explorar">Ver torneos públicos</a>
      </div>` : ''}`);

  el.querySelector('[data-rename]').addEventListener('click', async () => {
    const ok = await openModal({
      title: 'Tu nombre',
      body: html`<div class="field"><label for="nm">Nombre visible</label><input id="nm" name="full_name" required maxlength="60" value="${profile.full_name}"></div>`,
      onSubmit: (v) => updateMyName(v.full_name),
    });
    if (ok) { toast('Nombre actualizado', 'ok'); refresh(); }
  });
}

export default {
  id: 'dashboard',
  nav: [{ label: 'Mi panel', path: '/panel', order: 20, when: (s) => !!s.user }],
  routes: [{ path: '/panel', view, auth: true, title: 'Mi panel' }],
};
