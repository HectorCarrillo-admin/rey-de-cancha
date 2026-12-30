// Ayudantes del registro de deportistas. Funciones puras.

/** Años cumplidos hoy, o null. `birth` es AAAA-MM-DD. */
export function ageFrom(birth, today = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birth || '');
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const passed = today.getMonth() + 1 > mo || (today.getMonth() + 1 === mo && today.getDate() >= d);
  const age = today.getFullYear() - y - (passed ? 0 : 1);
  return age >= 0 && age < 120 ? age : null;
}

/** Sin puntos, espacios ni guiones, para que un mismo documento no se registre dos veces. */
export const normalizeDoc = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const sameName = (a, b) => {
  const n = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
};
