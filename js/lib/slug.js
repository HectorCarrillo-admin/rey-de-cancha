// Dirección propia de una liga: letras minúsculas sin tilde, números y guiones.
// La misma regla está en supabase/schema.sql (leagues_slug_check).

export const SLUG_RE = /^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$/;

export function slugify(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '');
}
