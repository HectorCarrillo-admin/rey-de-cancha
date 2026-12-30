// Módulo: ingreso y registro.

import { html, mount, formToObject } from '../../core/dom.js';
import { navigate } from '../../core/router.js';
import { auth } from '../../data/repo.js';
import { toast, toastError } from '../../core/ui.js';
import { ACCOUNT_ROLES } from '../../core/permissions.js';
import { config } from '../../config.js';
import { setSession } from '../../core/session.js';

const safeNext = (next) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/panel');

function googleButton() {
  if (!config.googleLogin || auth.mode() !== 'supabase') return '';
  return html`<button type="button" class="btn" data-google style="width:100%">Entrar con Google</button>
    <div class="muted small" style="text-align:center">o con tu correo</div>`;
}

function bindGoogle(el) {
  el.querySelector('[data-google]')?.addEventListener('click', async () => {
    try { await auth.signInWithGoogle(); } catch (e) { toastError(e); }
  });
}

async function loginView(el, ctx) {
  const next = safeNext(ctx.query.next);
  const demo = auth.mode() === 'local' ? auth.demoAccounts() : [];

  mount(el, html`
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));align-items:start">
      <div class="card">
        <h1>Ingresar</h1>
        <form class="form" data-login novalidate>
          ${googleButton()}
          <div class="field"><label for="li-email">Correo</label><input id="li-email" name="email" type="email" required autocomplete="email"></div>
          <div class="field"><label for="li-pass">Contraseña</label><input id="li-pass" name="password" type="password" required autocomplete="current-password"></div>
          <button class="btn primary" type="submit">Entrar</button>
          <p class="small muted">¿No tienes cuenta? <a href="#/registro">Regístrate</a></p>
        </form>
      </div>
      ${demo.length ? html`<div class="card">
        <h2>Cuentas de prueba</h2>
        <p class="small muted">Modo demo: entra con un clic como cada tipo de usuario para probar los permisos.</p>
        <div class="stack">${demo.map((a) => html`
          <button class="btn" style="width:100%;justify-content:space-between" data-demo="${a.email}">
            <span style="text-align:left"><strong>${a.full_name}</strong><br><span class="small muted">${a.hint}</span></span>
            <span class="tag role">${ACCOUNT_ROLES[a.role]?.label || a.role}</span>
          </button>`)}</div>
      </div>` : ''}
    </div>`);

  bindGoogle(el);
  el.querySelector('[data-login]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const { email, password } = formToObject(form);
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      setSession(await auth.signIn(email, password));
      toast('Bienvenido', 'ok');
      navigate(next);
    } catch (err) { toastError(err, 'No se pudo entrar'); } finally { btn.disabled = false; }
  });

  el.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', async () => {
    try { setSession(await auth.signIn(b.dataset.demo, 'demo')); navigate(next); } catch (err) { toastError(err); }
  }));
}

async function registerView(el) {
  mount(el, html`
    <div class="card" style="max-width:460px;margin:0 auto">
      <h1>Crear cuenta</h1>
      <p class="muted small">Las cuentas nuevas son de tipo <strong>Organizador</strong>: pueden crear y gestionar sus propios torneos.</p>
      <form class="form" data-register novalidate>
        ${googleButton()}
        <div class="field"><label for="rg-name">Nombre</label><input id="rg-name" name="full_name" required maxlength="60" autocomplete="name"></div>
        <div class="field"><label for="rg-email">Correo</label><input id="rg-email" name="email" type="email" required autocomplete="email"></div>
        <div class="field"><label for="rg-pass">Contraseña</label><input id="rg-pass" name="password" type="password" required minlength="6" autocomplete="new-password"><span class="hint">Mínimo 6 caracteres</span></div>
        <button class="btn primary" type="submit">Crear cuenta</button>
        <p class="small muted">¿Ya tienes cuenta? <a href="#/ingresar">Ingresa</a></p>
      </form>
    </div>`);

  bindGoogle(el);
  el.querySelector('[data-register]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const v = formToObject(form);
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const res = await auth.signUp(v.email, v.password, v.full_name);
      if (res?.pendingConfirmation) {
        mount(el, html`<div class="card" style="max-width:460px;margin:0 auto"><h2>Revisa tu correo</h2>
          <p>Te enviamos un enlace a <strong>${v.email}</strong> para confirmar la cuenta. Después podrás ingresar.</p>
          <a class="btn" href="#/ingresar">Ir a ingresar</a></div>`);
        return;
      }
      setSession(res);
      toast('Cuenta creada', 'ok');
      navigate('/panel');
    } catch (err) { toastError(err, 'No se pudo registrar'); } finally { btn.disabled = false; }
  });
}

export default {
  id: 'auth',
  routes: [
    { path: '/ingresar', view: loginView, guestOnly: true, title: 'Ingresar' },
    { path: '/registro', view: registerView, guestOnly: true, title: 'Crear cuenta' },
  ],
};
