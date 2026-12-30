// Repositorio de dominio: la ÚNICA API de datos que usan los módulos.
// Si mañana cambias de Supabase a otra base, solo cambia el adaptador, no los módulos.
// Tras cada escritura emite 'data:changed' para que otras vistas se actualicen.

import { db } from './index.js';
import { getSession } from '../core/session.js';
import { emit } from '../core/events.js';
import { setServerOffset } from '../core/time.js';
import { defaultPhases, blankPhase, sortPhases } from '../lib/phases.js';

const changed = (table, tournament_id) => emit('data:changed', { table, tournament_id });
const uid = () => {
  const id = getSession().user?.id;
  if (!id) throw new Error('Necesitas iniciar sesión');
  return id;
};

// ---------------- Autenticación ----------------
export const auth = {
  mode: () => db().mode,
  current: () => db().currentSession(),
  onChange: (cb) => db().onAuthChange(cb),
  signIn: (email, password) => db().signIn(email, password),
  signUp: (email, password, fullName) => db().signUp(email, password, fullName),
  signInWithGoogle: () => db().signInWithGoogle(),
  signOut: () => db().signOut(),
  demoAccounts: () => db().demoAccounts?.() || [],
  resetDemo: () => db().resetDemo?.(),
};

// ---------------- Torneos ----------------
export function listPublicTournaments() {
  return db().list('tournaments', { eq: { is_public: true }, order: ['created_at', false] });
}

/** Torneos donde el usuario participa: dueño, staff o delegado de algún equipo. */
export async function listMyTournaments() {
  const me = uid();
  const [owned, staffRows, delegateTeams] = await Promise.all([
    db().list('tournaments', { eq: { owner_id: me }, order: ['created_at', false] }),
    db().list('tournament_staff', { eq: { user_id: me } }),
    db().list('teams', { eq: { delegate_id: me } }),
  ]);
  const staffIds = staffRows.map((s) => s.tournament_id).filter((id) => !owned.some((t) => t.id === id));
  const staffTournaments = await db().list('tournaments', { in: { id: staffIds } });
  const delegateTIds = [...new Set(delegateTeams.map((t) => t.tournament_id))];
  const delegateTournaments = await db().list('tournaments', { in: { id: delegateTIds } });
  return {
    owned,
    staff: staffTournaments.map((t) => ({ ...t, myRole: staffRows.find((s) => s.tournament_id === t.id)?.role })),
    delegateTeams: delegateTeams.map((tm) => ({ ...tm, tournament: delegateTournaments.find((t) => t.id === tm.tournament_id) })),
  };
}

/** Todo lo necesario para mostrar un torneo, en una sola llamada. */
export async function getTournamentBundle(id) {
  const tournament = await db().get('tournaments', id);
  if (!tournament) return null;
  const q = { eq: { tournament_id: id } };
  const [phases, league, teams, players, matches, events, staff] = await Promise.all([
    db().list('phases', { ...q, order: ['position', true] }),
    tournament.league_id ? db().get('leagues', tournament.league_id) : null,
    db().list('teams', { ...q, order: ['name', true] }),
    db().list('players', { ...q, order: ['number', true] }),
    db().list('matches', { ...q, order: ['round', true] }),
    db().list('match_events', q),
    getSession().user ? db().list('tournament_staff', q) : Promise.resolve([]),
  ]);
  const peopleIds = [...new Set([tournament.owner_id, ...staff.map((s) => s.user_id), ...teams.map((t) => t.delegate_id).filter(Boolean)])];
  const people = await db().rpc('people_names', { p_ids: peopleIds });
  return { tournament, league, phases, teams, players, matches, events, staff, people };
}

/**
 * Crea un torneo con sus fases iniciales.
 * @param {object} opts  { phaseOptions } opciones del formato elegido;
 *                       { base, copyTeams, copyPlayers } para una nueva edición a partir de otra.
 */
export async function createTournament(data, { phaseOptions = {}, base = null, copyTeams = false, copyPlayers = false } = {}) {
  const row = await db().insert('tournaments', { ...data, owner_id: uid() });
  const src = base ? await getTournamentBundle(base) : null;
  const phases = src ? sortPhases(src.phases).map(blankPhase) : defaultPhases(data.format, phaseOptions);
  if (phases.length) await db().insert('phases', phases.map((p) => ({ ...p, tournament_id: row.id })));
  if (src && copyTeams && src.teams.length) {
    const ids = new Map(src.teams.map((t) => [t.id, crypto.randomUUID()]));
    await db().insert('teams', src.teams.map(({ id, club_id, name, short_name, color, logo }) => ({
      id: ids.get(id), tournament_id: row.id, club_id, name, short_name, color, logo,
    })));
    const squad = copyPlayers ? src.players.filter((p) => p.active) : [];
    // El vínculo con el deportista solo vale dentro de la misma liga.
    const sameLeague = !!row.league_id && row.league_id === src.tournament.league_id;
    if (squad.length) {
      await db().insert('players', squad.map((p) => ({
        ...playerCopy(p, sameLeague), tournament_id: row.id, team_id: ids.get(p.team_id),
      })));
    }
  }
  changed('tournaments', row.id);
  return row;
}

export async function updateTournament(id, patch) {
  const row = await db().update('tournaments', id, patch);
  changed('tournaments', id);
  return row;
}

export async function deleteTournament(id) {
  await db().remove('tournaments', id);
  changed('tournaments', id);
}

const playerCopy = (p, keepAthlete) => ({
  full_name: p.full_name, number: p.number, position: p.position, active: true,
  athlete_id: keepAthlete ? p.athlete_id : null,
});

// ---------------- Fases ----------------
export async function savePhase(phase) {
  const { id, ...data } = phase;
  const row = id ? await db().update('phases', id, data) : await db().insert('phases', data);
  changed('phases', row.tournament_id);
  return row;
}

export async function deletePhase(phase) {
  await db().remove('phases', phase.id);
  changed('phases', phase.tournament_id);
}

/** Intercambia dos fechas de una fase: sus partidos y sus nombres. */
export async function swapRounds(phase, matches, a, b) {
  for (const m of matches.filter((x) => x.phase_id === phase.id && (x.round === a || x.round === b))) {
    await db().update('matches', m.id, { round: m.round === a ? b : a });
  }
  const rounds = { ...(phase.settings.rounds || {}) };
  const [na, nb] = [rounds[a], rounds[b]];
  delete rounds[a]; delete rounds[b];
  if (nb !== undefined) rounds[a] = nb;
  if (na !== undefined) rounds[b] = na;
  return savePhase({ id: phase.id, settings: { ...phase.settings, rounds } });
}

// ---------------- Ligas ----------------
export const listPublicLeagues = () => db().list('leagues', { eq: { is_public: true }, order: ['name', true] });
export const listMyLeagues = () => db().list('leagues', { eq: { owner_id: uid() }, order: ['name', true] });
export const getLeague = (id) => db().get('leagues', id);
export const getLeagueBySlug = async (slug) => (await db().list('leagues', { eq: { slug } }))[0] || null;
export const isSlugFree = (slug) => db().rpc('league_slug_available', { p_slug: slug });

/** Ediciones de la liga que esta persona puede ver, de la más nueva a la más antigua. */
export async function listEditions(leagueId) {
  const rows = await db().list('tournaments', { eq: { league_id: leagueId } });
  const key = (t) => t.start_date || t.created_at;
  return rows.sort((a, b) => String(key(b)).localeCompare(String(key(a))));
}

export async function saveLeague({ id, ...data }) {
  const row = id ? await db().update('leagues', id, data) : await db().insert('leagues', { ...data, owner_id: uid() });
  changed('leagues');
  return row;
}

export async function deleteLeague(id) {
  await db().remove('leagues', id);
  changed('leagues');
}

export const uploadImage = (blob) => db().uploadImage(blob);

// ---------------- Equipos reutilizables ----------------
export const listMyClubs = () => db().list('clubs', { eq: { owner_id: uid() }, order: ['name', true] });

/** Inscripciones de un equipo reutilizable, con su torneo. */
export async function listClubTeams(clubIds) {
  const teams = await db().list('teams', { in: { club_id: clubIds } });
  const tournaments = await db().list('tournaments', { in: { id: [...new Set(teams.map((t) => t.tournament_id))] } });
  return teams.map((t) => ({ ...t, tournament: tournaments.find((x) => x.id === t.tournament_id) })).filter((t) => t.tournament);
}

/** Guarda el equipo. Con `propagate`, actualiza también sus torneos sin finalizar. */
export async function saveClub({ id, ...data }, { propagate = false } = {}) {
  const row = id ? await db().update('clubs', id, data) : await db().insert('clubs', { ...data, owner_id: uid() });
  if (id && propagate) {
    const { name, short_name, color, logo } = row;
    for (const t of await listClubTeams([id])) {
      if (t.tournament.status !== 'finished') await db().update('teams', t.id, { name, short_name, color, logo });
    }
  }
  changed('clubs');
  return row;
}

export async function deleteClub(id) {
  await db().remove('clubs', id);
  changed('clubs');
}

/** Inscribe un equipo reutilizable. `fromTeam` trae la plantilla de una inscripción anterior. */
export async function enrollClub(tournament, club, fromTeam = null) {
  const { id: club_id, name, short_name, color, logo } = club;
  const team = await db().insert('teams', { tournament_id: tournament.id, club_id, name, short_name, color, logo });
  if (fromTeam) {
    const squad = (await db().list('players', { eq: { team_id: fromTeam.id } })).filter((p) => p.active);
    const sameLeague = !!tournament.league_id && tournament.league_id === fromTeam.tournament.league_id;
    const taken = new Set((await db().list('players', { eq: { tournament_id: tournament.id } })).map((p) => p.athlete_id).filter(Boolean));
    if (squad.length) {
      await db().insert('players', squad.map((p) => ({
        ...playerCopy(p, sameLeague && !taken.has(p.athlete_id)), tournament_id: tournament.id, team_id: team.id,
      })));
    }
  }
  changed('teams', tournament.id);
  return team;
}

// ---------------- Deportistas de la liga ----------------
// `athletes` y `athlete_private` solo los lee quien gestiona la liga.
export async function listAthletes(leagueId) {
  const q = { eq: { league_id: leagueId } };
  const [rows, priv] = await Promise.all([
    db().list('athletes', { ...q, order: ['full_name', true] }),
    db().list('athlete_private', q),
  ]);
  const byId = new Map(priv.map((p) => [p.id, p]));
  return rows.map((a) => ({ ...a, private: byId.get(a.id) || null }));
}

/** Guarda los datos públicos y privados. Si el documento está repetido, no deja el registro a medias. */
export async function saveAthlete(current, league_id, data, priv) {
  if (current) {
    if (current.private) await db().update('athlete_private', current.id, priv);
    else await db().insert('athlete_private', { ...priv, id: current.id, league_id });
    return db().update('athletes', current.id, data);
  }
  const row = await db().insert('athletes', { ...data, league_id });
  try {
    await db().insert('athlete_private', { ...priv, id: row.id, league_id });
  } catch (err) {
    await db().remove('athletes', row.id);
    throw err;
  }
  return row;
}

export const deleteAthlete = (id) => db().remove('athletes', id);

/** Crea deportistas a partir de jugadores ya inscritos, o los vincula a uno existente. */
export async function linkPlayersToLeague(league_id, tournamentId, links) {
  for (const { player, athlete_id } of links) {
    const id = athlete_id
      || (await db().insert('athletes', { league_id, full_name: player.full_name, position: player.position })).id;
    await db().update('players', player.id, { athlete_id: id });
  }
  changed('players', tournamentId);
}

/** Equipos y torneos por los que pasó un deportista. */
export async function athleteHistory(athleteId) {
  const rows = await db().list('players', { eq: { athlete_id: athleteId } });
  const [teams, tournaments, events] = await Promise.all([
    db().list('teams', { in: { id: rows.map((r) => r.team_id) } }),
    db().list('tournaments', { in: { id: rows.map((r) => r.tournament_id) } }),
    db().list('match_events', { in: { player_id: rows.map((r) => r.id) } }),
  ]);
  return rows.map((r) => ({
    player: r, team: teams.find((t) => t.id === r.team_id), tournament: tournaments.find((t) => t.id === r.tournament_id),
    events: events.filter((e) => e.player_id === r.id),
  }));
}

// ---------------- Equipos ----------------
export async function saveTeam(team) {
  const { id, ...data } = team;
  const row = id ? await db().update('teams', id, data) : await db().insert('teams', data);
  changed('teams', row.tournament_id);
  return row;
}

export async function deleteTeam(team) {
  await db().remove('teams', team.id);
  changed('teams', team.tournament_id);
}

export async function getTeam(id) {
  return db().get('teams', id);
}

// ---------------- Jugadores ----------------
export async function savePlayer(player) {
  const { id, ...data } = player;
  const row = id ? await db().update('players', id, data) : await db().insert('players', data);
  changed('players', row.tournament_id);
  return row;
}

export async function savePlayers(rows) {
  if (!rows.length) return [];
  const out = await db().insert('players', rows);
  changed('players', rows[0].tournament_id);
  return out;
}

export async function deletePlayer(player) {
  await db().remove('players', player.id);
  changed('players', player.tournament_id);
}

export const listTournamentPlayers = (tournamentId) => db().list('players', { eq: { tournament_id: tournamentId } });

export function listTeamPlayers(teamId) {
  return db().list('players', { eq: { team_id: teamId }, order: ['number', true] });
}

// ---------------- Partidos ----------------
/** Borra los partidos de una fase y crea los nuevos (regenerar fixture). `where` limita qué se borra. */
export async function replaceMatches(tournamentId, phaseId, rows, where = {}) {
  await db().removeWhere('matches', { tournament_id: tournamentId, phase_id: phaseId, ...where });
  const out = await db().insert('matches', rows);
  changed('matches', tournamentId);
  return out;
}

export async function addMatches(tournamentId, rows) {
  const out = await db().insert('matches', rows);
  changed('matches', tournamentId);
  return out;
}

export async function updateMatch(match, patch) {
  const row = await db().update('matches', match.id, patch);
  changed('matches', match.tournament_id);
  return row;
}

export async function deleteMatch(match) {
  await db().remove('matches', match.id);
  changed('matches', match.tournament_id);
}

/** Guarda marcador + eventos del partido (reemplaza los eventos anteriores). */
export async function saveResult(match, patch, events) {
  const row = await db().update('matches', match.id, patch);
  await db().removeWhere('match_events', { match_id: match.id });
  if (events.length) {
    await db().insert('match_events', events.map((e) => ({ ...e, match_id: match.id, tournament_id: match.tournament_id })));
  }
  changed('matches', match.tournament_id);
  return row;
}

export function listMatchEvents(matchId) {
  return db().list('match_events', { eq: { match_id: matchId } });
}

export function getMatch(id) {
  return db().get('matches', id);
}

// ---------------- Partidos en vivo y tiempo real ----------------
/**
 * Ajusta el reloj local a la hora del servidor.
 * Toma varias muestras y se queda con la de menor latencia (la más precisa):
 * el error máximo es la mitad de ese tiempo de ida y vuelta.
 */
export async function syncServerTime(samples = 5) {
  const adapter = db();
  if (!adapter.serverOffset) return;
  let best = null;
  for (let i = 0; i < samples; i++) {
    try {
      const t0 = performance.now();
      const offset = await adapter.serverOffset();
      const rtt = performance.now() - t0;
      if (!best || rtt < best.rtt) best = { offset, rtt };
    } catch (e) {
      if (i === samples - 1 && !best) console.warn('No se pudo leer la hora del servidor', e);
    }
  }
  if (best) setServerOffset(best.offset, Math.round(best.rtt));
}

let syncStarted = false;
/** Resincroniza cada 5 minutos y al volver a la pestaña o recuperar la conexión. */
export function keepServerTimeSynced() {
  if (syncStarted) return;
  syncStarted = true;
  syncServerTime();
  setInterval(() => syncServerTime(3), 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncServerTime(3); });
  window.addEventListener('online', () => syncServerTime(3));
}

// Suscripciones: devuelven una función para cancelarlas (úsala con ctx.onCleanup).
export const watchMatch = (id, cb) => db().subscribe('matches', { column: 'id', value: id }, cb);
export const watchTournamentMatches = (tid, cb) => db().subscribe('matches', { column: 'tournament_id', value: tid }, cb);
export const watchAllMatches = (cb) => db().subscribe('matches', null, cb);

/** Partidos en vivo de todos los torneos que el visitante puede ver. */
export async function listLiveMatches() {
  const matches = await db().list('matches', { eq: { status: 'live' } });
  const teamIds = [...new Set(matches.flatMap((m) => [m.home_team_id, m.away_team_id]).filter(Boolean))];
  const tIds = [...new Set(matches.map((m) => m.tournament_id))];
  const [teams, tournaments] = await Promise.all([
    db().list('teams', { in: { id: teamIds } }),
    db().list('tournaments', { in: { id: tIds } }),
  ]);
  return { matches, teams, tournaments };
}

/** Cambia datos del partido que no son el reloj (marcador corregido, estado). */
export async function updateLive(match, patch) {
  const row = await db().update('matches', match.id, patch);
  changed('matches', match.tournament_id);
  return row;
}

/**
 * Guarda un nuevo estado del reloj solo si nadie lo cambió mientras tanto
 * (compara la versión `rev`). Si otro dispositivo se adelantó, lanza un error
 * con `conflict = true` y la fila actual en `fresh`, en vez de pisar su cambio.
 */
export async function saveLiveClock(match, clock, extra = {}) {
  const expected = match.clock?.rev ?? null;
  const row = await db().updateIf('matches', match.id, { ...extra, clock }, { 'clock->>rev': expected });
  if (!row) {
    const fresh = await db().get('matches', match.id);
    if (fresh && (fresh.clock?.rev ?? null) !== expected) {
      const err = new Error('Otro dispositivo cambió el reloj justo antes. Ya ves el estado actual: repite la acción si hace falta.');
      err.conflict = true;
      err.fresh = fresh;
      throw err;
    }
    throw new Error('No tienes permiso para esta acción');
  }
  changed('matches', match.tournament_id);
  return row;
}

/** Suma al marcador en el servidor, de forma atómica (dos mesas a la vez no pierden goles). */
async function bumpScore(match, dh, da) {
  const res = await db().rpc('live_bump_score', { p_match: match.id, p_home: dh, p_away: da });
  const row = Array.isArray(res) ? res[0] : res;
  if (!row?.id) throw new Error('No tienes permiso para esta acción');
  return row;
}

/** Registra un evento desde la mesa y suma su aporte al marcador. */
export async function addLiveEvent(match, ev, [dh, da]) {
  const event = await db().insert('match_events', { ...ev, match_id: match.id, tournament_id: match.tournament_id });
  // También con aporte 0 (tarjetas): la actualización avisa a los visitantes del nuevo evento.
  const row = await bumpScore(match, dh, da);
  changed('matches', match.tournament_id);
  return { event, match: row };
}

/** Deshace un evento de la mesa y descuenta su aporte. */
export async function removeLiveEvent(match, eventId, [dh, da]) {
  await db().remove('match_events', eventId);
  const row = await bumpScore(match, -dh, -da);
  changed('matches', match.tournament_id);
  return row;
}

// ---------------- Staff y delegados ----------------
export async function findUserByEmail(email) {
  const rows = await db().rpc('find_user_by_email', { p_email: email });
  const user = Array.isArray(rows) ? rows[0] : rows;
  if (!user?.id) throw new Error('No hay ninguna cuenta con ese correo. La persona debe registrarse primero.');
  return user;
}

export async function addStaff(tournament, email, role) {
  const user = await findUserByEmail(email);
  if (user.id === tournament.owner_id) throw new Error('Esa cuenta ya es la dueña del torneo');
  await db().removeWhere('tournament_staff', { tournament_id: tournament.id, user_id: user.id });
  await db().insert('tournament_staff', { tournament_id: tournament.id, user_id: user.id, role });
  changed('tournament_staff', tournament.id);
  return user;
}

export async function removeStaff(tournamentId, userId) {
  await db().removeWhere('tournament_staff', { tournament_id: tournamentId, user_id: userId });
  changed('tournament_staff', tournamentId);
}

export async function setDelegate(team, email) {
  const delegate_id = email ? (await findUserByEmail(email)).id : null;
  return saveTeam({ id: team.id, tournament_id: team.tournament_id, delegate_id });
}

// ---------------- Cuentas ----------------
export function adminListUsers() {
  return db().rpc('admin_list_users');
}

export async function setUserRole(userId, role) {
  const row = await db().update('profiles', userId, { role });
  changed('profiles');
  return row;
}

export async function updateMyName(fullName) {
  const row = await db().update('profiles', uid(), { full_name: fullName });
  changed('profiles');
  return row;
}
