// Módulo: «Mis equipos», equipos reutilizables que se inscriben en varios torneos.

import { html, mount, on } from '../../core/dom.js';
import { refresh } from '../../core/router.js';
import { listMyClubs, listClubTeams, saveClub, deleteClub } from '../../data/repo.js';
import { openModal, confirmDialog, toast, toastError } from '../../core/ui.js';
import { teamFields, PALETTE } from '../../components/club-form.js';
import { crest, bindImageFields } from '../../components/media.js';
import { statusTag } from '../../components/views.js';

async function view(el, ctx) {
  const clubs = await listMyClubs();
  const teams = await listClubTeams(clubs.map((c) => c.id));
  if (ctx.stale) return;

  mount(el, html`
    <div class="crumbs"><a href="#/panel">Mi panel</a> / Mis equipos</div>
    <div class="page-head">
      <div><h1>Mis equipos</h1><p class="muted" style="margin:0">Guárdalos una vez e inscríbelos en todos los torneos que organices. Solo tú los ves aquí.</p></div>
      <button class="btn primary" data-add>+ Equipo</button>
    </div>
    ${clubs.length ? html`<div class="grid">${clubs.map((c) => {
      const mine = teams.filter((t) => t.club_id === c.id);
      return html`<div class="card">
        <div class="row" style="flex-wrap:nowrap">${crest(c)}<div style="min-width:0"><h3 style="margin:0">${c.name}</h3>
          <div class="muted small">${[c.city, c.coach && `DT: ${c.coach}`].filter(Boolean).join(' · ') || 'Sin ciudad ni entrenador'}</div></div></div>
        <div class="small" style="margin-top:.7rem">${mine.length ? html`<ul class="plain-list">${mine.map((t) => html`
          <li><a href="#/t/${t.tournament.id}">${t.tournament.name}</a> ${statusTag(t.tournament)}</li>`)}</ul>` : html`<span class="muted">Sin torneos todavía.</span>`}</div>
        <div class="row" style="margin-top:.8rem"><button class="btn sm" data-edit="${c.id}">Editar</button><button class="btn sm danger" data-del="${c.id}">Eliminar</button></div>
      </div>`;
    })}</div>` : html`<div class="empty">Aún no guardas equipos. Créalos aquí, o al agregar un equipo dentro de un torneo.</div>`}`);

  const edit = async (club) => {
    let images;
    const active = club ? teams.filter((t) => t.club_id === club.id && t.tournament.status !== 'finished').length : 0;
    const ok = await openModal({
      title: club ? `Editar ${club.name}` : 'Nuevo equipo',
      body: html`${teamFields(club || { color: PALETTE[clubs.length % PALETTE.length] }, { full: true })}
        ${active ? html`<label class="check" style="margin-top:.8rem"><input type="checkbox" name="propagate" checked> Actualizar también en sus ${active} torneos sin finalizar</label>` : ''}`,
      onOpen: (form) => { images = bindImageFields(form); },
      onSubmit: async ({ propagate, ...v }) => saveClub({ id: club?.id, ...(await images(v)) }, { propagate }),
    });
    if (ok) { toast('Equipo guardado', 'ok'); refresh(); }
  };

  el.querySelector('[data-add]').addEventListener('click', () => edit(null));
  on(el, 'click', '[data-edit]', (_e, b) => edit(clubs.find((c) => c.id === b.dataset.edit)));
  on(el, 'click', '[data-del]', async (_e, b) => {
    const c = clubs.find((x) => x.id === b.dataset.del);
    if (!(await confirmDialog(`¿Eliminar «${c.name}» de Mis equipos? Sigue en los torneos donde ya está inscrito, con sus jugadores y resultados.`, { okLabel: 'Eliminar' }))) return;
    try { await deleteClub(c.id); toast('Equipo eliminado', 'ok'); refresh(); } catch (err) { toastError(err); }
  });
}

export default {
  id: 'clubs',
  routes: [{ path: '/panel/equipos', view, auth: true, cap: 'tournament.create', title: 'Mis equipos' }],
};
