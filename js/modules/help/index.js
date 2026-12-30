// Módulo: ayuda — tipos de cuenta y matriz de permisos.

import { html, mount } from '../../core/dom.js';
import { ACCOUNT_ROLES, TOURNAMENT_ROLES, PERMISSION_MATRIX } from '../../core/permissions.js';
import { listSports } from '../../sports/index.js';

const COLUMNS = [
  ['visitante', 'Visitante'],
  ['user', 'Usuario'],
  ['organizer', 'Organizador'],
  ['owner', 'Dueño'],
  ['collaborator', 'Colaborador'],
  ['scorer', 'Anotador'],
  ['delegate', 'Delegado'],
  ['admin', 'Admin'],
];

// Un organizador es dueño de lo que crea: lo que puede el dueño, lo puede el organizador en sus torneos.
function allowed(row, col) {
  if (row.who.includes(col)) return true;
  if (col === 'organizer' && row.who.includes('owner')) return 'own';
  return false;
}

function view(el) {
  mount(el, html`
    <h1>Roles y permisos</h1>
    <p class="muted">Hay dos niveles: el <strong>tipo de cuenta</strong> (global) y el <strong>rol dentro de cada torneo</strong>.
      Cualquier persona, incluso sin cuenta, puede ver los torneos públicos.</p>

    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))">
      <div class="card"><h3>Tipos de cuenta</h3>
        <ul>${Object.values(ACCOUNT_ROLES).map((r) => html`<li><strong>${r.label}:</strong> ${r.description}</li>`)}</ul></div>
      <div class="card"><h3>Roles dentro de un torneo</h3>
        <ul>${Object.values(TOURNAMENT_ROLES).map((r) => html`<li><strong>${r.label}:</strong> ${r.description}</li>`)}</ul></div>
    </div>

    <h2 style="margin-top:2rem">Matriz de permisos</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Acción</th>${COLUMNS.map(([, l]) => html`<th class="num">${l}</th>`)}</tr></thead>
      <tbody>${PERMISSION_MATRIX.map((row) => html`<tr><td>${row.action}</td>${COLUMNS.map(([c]) => {
        const a = allowed(row, c);
        return html`<td class="num">${a === true ? '✅' : a === 'own' ? html`<span title="Solo en sus propios torneos">✅*</span>` : html`<span class="muted">—</span>`}</td>`;
      })}</tr>`)}</tbody></table></div>
    <p class="small muted">* Solo en los torneos que creó. Estas reglas también se aplican en la base de datos (políticas RLS), no solo en la interfaz.</p>

    <h2 style="margin-top:2rem">Deportes disponibles</h2>
    <div class="grid">${listSports().map((s) => html`<div class="card">
      <h3>${s.icon} ${s.name}</h3>
      <div class="small">Puntos: victoria ${s.defaults.points.win}${s.allowDraw ? ` · empate ${s.defaults.points.draw}` : ''} · derrota ${s.defaults.points.loss}</div>
      <div class="small">Desempate: ${s.tiebreakers.join(' → ').toUpperCase()}</div>
      <div class="small muted">Eventos: ${s.events.map((e) => e.label).join(', ')}</div></div>`)}</div>`);
}

export default {
  id: 'help',
  nav: [{ label: 'Roles', path: '/roles', order: 90 }],
  routes: [{ path: '/roles', view, title: 'Roles y permisos' }],
};
