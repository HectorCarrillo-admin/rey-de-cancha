// Escudos, portadas y campo de imagen para formularios.

import { html, mount, safeColor } from '../core/dom.js';
import { shrinkImage, safeImageUrl, IMAGE_ACCEPT } from '../core/image.js';
import { uploadImage } from '../data/repo.js';

/** Escudo: imagen si existe; si no, círculo de color con las iniciales. */
export function crest(x, size = '') {
  const url = safeImageUrl(x?.logo);
  if (url) return html`<span class="crest has-img ${size}"><img src="${url}" alt="" loading="lazy"></span>`;
  return html`<span class="crest ${size}" style="background:${safeColor(x?.color, '#0f5132')}">${(x?.short_name || x?.name || '?').slice(0, 3)}</span>`;
}

export function coverImage(url) {
  const u = safeImageUrl(url);
  return u ? html`<div class="cover"><img src="${u}" alt=""></div>` : '';
}

const SIZES = { logo: { maxW: 256, maxH: 256 }, cover: { maxW: 1400, maxH: 700, opaque: true } };

/** Campo de imagen. `kind`: 'logo' o 'cover'. El valor (dirección) viaja en un input oculto. */
export function imageField(name, current, label, kind = 'logo') {
  return html`<div class="field image-field" data-image-field="${name}" data-kind="${kind}">
    <label for="img-${name}">${label}</label>
    <input type="hidden" name="${name}" value="${current || ''}">
    <div class="row"><span class="image-preview ${kind}" data-preview></span>
      <input type="file" id="img-${name}" accept="${IMAGE_ACCEPT}">
      <button type="button" class="btn sm" data-clear>Quitar</button></div>
    <span class="hint">PNG, JPG o WEBP. Se reduce automáticamente.</span></div>`;
}

/**
 * Activa los campos de imagen de un formulario. Devuelve una función que sube lo
 * elegido y completa las direcciones: solo se sube al guardar, no al elegir.
 */
export function bindImageFields(form) {
  const pending = new Map();
  form.querySelectorAll('[data-image-field]').forEach((box) => {
    const name = box.dataset.imageField;
    const hidden = box.querySelector('input[type=hidden]');
    const file = box.querySelector('input[type=file]');
    const preview = box.querySelector('[data-preview]');
    let objectUrl = null;
    const paint = (url) => mount(preview, url ? html`<img src="${url}" alt="Vista previa">` : html`<span class="muted small">Sin imagen</span>`);
    paint(safeImageUrl(hidden.value));
    file.addEventListener('change', () => {
      if (!file.files[0]) return;
      pending.set(name, { file: file.files[0], kind: box.dataset.kind });
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(file.files[0]);
      paint(objectUrl);
    });
    box.querySelector('[data-clear]').addEventListener('click', () => {
      pending.delete(name); file.value = ''; hidden.value = ''; paint('');
    });
  });
  return async (values) => {
    const out = { ...values };
    for (const [name, { file, kind }] of pending) {
      out[name] = await uploadImage(await shrinkImage(file, SIZES[kind]));
    }
    return out;
  };
}
