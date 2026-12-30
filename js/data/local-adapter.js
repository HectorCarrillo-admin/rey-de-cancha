// Adaptador "demo": guarda todo en localStorage de este navegador.
// Sirve para probar la app sin Supabase. Replica las reglas de permisos de
// supabase/schema.sql usando core/permissions.js, para que la demo se comporte igual.

import * as P from '../core/permissions.js';
import { buildDemoData } from './demo-seed.js';
import { migrateV2 } from './demo-migrate.js';
import { SLUG_RE } from '../lib/slug.js';

const KEY = 'rey-de-cancha-demo-v3';
const KEY_V2 = 'rey-de-cancha-demo-v2';
const SESSION_KEY = 'rey-de-cancha-demo-session';

const TABLES = ['profiles', 'auth_users', 'leagues', 'clubs', 'athletes', 'athlete_private', 'phases', 'tournaments', 'tournament_staff', 'teams', 'players', 'matches', 'match_events'];

// Valores por defecto, iguales a los DEFAULT del esquema SQL.
const DEFAULTS = {
  profiles: { full_name: '', role: 'organizer' },
  leagues: { name: '', kind: 'amateur', sport: 'futbol', gender: '', location: '', description: '', logo: '', cover: '', is_public: true },
  clubs: { short_name: '', color: '#0f5132', logo: '', city: '', coach: '' },
  athletes: { position: '', status: 'enabled' },
  athlete_private: { doc_type: '', doc_number: '', birth_date: null, gender: '', phone: '', address: '', consent_at: null },
  phases: { kind: 'league', position: 1, settings: {} },
  tournaments: {
    league_id: null, cover: '', entry_fee: '', max_teams: null,
    sport: 'futbol', format: 'league', modality: '', season: '', location: '', start_date: null, end_date: null,
    description: '', prizes: '', rules_text: '', status: 'draft', is_public: true, settings: {},
  },
  tournament_staff: {},
  teams: { short_name: '', color: '#0f5132', logo: '', club_id: null, delegate_id: null },
  players: { athlete_id: null, number: null, position: '', active: true },
  matches: {
    phase_id: null, phase: 'league', group_name: '', round: 1, stage_label: '', bracket_slot: null, home_team_id: null,
    away_team_id: null, home_score: null, away_score: null, status: 'scheduled', scheduled_at: null,
    venue: '', referee: '', extra: {}, clock: {},
  },
  match_events: { team_id: null, player_id: null, minute: null, added_minute: null, value: 1 },
};

const clone = (v) => structuredClone(v);
const wait = () => new Promise((r) => setTimeout(r, 40));
const denied = () => new Error('No tienes permiso para esta acción');

export async function createLocalAdapter() {
  let state = load();
  const authListeners = new Set();

  // ---------- tiempo real entre pestañas (imita Supabase Realtime) ----------
  // Cada escritura avisa por BroadcastChannel a las otras pestañas del navegador,
  // que recargan los datos y avisan a sus suscriptores.
  const subscribers = new Set();
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('rey-de-cancha-demo') : null;
  const dispatch = (changes) => {
    for (const ch of changes) {
      for (const s of subscribers) {
        if (s.table !== ch.table) continue;
        if (s.filter && (ch.row?.[s.filter.column] ?? null) !== s.filter.value) continue;
        if (!canRead(ch.table, ch.row) && ch.type !== 'DELETE') continue;
        try { s.cb({ type: ch.type, row: clone(ch.row) }); } catch (e) { console.error(e); }
      }
    }
  };
  channel?.addEventListener('message', (e) => { state = load(); dispatch(e.data || []); });
  const publish = (changes) => {
    channel?.postMessage(changes);
    setTimeout(() => dispatch(changes), 0); // misma pestaña
  };

  function load() {
    // Borra datos demo de versiones anteriores (ya no se usan).
    for (const old of ['rey-de-cancha-demo-v1', 'marcador-demo-v1']) localStorage.removeItem(old);
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && TABLES.every((t) => Array.isArray(saved[t]))) return saved;
    } catch { /* datos corruptos: se regeneran */ }
    let fresh = null;
    try {
      const old = JSON.parse(localStorage.getItem(KEY_V2));
      if (old?.tournaments && old?.matches) fresh = migrateV2(old);
    } catch (e) { console.warn('No se pudieron convertir los datos demo anteriores', e); }
    fresh ??= buildDemoData();
    localStorage.setItem(KEY, JSON.stringify(fresh));
    localStorage.removeItem(KEY_V2);
    return fresh;
  }
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {
      state = load(); // descarta el cambio que no cupo
      throw new Error('El modo demo se quedó sin espacio en este navegador. Usa menos imágenes o restablece la demo.');
    }
  };

  // ---------- sesión ----------
  const meId = () => localStorage.getItem(SESSION_KEY);
  const me = () => state.profiles.find((p) => p.id === meId()) || null;
  const sessionObj = () => {
    const profile = me();
    if (!profile) return null;
    const au = state.auth_users.find((u) => u.id === profile.id);
    return { user: { id: profile.id, email: au?.email }, profile: clone(profile) };
  };
  const notify = () => authListeners.forEach((cb) => { try { cb(sessionObj()); } catch (e) { console.error(e); } });

  // ---------- ayudantes de permisos ----------
  const T = (id) => state.tournaments.find((t) => t.id === id);
  const staffOf = (tid) => state.tournament_staff.filter((s) => s.tournament_id === tid);
  const team = (id) => state.teams.find((t) => t.id === id);
  const L = (id) => state.leagues.find((l) => l.id === id);

  function canView(tid) {
    const t = T(tid);
    if (!t) return false;
    if (t.is_public) return true;
    const p = me();
    if (!p) return false;
    return P.canScore(p, t, staffOf(tid)) || state.teams.some((tm) => tm.tournament_id === tid && tm.delegate_id === p.id);
  }

  function canRead(table, row) {
    if (table === 'profiles') return !!me() && (row.id === me().id || me().role === 'admin');
    if (table === 'auth_users') return false;
    if (table === 'tournaments') return canView(row.id);
    if (table === 'leagues') return row.is_public || P.canManageLeague(me(), row);
    if (table === 'clubs') return P.canManageClub(me(), row);
    if (table === 'athletes' || table === 'athlete_private') return P.canManageLeague(me(), L(row.league_id));
    if (table === 'tournament_staff') {
      const p = me();
      return !!p && (row.user_id === p.id || P.canScore(p, T(row.tournament_id), staffOf(row.tournament_id)));
    }
    return canView(row.tournament_id);
  }

  function canWrite(table, op, row, before) {
    const p = me();
    if (!p) return false;
    const tid = row.tournament_id;
    switch (table) {
      case 'profiles':
        if (before && before.role !== row.role && p.role !== 'admin') return false;
        return row.id === p.id || p.role === 'admin';
      case 'tournaments':
        // Solo quien gestiona la liga puede poner un torneo dentro de ella.
        if (op !== 'delete' && row.league_id && row.league_id !== before?.league_id && !P.canManageLeague(p, L(row.league_id))) return false;
        if (op === 'insert') return P.can(p, 'tournament.create') && row.owner_id === p.id;
        if (op === 'delete') return P.canDeleteTournament(p, before);
        if (before.owner_id !== row.owner_id && p.role !== 'admin') return false;
        return P.canManageTournament(p, before, staffOf(before.id));
      case 'leagues':
      case 'clubs':
        if (op === 'insert') return P.can(p, 'tournament.create') && row.owner_id === p.id;
        if (before.owner_id !== row.owner_id && p.role !== 'admin') return false;
        return P.canManageLeague(p, before);
      case 'athletes':
      case 'athlete_private':
        if (before && before.league_id !== row.league_id) return false;
        return P.canManageLeague(p, L(row.league_id));
      case 'phases':
        return P.canManageTournament(p, T(tid), staffOf(tid));
      case 'tournament_staff':
        if (op === 'delete' && before.user_id === p.id) return true;
        return P.canManageStaff(p, T(tid));
      case 'teams':
        return P.canManageTournament(p, T(tid), staffOf(tid));
      case 'players': {
        const tm = team(row.team_id);
        if (!tm || tm.tournament_id !== tid) return false;
        const okNew = P.canManagePlayers(p, T(tid), staffOf(tid), tm);
        const okOld = before ? P.canManagePlayers(p, T(tid), staffOf(tid), team(before.team_id)) : true;
        return okNew && okOld;
      }
      case 'matches':
        if (op === 'update') {
          if (P.canManageTournament(p, T(tid), staffOf(tid))) return true;
          // El anotador solo cambia marcador, estado y reloj.
          const fixed = ({ home_score, away_score, status, extra, clock, ...rest }) => JSON.stringify(Object.entries(rest).sort());
          return P.canScore(p, T(tid), staffOf(tid)) && fixed(before) === fixed(row);
        }
        return P.canManageTournament(p, T(tid), staffOf(tid));
      case 'match_events':
        return P.canScore(p, T(tid), staffOf(tid));
      default:
        return false;
    }
  }

  // ---------- reglas de integridad (iguales a los índices y disparadores SQL) ----------
  function validate(table, row) {
    const clash = (pred) => state[table].some((r) => r.id !== row.id && pred(r));
    if (table === 'leagues') {
      if (!SLUG_RE.test(row.slug || '')) throw new Error('La dirección debe tener de 3 a 40 letras minúsculas, números o guiones');
      if (clash((r) => r.slug === row.slug)) throw new Error('Esa dirección ya está ocupada');
    }
    if (table === 'teams' && row.club_id && clash((r) => r.tournament_id === row.tournament_id && r.club_id === row.club_id)) {
      throw new Error('Ese equipo ya está inscrito en el torneo');
    }
    if (table === 'athlete_private' && row.doc_number
      && clash((r) => r.league_id === row.league_id && r.doc_type === row.doc_type && r.doc_number === row.doc_number)) {
      throw new Error('Ya hay un deportista con ese documento en la liga');
    }
    if (table === 'players' && row.athlete_id) {
      const a = state.athletes.find((x) => x.id === row.athlete_id);
      if (!a || a.league_id !== T(row.tournament_id)?.league_id) throw new Error('El deportista no pertenece a la liga de este torneo');
      if (clash((r) => r.tournament_id === row.tournament_id && r.athlete_id === row.athlete_id)) {
        throw new Error('Ese deportista ya juega en otro equipo de este torneo');
      }
    }
    const belongs = (tbl, id) => !id || state[tbl].find((x) => x.id === id)?.tournament_id === row.tournament_id;
    if ((table === 'matches' && !(belongs('teams', row.home_team_id) && belongs('teams', row.away_team_id)))
      || (table === 'match_events' && !(belongs('matches', row.match_id) && belongs('teams', row.team_id) && belongs('players', row.player_id)))) {
      throw new Error('Hay datos de otro torneo');
    }
    if (table === 'matches' && row.phase_id && state.phases.find((x) => x.id === row.phase_id)?.tournament_id !== row.tournament_id) {
      throw new Error('La fase no pertenece a ese torneo');
    }
  }

  // ---------- borrado en cascada (como ON DELETE CASCADE) ----------
  function cascade(table, row) {
    const drop = (tbl, pred) => { state[tbl] = state[tbl].filter((r) => !pred(r)); };
    if (table === 'tournaments') {
      for (const tbl of ['tournament_staff', 'phases', 'teams', 'players', 'matches', 'match_events']) drop(tbl, (r) => r.tournament_id === row.id);
    } else if (table === 'phases') {
      const gone = state.matches.filter((m) => m.phase_id === row.id).map((m) => m.id);
      drop('matches', (m) => gone.includes(m.id));
      drop('match_events', (e) => gone.includes(e.match_id));
    } else if (table === 'leagues') {
      state.tournaments.forEach((t) => { if (t.league_id === row.id) t.league_id = null; });
      const gone = new Set(state.athletes.filter((a) => a.league_id === row.id).map((a) => a.id));
      state.players.forEach((x) => { if (gone.has(x.athlete_id)) x.athlete_id = null; });
      drop('athletes', (a) => a.league_id === row.id);
      drop('athlete_private', (a) => a.league_id === row.id);
    } else if (table === 'clubs') {
      state.teams.forEach((t) => { if (t.club_id === row.id) t.club_id = null; });
    } else if (table === 'athletes') {
      drop('athlete_private', (a) => a.id === row.id);
      state.players.forEach((x) => { if (x.athlete_id === row.id) x.athlete_id = null; });
    } else if (table === 'teams') {
      drop('players', (r) => r.team_id === row.id);
      drop('match_events', (r) => r.team_id === row.id);
      const gone = state.matches.filter((m) => m.home_team_id === row.id || m.away_team_id === row.id).map((m) => m.id);
      drop('matches', (m) => gone.includes(m.id));
      drop('match_events', (e) => gone.includes(e.match_id));
    } else if (table === 'matches') {
      drop('match_events', (e) => e.match_id === row.id);
    } else if (table === 'players') {
      state.match_events.forEach((e) => { if (e.player_id === row.id) e.player_id = null; });
    }
  }

  function matches(row, q = {}) {
    for (const [k, v] of Object.entries(q.eq || {})) if ((row[k] ?? null) !== v) return false;
    for (const [k, v] of Object.entries(q.in || {})) if (!v.includes(row[k])) return false;
    return true;
  }

  function withDefaults(table, row) {
    return {
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ...clone(DEFAULTS[table] || {}),
      ...clone(row),
    };
  }

  return {
    mode: 'local',

    /** Solo en demo: lista de cuentas de prueba para entrar con un clic. */
    demoAccounts() {
      return state.auth_users.map((u) => {
        const p = state.profiles.find((x) => x.id === u.id);
        return { email: u.email, full_name: p?.full_name, role: p?.role, hint: u.hint || '' };
      });
    },

    /** Solo en demo: borra todo y vuelve a los datos de ejemplo. */
    resetDemo() {
      localStorage.removeItem(KEY);
      localStorage.removeItem(SESSION_KEY);
      state = load();
      notify();
    },

    async currentSession() { return sessionObj(); },
    onAuthChange(cb) { authListeners.add(cb); },

    async signIn(email) {
      await wait();
      const u = state.auth_users.find((x) => x.email.toLowerCase() === String(email).trim().toLowerCase());
      if (!u) throw new Error('No existe una cuenta con ese correo (modo demo)');
      localStorage.setItem(SESSION_KEY, u.id);
      notify();
      return sessionObj();
    },

    async signUp(email, password, fullName) {
      await wait();
      const clean = String(email).trim().toLowerCase();
      if (state.auth_users.some((x) => x.email.toLowerCase() === clean)) throw new Error('Ese correo ya tiene cuenta');
      if (String(password).length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres');
      const id = crypto.randomUUID();
      state.auth_users.push({ id, email: clean });
      state.profiles.push(withDefaults('profiles', { id, full_name: fullName || clean.split('@')[0], role: 'organizer' }));
      save();
      localStorage.setItem(SESSION_KEY, id);
      notify();
      return sessionObj();
    },

    async signInWithGoogle() { throw new Error('El acceso con Google solo funciona con Supabase'); },

    async signOut() {
      localStorage.removeItem(SESSION_KEY);
      notify();
    },

    async list(table, q = {}) {
      await wait();
      let rows = state[table].filter((r) => matches(r, q) && canRead(table, r));
      if (q.order) {
        const [col, asc = true] = q.order;
        rows = [...rows].sort((a, b) => {
          const x = a[col]; const y = b[col];
          // Igual que PostgreSQL: los nulos van al final en orden ascendente.
          if (x == null || y == null) return (x == null) - (y == null);
          return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1);
        });
      }
      if (q.limit) rows = rows.slice(0, q.limit);
      return clone(rows);
    },

    async get(table, id) {
      await wait();
      const row = state[table].find((r) => r.id === id);
      return row && canRead(table, row) ? clone(row) : null;
    },

    async insert(table, rows) {
      await wait();
      const many = Array.isArray(rows);
      const list = (many ? rows : [rows]).map((r) => withDefaults(table, r));
      for (const r of list) if (!canWrite(table, 'insert', r)) throw denied();
      const size = state[table].length;
      try {
        for (const r of list) { validate(table, r); state[table].push(r); }
      } catch (e) { state[table].length = size; throw e; }
      save();
      publish(list.map((row) => ({ table, type: 'INSERT', row })));
      return clone(many ? list : list[0]);
    },

    async update(table, id, patch) {
      await wait();
      const i = state[table].findIndex((r) => r.id === id);
      if (i < 0) throw new Error('Registro no encontrado');
      const before = state[table][i];
      const next = { ...before, ...clone(patch), id: before.id };
      if (!canWrite(table, 'update', next, before)) throw denied();
      validate(table, next);
      state[table][i] = next;
      if (table === 'tournaments' && next.league_id !== before.league_id) {
        state.players.forEach((x) => { if (x.tournament_id === id) x.athlete_id = null; });
      }
      save();
      publish([{ table, type: 'UPDATE', row: next }]);
      if (table === 'profiles' && id === meId()) notify();
      return clone(next);
    },

    async updateIf(table, id, patch, expect) {
      await wait();
      const row = state[table].find((r) => r.id === id);
      if (!row) return null;
      for (const [k, v] of Object.entries(expect || {})) {
        const [col, key] = k.split('->>');
        const cur = key ? row[col]?.[key] : row[col];
        if ((cur == null ? null : String(cur)) !== (v == null ? null : String(v))) return null;
      }
      return this.update(table, id, patch);
    },

    async remove(table, id) {
      await wait();
      const row = state[table].find((r) => r.id === id);
      if (!row) return;
      if (!canWrite(table, 'delete', row, row)) throw denied();
      state[table] = state[table].filter((r) => r.id !== id);
      cascade(table, row);
      save();
      publish([{ table, type: 'DELETE', row }]);
    },

    async removeWhere(table, eq) {
      await wait();
      const targets = state[table].filter((r) => matches(r, { eq }));
      for (const r of targets) if (!canWrite(table, 'delete', r, r)) throw denied();
      state[table] = state[table].filter((r) => !targets.includes(r));
      targets.forEach((r) => cascade(table, r));
      save();
      publish(targets.map((row) => ({ table, type: 'DELETE', row })));
    },

    subscribe(table, filter, cb) {
      const s = { table, filter, cb };
      subscribers.add(s);
      return () => subscribers.delete(s);
    },

    async serverOffset() { return 0; },

    /** En demo la imagen se guarda dentro del propio navegador. */
    uploadImage(blob) {
      return new Promise((ok, fail) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = () => fail(new Error('No se pudo leer la imagen'));
        r.readAsDataURL(blob);
      });
    },

    async rpc(name, args = {}) {
      await wait();
      const p = me();
      if (name === 'find_user_by_email') {
        // Igual que en SQL: organizadores, admins o colaboradores de algún torneo.
        const isCollaborator = p && state.tournament_staff.some((x) => x.user_id === p.id && x.role === 'collaborator');
        if (!p || !(P.can(p, 'tournament.create') || isCollaborator)) throw denied();
        const u = state.auth_users.find((x) => x.email.toLowerCase() === String(args.p_email).trim().toLowerCase());
        const prof = u && state.profiles.find((x) => x.id === u.id);
        return prof ? [{ id: prof.id, full_name: prof.full_name }] : [];
      }
      if (name === 'people_names') {
        const related = (id) => id === p?.id || p?.role === 'admin'
          || state.tournaments.some((t) => t.owner_id === id && canView(t.id))
          || [...state.tournament_staff.map((s) => [s.user_id, s.tournament_id]), ...state.teams.map((t) => [t.delegate_id, t.tournament_id])]
            .some(([u, tid]) => u === id && P.canScore(p, T(tid), staffOf(tid)));
        return state.profiles.filter((x) => args.p_ids.includes(x.id) && related(x.id)).map(({ id, full_name }) => ({ id, full_name }));
      }
      if (name === 'league_slug_available') {
        return SLUG_RE.test(args.p_slug || '') && !state.leagues.some((l) => l.slug === args.p_slug);
      }
      if (name === 'admin_list_users') {
        if (p?.role !== 'admin') throw new Error('Solo administradores');
        return state.profiles.map((pr) => ({
          ...clone(pr), email: state.auth_users.find((u) => u.id === pr.id)?.email || '',
        }));
      }
      if (name === 'live_bump_score') {
        // Suma atómica al marcador (igual que la función SQL).
        const i = state.matches.findIndex((m) => m.id === args.p_match);
        if (i < 0) return null;
        const before = state.matches[i];
        const next = {
          ...before,
          home_score: Math.max(0, (before.home_score ?? 0) + (Number(args.p_home) || 0)),
          away_score: Math.max(0, (before.away_score ?? 0) + (Number(args.p_away) || 0)),
        };
        if (!canWrite('matches', 'update', next, before)) throw denied();
        state.matches[i] = next;
        save();
        publish([{ table: 'matches', type: 'UPDATE', row: next }]);
        return clone(next);
      }
      throw new Error(`RPC desconocida: ${name}`);
    },
  };
}
