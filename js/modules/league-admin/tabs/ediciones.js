// Pestaña Ediciones: torneos de la liga y creación de una nueva a partir de otra.

import { html, mount } from '../../../core/dom.js';
import { tournamentCard } from '../../../components/views.js';

export default {
  render(el, { league, editions }) {
    mount(el, html`
      <div class="row between" style="margin-bottom:1rem">
        <p class="muted" style="margin:0">${editions.length} ediciones.</p>
        <a class="btn primary" href="#/panel/nuevo?liga=${league.id}">+ Edición desde cero</a>
      </div>
      ${editions.length ? html`<div class="grid">${editions.map((t) => html`<div class="stack" style="gap:.4rem">
        ${tournamentCard(t, `#/panel/t/${t.id}`)}
        <a class="btn sm" href="#/panel/nuevo?base=${t.id}">Nueva edición a partir de esta</a></div>`)}</div>`
        : html`<div class="empty">Crea la primera edición, o abre un torneo tuyo y elige esta liga en <strong>General</strong>.</div>`}`);
  },
};
