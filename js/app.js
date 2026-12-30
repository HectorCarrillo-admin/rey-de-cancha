// Arranque de la aplicación.
//
// Arquitectura modular:
//  - core/     router, eventos, sesión, permisos, UI. No conoce ningún módulo.
//  - data/     adaptadores (Supabase / demo) y repo.js, la API de datos.
//  - sports/   una definición por deporte.
//  - lib/      lógica pura (fixture, tablas, estadísticas).
//  - modules/  una carpeta por sección. Un módulo NUNCA importa otro módulo;
//              se comunican por el bus de eventos y por rutas.
//
// Cada módulo se carga por separado: si uno tiene un error, los demás siguen funcionando.

import { initData } from './data/index.js';
import { auth, keepServerTimeSynced } from './data/repo.js';
import { addRoute, setGuard, start, currentPath, navigate } from './core/router.js';
import { getSession, setSession, isLoggedIn } from './core/session.js';
import { can, ACCOUNT_ROLES } from './core/permissions.js';
import { on } from './core/events.js';
import { html, mount } from './core/dom.js';
import { toastError } from './core/ui.js';

// Para agregar una sección: crea js/modules/<nombre>/index.js y añade el nombre aquí.
const MODULES = [
  'home',
  'public-tournament',
  'auth',
  'dashboard',
  'tournament-editor',
  'league-public',
  'league-admin',
  'clubs',
  'tournament-admin',
  'live-console',
  'live-match',
  'team-delegate',
  'admin-users',
  'help',
];

const navItems = [];

async function loadModules() {
  const results = await Promise.allSettled(MODULES.map((name) => import(`./modules/${name}/index.js`)));
  results.forEach((res, i) => {
    const name = MODULES[i];
    if (res.status === 'rejected') {
      console.error(`[módulo ${name}] no se pudo cargar; el resto de la app sigue funcionando.`, res.reason);
      return;
    }
    try {
      const mod = res.value.default;
      for (const r of mod.routes || []) addRoute(r.path, r.view, { ...r, module: mod.id || name });
      for (const n of mod.nav || []) navItems.push(n);
    } catch (err) {
      console.error(`[módulo ${name}] definición inválida`, err);
    }
  });
  navItems.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
}

function guard(route) {
  const { profile } = getSession();
  if (route.auth && !isLoggedIn()) return `/ingresar?next=${encodeURIComponent(currentPath())}`;
  if (route.cap && !can(profile, route.cap)) return 'forbidden';
  if (route.guestOnly && isLoggedIn()) return '/panel';
  return true;
}

function renderNav() {
  const session = getSession();
  const path = currentPath();
  const items = navItems.filter((n) => !n.when || n.when(session));
  mount(document.getElementById('main-nav'), html`${items.map((n) => html`
    <a href="#${n.path}" ${path === n.path || (n.path !== '/' && path.startsWith(n.path)) ? html`aria-current="page"` : ''}>${n.label}</a>`)}`);

  const slot = document.getElementById('session-slot');
  if (session.profile) {
    mount(slot, html`
      <span class="tag role" title="Tipo de cuenta">${ACCOUNT_ROLES[session.profile.role]?.label || session.profile.role}</span>
      <span class="user-name">${session.profile.full_name}</span>
      <button class="btn ghost sm" data-logout>Salir</button>`);
    slot.querySelector('[data-logout]').addEventListener('click', async () => {
      try { await auth.signOut(); navigate('/'); } catch (e) { toastError(e); }
    });
  } else {
    mount(slot, html`<a class="btn accent sm" href="#/ingresar">Ingresar</a>`);
  }
}

function renderModeBanner() {
  const el = document.getElementById('mode-banner');
  if (auth.mode() === 'local') {
    el.hidden = false;
    mount(el, html`Modo demo: los datos se guardan solo en este navegador.
      Configura Supabase en <code>js/config.js</code> para usarlo de verdad.
      <button class="btn ghost sm" data-reset>Restablecer demo</button>`);
    el.querySelector('[data-reset]').addEventListener('click', () => {
      auth.resetDemo();
      navigate('/');
      location.reload();
    });
  }
}

async function boot() {
  const viewEl = document.getElementById('view');
  try {
    await initData();
  } catch (err) {
    mount(viewEl, html`<div class="error-box"><strong>No se pudo conectar con la base de datos.</strong>
      <div class="small">${err.message}</div>
      <p class="small">Revisa <code>supabaseUrl</code> y <code>supabaseAnonKey</code> en js/config.js.</p></div>`);
    console.error(err);
    return;
  }

  try {
    setSession(await auth.current());
  } catch (err) {
    console.error('No se pudo leer la sesión', err);
  }
  auth.onChange((s) => setSession(s));
  keepServerTimeSynced(); // hora del servidor para los cronómetros (no bloquea el arranque)

  await loadModules();
  setGuard(guard);
  on('session:changed', renderNav);
  on('route:changed', renderNav);
  renderModeBanner();
  renderNav();
  start(viewEl);
}

boot();
