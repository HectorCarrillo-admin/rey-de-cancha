// Router por hash (#/ruta), compatible con GitHub Pages sin configurar el servidor.
// Cada vista se ejecuta dentro de un "límite de error": si una vista falla,
// solo esa vista muestra el error y el resto de la app sigue funcionando.

import { html, mount, esc } from './dom.js';
import { emit } from './events.js';

const routes = [];
let outlet = null;
let guard = null;
let renderToken = 0;
let cleanups = [];

/** Ejecuta y vacía las funciones de limpieza de la vista anterior (suscripciones, temporizadores). */
function runCleanups() {
  const list = cleanups;
  cleanups = [];
  for (const fn of list) { try { fn(); } catch (e) { console.error('[limpieza de vista]', e); } }
}

/**
 * Registra una ruta.
 * @param {string} path  p. ej. "/t/:id"
 * @param {(el: HTMLElement, ctx: object) => Promise<void>|void} view
 * @param {object} opts  { module, auth, cap, title }
 */
export function addRoute(path, view, opts = {}) {
  const keys = [];
  const pattern = path
    .replace(/\/$/, '')
    .replace(/:([a-zA-Z_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; });
  routes.push({ path, view, keys, regex: new RegExp(`^${pattern || ''}/?$`), ...opts });
}

/** Función que decide si una ruta puede mostrarse. Devuelve true, o una ruta a la que redirigir, o 'forbidden'. */
export function setGuard(fn) { guard = fn; }

export function navigate(path, { replace = false } = {}) {
  const target = `#${path.startsWith('/') ? path : `/${path}`}`;
  if (replace) history.replaceState(null, '', target);
  else if (location.hash !== target) { location.hash = target; return; }
  render();
}

export function currentPath() {
  return (location.hash.slice(1) || '/').split('?')[0];
}

function parseQuery() {
  const q = location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}

function match(path) {
  for (const r of routes) {
    const m = path.match(r.regex);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { route: r, params };
    }
  }
  return null;
}

/** Muestra un error dentro de `el` sin romper nada más. Exportado para usarlo en pestañas y widgets. */
export function renderError(el, err, where = '') {
  console.error(`[${where || 'vista'}]`, err);
  mount(el, html`
    <div class="error-box" role="alert">
      <strong>No se pudo cargar ${where ? `«${where}»` : 'esta sección'}.</strong>
      <div class="small">${err?.message || String(err)}</div>
      <div class="row" style="margin-top:.6rem">
        <button class="btn sm" data-retry>Reintentar</button>
      </div>
    </div>`);
  el.querySelector('[data-retry]')?.addEventListener('click', () => render());
}

/** Ejecuta `fn(el)` con límite de error propio. */
export async function safeRender(el, fn, where) {
  try {
    await fn(el);
  } catch (err) {
    renderError(el, err, where);
  }
}

async function render() {
  const token = ++renderToken;
  const path = currentPath();
  const found = match(path);
  runCleanups();

  // Cada render usa un contenedor nuevo: los manejadores de la vista anterior desaparecen con él.
  const el = document.createElement('div');
  el.className = 'route-root';
  outlet.replaceChildren(el);
  document.title = 'Rey de Cancha · Gestión de torneos';

  if (!found) {
    mount(el, html`<div class="empty"><h2>Página no encontrada</h2>
      <p>La ruta <code>${path}</code> no existe.</p><a class="btn primary" href="#/">Ir al inicio</a></div>`);
    emit('route:changed', { path, route: null });
    return;
  }

  const { route, params } = found;
  if (guard) {
    const verdict = guard(route, path);
    if (verdict === 'forbidden') {
      mount(el, html`<div class="empty"><h2>Sin permiso</h2>
        <p>Tu tipo de cuenta no puede abrir esta sección.</p><a class="btn" href="#/panel">Volver al panel</a></div>`);
      emit('route:changed', { path, route });
      return;
    }
    if (typeof verdict === 'string') {
      navigate(verdict, { replace: true });
      return;
    }
  }

  if (route.title) document.title = `${route.title} · Rey de Cancha`;
  mount(el, html`<div class="loading">Cargando…</div>`);
  emit('route:changed', { path, route });

  const ctx = {
    params,
    query: parseQuery(),
    path,
    /** true si el usuario ya navegó a otra ruta (para descartar resultados viejos). */
    get stale() { return token !== renderToken; },
    /** Registra algo que debe apagarse al salir de la vista (tiempo real, intervalos…). */
    onCleanup(fn) {
      if (token === renderToken) cleanups.push(fn);
      else { try { fn(); } catch { /* vista ya cerrada */ } }
    },
  };

  try {
    await route.view(el, ctx);
  } catch (err) {
    if (token === renderToken) renderError(el, err, route.module);
  }
  if (token === renderToken) outlet.focus({ preventScroll: true });
}

export function refresh() { render(); }

export function start(outletEl) {
  outlet = outletEl;
  window.addEventListener('hashchange', render);
  render();
}

export { esc };
