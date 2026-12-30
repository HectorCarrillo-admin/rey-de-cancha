// Componentes de interfaz compartidos: avisos, modales y confirmaciones.

import { html, mount, formToObject } from './dom.js';

export function toast(message, type = 'info', ms = 3500) {
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = message;
  box.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/** Muestra el error de una operación como aviso y lo deja en consola. */
export function toastError(err, prefix = 'Error') {
  console.error(err);
  toast(`${prefix}: ${err?.message || err}`, 'error', 6000);
}

/**
 * Abre un modal. `body` es un fragmento html.
 * Si `onSubmit` existe, el cuerpo se envuelve en un <form>; el modal se cierra
 * cuando onSubmit(datos, form) termina sin lanzar error.
 * Devuelve una promesa que se resuelve al cerrar (con el resultado de onSubmit o null).
 */
export function openModal({ title, body, submitLabel = 'Guardar', onSubmit, onOpen, danger = false }) {
  const dlg = document.getElementById('modal');
  return new Promise((resolve) => {
    mount(dlg, html`
      <form method="dialog" class="modal-form" novalidate>
        <div class="modal-head">
          <h3>${title}</h3>
          <button type="button" class="btn ghost sm" data-close aria-label="Cerrar">✕</button>
        </div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">
          <button type="button" class="btn" data-close>${onSubmit ? 'Cancelar' : 'Cerrar'}</button>
          ${onSubmit ? html`<button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${submitLabel}</button>` : ''}
        </div>
      </form>`);

    const form = dlg.querySelector('form');
    let result = null;
    let done = false;
    // Se resuelve al cerrar desde el código o con Esc. No depende solo del evento
    // 'close', que algunos navegadores retrasan en pestañas en segundo plano.
    const finish = () => { if (!done) { done = true; resolve(result); } };
    const close = () => { if (dlg.open) dlg.close(); finish(); };

    dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    dlg.addEventListener('close', finish, { once: true });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit) return close();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        result = (await onSubmit(formToObject(form), form)) ?? true;
        close();
      } catch (err) {
        toastError(err, 'No se pudo guardar');
      } finally {
        btn.disabled = false;
      }
    });

    dlg.showModal();
    try { onOpen?.(form, close); } catch (err) { console.error(err); }
    form.querySelector('input, select, textarea')?.focus();
  });
}

export async function confirmDialog(message, { title = 'Confirmar', okLabel = 'Confirmar', danger = true } = {}) {
  const res = await openModal({
    title,
    body: html`<p>${message}</p>`,
    submitLabel: okLabel,
    danger,
    onSubmit: () => true,
  });
  return res === true;
}

/** Botón con estado de carga mientras corre `fn`. */
export async function withBusy(button, fn) {
  const prev = button.disabled;
  button.disabled = true;
  try { return await fn(); } finally { button.disabled = prev; }
}
