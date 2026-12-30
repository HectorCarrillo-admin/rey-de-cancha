// Datos de un equipo: los usan «Mis equipos» y la pestaña Equipos del torneo.

import { html } from '../core/dom.js';
import { imageField } from './media.js';

export const PALETTE = ['#0f5132', '#1d4ed8', '#b42318', '#7c3aed', '#b54708', '#0e7490', '#be185d', '#3f3f46', '#15803d', '#a16207'];

/** `full` añade ciudad y entrenador, que solo guarda el equipo reutilizable. */
export function teamFields(team, { full = false } = {}) {
  return html`<div class="form-grid">
    <div class="field" style="grid-column:1/-1"><label for="tm-name">Nombre *</label>
      <input id="tm-name" name="name" required maxlength="80" value="${team.name || ''}"></div>
    <div class="field"><label for="tm-short">Abreviatura</label>
      <input id="tm-short" name="short_name" maxlength="5" value="${team.short_name || ''}" placeholder="HAL"></div>
    <div class="field"><label for="tm-color">Color</label>
      <input id="tm-color" name="color" type="color" value="${team.color || PALETTE[0]}" style="height:42px;padding:.2rem"></div>
    ${full ? html`
    <div class="field"><label for="tm-city">Ciudad</label><input id="tm-city" name="city" maxlength="80" value="${team.city || ''}"></div>
    <div class="field"><label for="tm-coach">Entrenador</label><input id="tm-coach" name="coach" maxlength="80" value="${team.coach || ''}"></div>` : ''}
  </div>
  <div style="margin-top:.8rem">${imageField('logo', team.logo, 'Escudo')}</div>`;
}
