// Pestaña Staff: colaboradores y anotadores del torneo. Solo el dueño (o un admin) los gestiona.

import { html, mount, on } from '../../../core/dom.js';
import { addStaff, removeStaff } from '../../../data/repo.js';
import { openModal, confirmDialog, toast, toastError } from '../../../core/ui.js';
import { TOURNAMENT_ROLES } from '../../../core/permissions.js';

export default {
  id: 'staff',
  label: 'Staff',
  render(el, { bundle, perms, reload }) {
    const t = bundle.tournament;
    const person = (id) => bundle.people.find((p) => p.id === id);
    const delegates = bundle.teams.filter((tm) => tm.delegate_id);

    mount(el, html`
      <div class="row between" style="margin-bottom:1rem">
        <p class="muted" style="margin:0">Personas que pueden gestionar este torneo.</p>
        ${perms.staff ? html`<button class="btn primary" data-add>+ Invitar por correo</button>` : ''}
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Persona</th><th>Rol en el torneo</th><th>Puede</th><th></th></tr></thead>
        <tbody>
          <tr><td><strong>${person(t.owner_id)?.full_name || 'Dueño'}</strong></td><td><span class="tag role">${TOURNAMENT_ROLES.owner.label}</span></td>
            <td class="small muted" style="white-space:normal">${TOURNAMENT_ROLES.owner.description}</td><td></td></tr>
          ${bundle.staff.map((s) => html`<tr>
            <td>${person(s.user_id)?.full_name || 'Cuenta'}</td>
            <td><span class="tag role">${TOURNAMENT_ROLES[s.role]?.label}</span></td>
            <td class="small muted" style="white-space:normal">${TOURNAMENT_ROLES[s.role]?.description}</td>
            <td style="text-align:right">${perms.staff ? html`<button class="btn sm danger" data-remove="${s.user_id}">Quitar</button>` : ''}</td></tr>`)}
          ${delegates.map((tm) => html`<tr>
            <td>${person(tm.delegate_id)?.full_name || 'Cuenta'}</td>
            <td><span class="tag role">${TOURNAMENT_ROLES.delegate.label}</span></td>
            <td class="small muted" style="white-space:normal">Plantilla de ${tm.name}</td>
            <td class="small muted">Se gestiona en Equipos</td></tr>`)}
        </tbody></table></div>
      ${perms.staff ? '' : html`<p class="small muted" style="margin-top:.8rem">Solo el dueño del torneo puede invitar o quitar staff.</p>`}`);

    el.querySelector('[data-add]')?.addEventListener('click', async () => {
      const ok = await openModal({
        title: 'Invitar al staff',
        body: html`
          <div class="field"><label for="st-email">Correo de la cuenta</label>
            <input id="st-email" name="email" type="email" required placeholder="persona@correo.com">
            <span class="hint">La persona debe registrarse antes en la plataforma.</span></div>
          <div class="field" style="margin-top:.8rem"><label for="st-role">Rol</label>
            <select id="st-role" name="role">
              <option value="collaborator">${TOURNAMENT_ROLES.collaborator.label} — ${TOURNAMENT_ROLES.collaborator.description}</option>
              <option value="scorer">${TOURNAMENT_ROLES.scorer.label} — ${TOURNAMENT_ROLES.scorer.description}</option>
            </select></div>`,
        submitLabel: 'Invitar',
        onSubmit: (v) => addStaff(t, v.email, v.role),
      });
      if (ok) { toast(`${ok.full_name || 'La persona'} ya forma parte del staff`, 'ok'); reload(); }
    });

    on(el, 'click', '[data-remove]', async (_e, btn) => {
      const name = person(btn.dataset.remove)?.full_name || 'esta persona';
      if (!(await confirmDialog(`¿Quitar a ${name} del staff?`, { okLabel: 'Quitar' }))) return;
      try { await removeStaff(t.id, btn.dataset.remove); toast('Quitado del staff', 'ok'); reload(); } catch (err) { toastError(err); }
    });
  },
};
