// Modelo de permisos. Única fuente de verdad del lado del cliente.
// El servidor (políticas RLS de Supabase en supabase/schema.sql) aplica las mismas reglas;
// el cliente solo las usa para mostrar u ocultar botones.
//
// Dos niveles:
//  1. Rol de cuenta (global): admin, organizer, user.
//  2. Rol dentro de un torneo: owner (creador), collaborator, scorer; y delegate de un equipo.
// Los visitantes sin cuenta solo leen torneos públicos.

export const ACCOUNT_ROLES = {
  admin: {
    label: 'Administrador',
    description: 'Gestiona toda la plataforma: usuarios, roles y cualquier torneo.',
  },
  organizer: {
    label: 'Organizador',
    description: 'Crea torneos propios y gestiona todo dentro de ellos. Rol por defecto al registrarse.',
  },
  user: {
    label: 'Usuario',
    description: 'Cuenta básica. No crea torneos, pero puede ser colaborador, anotador o delegado si lo invitan.',
  },
};

export const TOURNAMENT_ROLES = {
  owner: {
    label: 'Dueño',
    description: 'Creador del torneo. Todo lo del colaborador, más invitar staff y eliminar el torneo.',
  },
  collaborator: {
    label: 'Colaborador',
    description: 'Edita el torneo, equipos, jugadores, fixture y resultados.',
  },
  scorer: {
    label: 'Anotador / Árbitro',
    description: 'Solo registra resultados, goles/puntos y tarjetas de los partidos, también en vivo desde la mesa de control.',
  },
  delegate: {
    label: 'Delegado de equipo',
    description: 'Gestiona la plantilla (jugadores) de su propio equipo.',
  },
};

/** Matriz para la página de ayuda "Roles y permisos". */
export const PERMISSION_MATRIX = [
  { action: 'Ver torneos públicos, tablas y resultados', who: ['visitante', 'user', 'organizer', 'admin'] },
  { action: 'Crear torneos, ligas y equipos reutilizables', who: ['organizer', 'admin'] },
  { action: 'Gestionar la liga y ver datos privados de sus deportistas', who: ['owner', 'admin'] },
  { action: 'Editar datos del torneo, fases y fixture', who: ['owner', 'collaborator', 'admin'] },
  { action: 'Gestionar equipos', who: ['owner', 'collaborator', 'admin'] },
  { action: 'Gestionar jugadores de un equipo', who: ['owner', 'collaborator', 'delegate', 'admin'] },
  { action: 'Registrar resultados y eventos (mesa en vivo)', who: ['owner', 'collaborator', 'scorer', 'admin'] },
  { action: 'Invitar colaboradores / anotadores', who: ['owner', 'admin'] },
  { action: 'Eliminar torneo', who: ['owner', 'admin'] },
  { action: 'Cambiar roles de cuentas', who: ['admin'] },
];

// ---------- Permisos globales (por rol de cuenta) ----------
const CAPABILITIES = {
  'tournament.create': ['admin', 'organizer'],
  'admin.users': ['admin'],
};

export function can(profile, capability) {
  if (!profile) return false;
  return (CAPABILITIES[capability] || []).includes(profile.role);
}

// ---------- Permisos por torneo ----------
// `staff` es la lista de filas de tournament_staff del torneo: { user_id, role }.

const isAdmin = (profile) => profile?.role === 'admin';
const staffRole = (uid, staff = []) => staff.find((s) => s.user_id === uid)?.role || null;

export function tournamentRole(profile, tournament, staff) {
  if (!profile || !tournament) return null;
  if (tournament.owner_id === profile.id) return 'owner';
  return staffRole(profile.id, staff);
}

export function canManageTournament(profile, tournament, staff) {
  if (isAdmin(profile)) return true;
  const r = tournamentRole(profile, tournament, staff);
  return r === 'owner' || r === 'collaborator';
}

export function canScore(profile, tournament, staff) {
  return canManageTournament(profile, tournament, staff)
    || tournamentRole(profile, tournament, staff) === 'scorer';
}

export function canManageStaff(profile, tournament) {
  return isAdmin(profile) || (profile && tournament?.owner_id === profile.id);
}

export const canDeleteTournament = canManageStaff;

export function canManagePlayers(profile, tournament, staff, team) {
  if (canManageTournament(profile, tournament, staff)) return true;
  return !!(profile && team && team.delegate_id === profile.id);
}

// ---------- Ligas y equipos reutilizables ----------
// Los gestiona solo quien los creó (y el administrador).

export const canManageLeague = (profile, league) => isAdmin(profile) || !!(profile && league?.owner_id === profile.id);
export const canManageClub = canManageLeague;

/** ¿Puede ver el panel de gestión de este torneo (en cualquier rol)? */
export function canOpenAdmin(profile, tournament, staff) {
  return canScore(profile, tournament, staff);
}
