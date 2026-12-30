// Pestaña Equipos: inscripción (nuevos o reutilizables), edición y delegados.
// Los grupos se asignan en la pestaña Fases.

import { html, mount, on } from '../../../core/dom.js';
import { saveTeam, deleteTeam, setDelegate, listMyClubs, listClubTeams, saveClub, enrollClub } from '../../../data/repo.js';
import { openModal, confirmDialog, toast, toastError } from '../../../core/ui.js';
import { can } from '../../../core/permissions.js';
import { getSession } from '../../../core/session.js';
import { teamFields, PALETTE } from '../../../components/club-form.js';
import { bindImageFields } from '../../../components/media.js';
import { teamMark } from '../../../components/views.js';

export default {
  id: 'equipos',
  label: 'Equipos',
  render(el, { bundle, reload }) {
    const t = bundle.tournament;
    const person = (id) => bundle.people.find((p) => p.id === id);
    const countPlayers = (id) => bundle.players.filter((p) => p.team_id === id).length;
    const hasMatches = bundle.matches.length > 0;
    const canReuse = can(getSession().profile, 'tournament.create');
    const free = t.max_teams ? Math.max(0, t.max_teams - bundle.teams.length) : Infinity;
    const full = free === 0;
    const checkRoom = (n) => {
      if (n > free) throw new Error(`El torneo admite ${t.max_teams} equipos: ${free ? `solo quedan ${free} cupos` : 'ya no quedan cupos'}. El máximo se cambia en General.`);
    };
    const reuseBox = canReuse ? html`<label class="check" style="margin-top:.8rem"><input type="checkbox" name="reuse" checked> Guardar también en Mis equipos, para reutilizarlo</label>` : '';

    mount(el, html`
      <div class="row between" style="margin-bottom:1rem">
        <p class="muted" style="margin:0">${bundle.teams.length}${t.max_teams ? ` de ${t.max_teams}` : ''} equipos inscritos.${hasMatches ? ' Si agregas o quitas equipos, regenera el fixture.' : ''}</p>
        <div class="row">
          ${canReuse ? html`<button class="btn" data-enroll ${full ? html`disabled` : ''}>Desde Mis equipos</button>` : ''}
          <button class="btn" data-bulk ${full ? html`disabled` : ''}>Agregar varios</button>
          <button class="btn primary" data-add ${full ? html`disabled` : ''}>+ Equipo</button>
        </div>
      </div>
      ${bundle.teams.length ? html`<div class="table-wrap"><table>
        <thead><tr><th>Equipo</th><th class="num">Jugadores</th><th>Delegado</th><th></th></tr></thead>
        <tbody>${bundle.teams.map((tm) => html`<tr>
          <td>${teamMark(tm)} <strong>${tm.name}</strong> ${tm.short_name ? html`<span class="muted small">${tm.short_name}</span>` : ''}</td>
          <td class="num">${countPlayers(tm.id)}</td>
          <td>${tm.delegate_id ? html`${person(tm.delegate_id)?.full_name || 'Cuenta'} <button class="btn ghost sm" data-undelegate="${tm.id}" title="Quitar delegado">✕</button>`
            : html`<button class="btn sm" data-delegate="${tm.id}">Asignar</button>`}</td>
          <td style="text-align:right">
            <a class="btn sm" href="#/panel/t/${t.id}?tab=jugadores&team=${tm.id}">Plantilla</a>
            <button class="btn sm" data-edit="${tm.id}">Editar</button>
            <button class="btn sm danger" data-del="${tm.id}">Eliminar</button>
          </td></tr>`)}</tbody></table></div>`
        : html`<div class="empty">Agrega los equipos participantes para poder generar el fixture.</div>`}
      <p class="small muted" style="margin-top:.8rem">El <strong>delegado</strong> es una cuenta registrada que puede gestionar la plantilla de su equipo. Se asigna por correo.</p>`);

    const find = (id) => bundle.teams.find((x) => x.id === id);

    el.querySelector('[data-add]').addEventListener('click', async () => {
      let images;
      const ok = await openModal({
        title: 'Nuevo equipo',
        body: html`${teamFields({ color: PALETTE[bundle.teams.length % PALETTE.length] })}${reuseBox}`,
        onOpen: (form) => { images = bindImageFields(form); },
        onSubmit: async ({ reuse, ...v }) => {
          checkRoom(1);
          const data = await images(v);
          return reuse ? enrollClub(t, await saveClub(data)) : saveTeam({ ...data, tournament_id: t.id });
        },
      });
      if (ok) { toast('Equipo agregado', 'ok'); reload(); }
    });

    el.querySelector('[data-bulk]').addEventListener('click', async () => {
      const ok = await openModal({
        title: 'Agregar varios equipos',
        body: html`<div class="field"><label for="bulk-teams">Un equipo por línea</label>
          <textarea id="bulk-teams" name="names" rows="8" required placeholder="Los Halcones&#10;Deportivo Norte&#10;Atlético Sur"></textarea></div>${reuseBox}`,
        submitLabel: 'Agregar',
        onSubmit: async (v) => {
          const taken = new Set(bundle.teams.map((x) => x.name.toLowerCase()));
          const names = v.names.split('\n').map((s) => s.trim().slice(0, 80))
            .filter((n) => n && !taken.has(n.toLowerCase()) && taken.add(n.toLowerCase()));
          if (!names.length) throw new Error('Escribe al menos un nombre que no esté inscrito');
          checkRoom(names.length);
          let i = bundle.teams.length;
          for (const name of names) {
            const data = { name, color: PALETTE[i++ % PALETTE.length] };
            if (v.reuse) await enrollClub(t, await saveClub(data));
            else await saveTeam({ tournament_id: t.id, ...data });
          }
        },
      });
      if (ok) { toast('Equipos agregados', 'ok'); reload(); }
    });

    el.querySelector('[data-enroll]')?.addEventListener('click', async () => {
      let clubs; let past;
      try {
        const enrolled = new Set(bundle.teams.map((x) => x.club_id).filter(Boolean));
        clubs = (await listMyClubs()).filter((c) => !enrolled.has(c.id));
        past = await listClubTeams(clubs.map((c) => c.id));
      } catch (err) { toastError(err); return; }
      if (!clubs.length) { toast('No tienes más equipos guardados para inscribir'); return; }
      const latest = (id) => past.filter((x) => x.club_id === id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      const ok = await openModal({
        title: 'Inscribir desde Mis equipos',
        body: html`<div class="check-grid">${clubs.map((c) => html`<label class="check"><input type="checkbox" data-club value="${c.id}">
            <span>${teamMark(c)} ${c.name}${latest(c.id) ? html` <span class="muted small">· último: ${latest(c.id).tournament.name}</span>` : ''}</span></label>`)}</div>
          <label class="check" style="margin-top:.8rem"><input type="checkbox" name="squad" checked> Traer la plantilla de su último torneo</label>`,
        submitLabel: 'Inscribir',
        onSubmit: async (v, form) => {
          const ids = [...form.querySelectorAll('[data-club]:checked')].map((x) => x.value);
          if (!ids.length) throw new Error('Elige al menos un equipo');
          checkRoom(ids.length);
          for (const id of ids) await enrollClub(t, clubs.find((c) => c.id === id), v.squad ? latest(id) : null);
        },
      });
      if (ok) { toast('Equipos inscritos', 'ok'); reload(); }
    });

    on(el, 'click', '[data-edit]', async (_e, btn) => {
      const tm = find(btn.dataset.edit);
      let images;
      const ok = await openModal({
        title: `Editar ${tm.name}`,
        body: teamFields(tm),
        onOpen: (form) => { images = bindImageFields(form); },
        onSubmit: async (v) => saveTeam({ id: tm.id, tournament_id: t.id, ...(await images(v)) }),
      });
      if (ok) { toast('Equipo actualizado', 'ok'); reload(); }
    });

    on(el, 'click', '[data-del]', async (_e, btn) => {
      const tm = find(btn.dataset.del);
      const ok = await confirmDialog(`¿Eliminar a ${tm.name} de este torneo? Se borran sus jugadores y todos sus partidos aquí.${tm.club_id ? ' El equipo sigue guardado en Mis equipos.' : ''}`, { okLabel: 'Eliminar' });
      if (!ok) return;
      try { await deleteTeam(tm); toast('Equipo eliminado', 'ok'); reload(); } catch (err) { toastError(err); }
    });

    on(el, 'click', '[data-delegate]', async (_e, btn) => {
      const tm = find(btn.dataset.delegate);
      const ok = await openModal({
        title: `Delegado de ${tm.name}`,
        body: html`<div class="field"><label for="dl-email">Correo de la cuenta</label>
          <input id="dl-email" name="email" type="email" required placeholder="delegado@correo.com">
          <span class="hint">La persona debe tener una cuenta registrada.</span></div>`,
        submitLabel: 'Asignar',
        onSubmit: (v) => setDelegate(tm, v.email),
      });
      if (ok) { toast('Delegado asignado', 'ok'); reload(); }
    });

    on(el, 'click', '[data-undelegate]', async (_e, btn) => {
      try { await setDelegate(find(btn.dataset.undelegate), null); toast('Delegado quitado', 'ok'); reload(); } catch (err) { toastError(err); }
    });
  },
};
