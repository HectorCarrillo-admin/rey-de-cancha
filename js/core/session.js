// Estado de la sesión actual: { user, profile } o null.
// Los módulos lo leen con getSession() y escuchan 'session:changed'.

import { emit } from './events.js';

let current = { user: null, profile: null };

export function getSession() { return current; }
export function getProfile() { return current.profile; }
export function isLoggedIn() { return !!current.user; }

export function setSession(next) {
  current = { user: next?.user ?? null, profile: next?.profile ?? null };
  emit('session:changed', current);
}
