// Módulo: administración de cuentas (solo rol admin).

import { html, mount, on, fmtDate } from '../../core/dom.js';
import { adminListUsers, setUserRole } from '../../data/repo.js';
import { ACCOUNT_ROLES } from '../../core/permissions.js';
import { getSession } from '../../core/session.js';
import { confirmDialog, toast, toastError } from '../../core/ui.js';
import { refresh } from '../../core/router.js';

async function view(el) {
  const users = await adminListUsers();
  const me = getSession().profile;
  const count = (r) => users.filter((u) => u.role === r).length;

  mount(el, html`
    <div class="page-head"><div><h1>Usuarios</h1><p class="muted" style="margin:0">Cambia el tipo de cuenta de cada persona.</p></div></div>
    <div class="stats" style="margin-bottom:1rem">${Object.entries(ACCOUNT_ROLES).map(([k, r]) => html`
      <div class="stat"><b>${count(k)}</b><span>${r.label}</span></div>`)}</div>
    <input type="search" data-q placeholder="Buscar por nombre o correo…" style="margin-bottom:.8rem" aria-label="Buscar usuario">
    <div class="table-wrap"><table>
      <thead><tr><th>Nombre</th><th>Correo</th><th>Alta</th><th>Tipo de cuenta</th></tr></thead>
      <tbody data-rows>${users.map((u) => html`
        <tr data-search="${`${u.full_name} ${u.email}`.toLowerCase()}">
          <td>${u.full_name}${u.id === me.id ? html` <span class="tag">tú</span>` : ''}</td>
          <td>${u.email}</td><td>${fmtDate(u.created_at)}</td>
          <td><select data-role="${u.id}" style="width:auto" ${u.id === me.id ? html`disabled title="No puedes cambiar tu propio rol"` : ''} aria-label="Rol de ${u.full_name}">
            ${Object.entries(ACCOUNT_ROLES).map(([k, r]) => html`<option value="${k}" ${u.role === k ? html`selected` : ''}>${r.label}</option>`)}
          </select></td></tr>`)}
      </tbody></table></div>
    <div class="card" style="margin-top:1rem"><h3>¿Qué puede cada tipo?</h3>
      <ul>${Object.values(ACCOUNT_ROLES).map((r) => html`<li><strong>${r.label}:</strong> ${r.description}</li>`)}</ul>
      <a href="#/roles">Ver la matriz completa de permisos →</a></div>`);

  el.querySelector('[data-q]').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    el.querySelectorAll('[data-search]').forEach((tr) => { tr.hidden = q && !tr.dataset.search.includes(q); });
  });

  on(el, 'change', '[data-role]', async (_e, sel) => {
    const u = users.find((x) => x.id === sel.dataset.role);
    const next = sel.value;
    if (next === 'admin' && !(await confirmDialog(`¿Dar acceso de Administrador a ${u.full_name}? Podrá gestionar todo, incluidos otros usuarios.`, { okLabel: 'Hacer administrador' }))) {
      sel.value = u.role;
      return;
    }
    try {
      await setUserRole(u.id, next);
      toast(`${u.full_name} ahora es ${ACCOUNT_ROLES[next].label}`, 'ok');
      refresh();
    } catch (err) {
      sel.value = u.role;
      toastError(err);
    }
  });
}

export default {
  id: 'admin-users',
  nav: [{ label: 'Usuarios', path: '/admin/usuarios', order: 40, when: (s) => s.profile?.role === 'admin' }],
  routes: [{ path: '/admin/usuarios', view, auth: true, cap: 'admin.users', title: 'Usuarios' }],
};
