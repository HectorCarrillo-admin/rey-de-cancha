// Formulario de datos de una liga: crear y editar.

import { html, formToObject } from '../core/dom.js';
import { listSports } from '../sports/index.js';
import { isSlugFree } from '../data/repo.js';
import { slugify, SLUG_RE } from '../lib/slug.js';
import { imageField, bindImageFields } from './media.js';

export const LEAGUE_KINDS = { amateur: 'Aficionada', professional: 'Profesional' };
export const GENDERS = ['Masculino', 'Femenino', 'Mixto'];
const opt = (v, l, cur) => html`<option value="${v}" ${v === (cur || '') ? html`selected` : ''}>${l}</option>`;

export function leagueFormHtml(l = {}) {
  return html`<form class="form" data-league-form novalidate>
    <div class="form-grid">
      <div class="field" style="grid-column:1/-1"><label for="lf-name">Nombre de la liga *</label>
        <input id="lf-name" name="name" required minlength="2" maxlength="120" value="${l.name || ''}" placeholder="Liga Barrial del Norte"></div>
      <div class="field" style="grid-column:1/-1"><label for="lf-slug">Dirección pública *</label>
        <input id="lf-slug" name="slug" required minlength="3" maxlength="40" value="${l.slug || ''}" autocapitalize="none" spellcheck="false" aria-describedby="lf-slug-hint">
        <span class="hint" id="lf-slug-hint" data-slug-hint aria-live="polite"></span></div>
      <div class="field"><label for="lf-sport">Deporte principal</label><select id="lf-sport" name="sport">${listSports().map((s) => opt(s.id, `${s.icon} ${s.name}`, l.sport || 'futbol'))}</select></div>
      <div class="field"><label for="lf-kind">Tipo</label><select id="lf-kind" name="kind">${Object.entries(LEAGUE_KINDS).map(([k, v]) => opt(k, v, l.kind || 'amateur'))}</select></div>
      <div class="field"><label for="lf-gender">Rama</label><select id="lf-gender" name="gender">${opt('', 'Sin especificar', l.gender)}${GENDERS.map((g) => opt(g, g, l.gender))}</select></div>
      <div class="field"><label for="lf-loc">Ciudad o sede</label><input id="lf-loc" name="location" maxlength="120" value="${l.location || ''}"></div>
    </div>
    <div class="field"><label for="lf-desc">Descripción</label><textarea id="lf-desc" name="description" rows="3" maxlength="2000">${l.description || ''}</textarea></div>
    <div class="form-grid">${imageField('logo', l.logo, 'Logo')}${imageField('cover', l.cover, 'Portada', 'cover')}</div>
    <label class="check"><input type="checkbox" name="is_public" ${l.is_public !== false ? html`checked` : ''}> Liga pública</label>
    <span class="hint small">Si la ocultas, su página deja de verse. Cada edición conserva su propia visibilidad.</span>
    <div class="row"><button class="btn primary" type="submit">Guardar</button></div>
  </form>`;
}

/** Comprueba la dirección mientras se escribe y llama onSubmit(datos). */
export function bindLeagueForm(form, onSubmit, current = {}) {
  const resolveImages = bindImageFields(form);
  const { name, slug } = form.elements;
  const hint = form.querySelector('[data-slug-hint]');
  const root = `${location.host}${location.pathname}#/l/`;
  let touched = !!current.slug;
  let timer = null;
  const say = (text, cls = '') => { hint.textContent = text; hint.className = `hint ${cls}`; };

  const check = () => {
    clearTimeout(timer);
    const v = slug.value;
    slug.setCustomValidity('');
    if (!v) { say('Letras minúsculas, números y guiones.'); return; }
    if (!SLUG_RE.test(v)) { slug.setCustomValidity('Usa de 3 a 40 letras minúsculas, números o guiones'); say('Usa de 3 a 40 letras minúsculas, números o guiones.', 'danger-text'); return; }
    if (v === current.slug) { say(`${root}${v}`); return; }
    say('Comprobando…');
    timer = setTimeout(async () => {
      try {
        const free = await isSlugFree(v);
        if (slug.value !== v) return; // ya escribió otra cosa
        slug.setCustomValidity(free ? '' : 'Esa dirección ya está ocupada');
        say(free ? `Libre: ${root}${v}` : 'Esa dirección ya está ocupada.', free ? 'ok-text' : 'danger-text');
      } catch (e) { console.warn(e); say(`${root}${v}`); } // al guardar se vuelve a comprobar en la base
    }, 350);
  };
  name.addEventListener('input', () => { if (!touched) { slug.value = slugify(name.value); check(); } });
  slug.addEventListener('input', () => { touched = true; slug.value = slug.value.toLowerCase().replace(/\s/g, '-'); check(); });
  check();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try { await onSubmit(formToObject(form), resolveImages); } finally { btn.disabled = false; }
  });
}
