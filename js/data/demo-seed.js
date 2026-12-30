// Datos de ejemplo del modo demo. Deterministas (misma semilla → mismos resultados).
// Una cuenta por cada tipo de rol, para probar los permisos.

import { defaultPhases, phaseTables, qualifiedIds } from '../lib/phases.js';
import { getSport, effectiveSettings } from '../sports/index.js';
import { roundRobin, knockoutFirstRound, nextKnockoutRound, knockoutWinner, assignGroups } from '../lib/fixture.js';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Juan', 'Luis', 'Carlos', 'Andrés', 'Mateo', 'Santiago', 'Diego', 'Felipe', 'Sergio', 'Camilo', 'Javier', 'Tomás', 'Nicolás', 'Daniel', 'Iván', 'Pablo', 'Laura', 'Sofía', 'Valentina', 'Camila', 'María', 'Paula'];
const LAST = ['Gómez', 'Rodríguez', 'López', 'Martínez', 'Pérez', 'Sánchez', 'Ramírez', 'Torres', 'Flores', 'Rivera', 'Castro', 'Vargas', 'Rojas', 'Mendoza', 'Herrera', 'Silva', 'Morales', 'Ortiz'];
const COLORS = ['#0f5132', '#1d4ed8', '#b42318', '#7c3aed', '#b54708', '#0e7490', '#be185d', '#3f3f46'];

export function buildDemoData() {
  const rnd = mulberry32(2026);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const int = (min, max) => min + Math.floor(rnd() * (max - min + 1));
  const uid = () => crypto.randomUUID();
  const created_at = new Date().toISOString();

  const S = { profiles: [], auth_users: [], leagues: [], clubs: [], athletes: [], athlete_private: [], phases: [], tournaments: [], tournament_staff: [], teams: [], players: [], matches: [], match_events: [] };

  // ---------- Cuentas demo ----------
  const accounts = [
    ['admin@demo.com', 'Ana Administradora', 'admin', 'Administra toda la plataforma'],
    ['organizador@demo.com', 'Óscar Organizador', 'organizer', 'Dueño de los torneos de ejemplo'],
    ['colaborador@demo.com', 'Carla Colaboradora', 'user', 'Colaboradora en la Liga Barrial'],
    ['anotador@demo.com', 'Arturo Anotador', 'user', 'Anotador en la Liga Barrial'],
    ['delegado@demo.com', 'Diego Delegado', 'user', 'Delegado de Los Halcones'],
    ['usuario@demo.com', 'Ulises Usuario', 'user', 'Cuenta básica sin permisos extra'],
  ];
  const U = {};
  for (const [email, full_name, role, hint] of accounts) {
    const id = uid();
    U[email.split('@')[0]] = id;
    S.auth_users.push({ id, email, hint });
    S.profiles.push({ id, full_name, role, created_at });
  }

  // ---------- Ayudantes ----------
  const start = new Date();
  start.setDate(start.getDate() - 28);
  start.setHours(15, 0, 0, 0);
  const dateFor = (round, idx) => {
    const d = new Date(start);
    d.setDate(d.getDate() + (round - 1) * 7);
    d.setMinutes(d.getMinutes() + idx * 90);
    return d.toISOString();
  };

  function addTournament({ phaseOptions, phases, ...t }) {
    const row = {
      id: uid(), owner_id: U.organizador, created_at,
      modality: '', season: '2026', location: '', start_date: start.toISOString().slice(0, 10), end_date: null,
      description: '', prizes: '', rules_text: '', status: 'active', is_public: true, settings: {}, league_id: null, cover: '', entry_fee: '', max_teams: null, ...t,
    };
    S.tournaments.push(row);
    for (const p of phases || defaultPhases(row.format, phaseOptions)) S.phases.push({ id: uid(), tournament_id: row.id, created_at, ...p });
    return row;
  }

  const phasesOf = (t) => S.phases.filter((p) => p.tournament_id === t.id);

  function addTeams(t, names, perTeam = 8) {
    return names.map((name, i) => {
      const team = {
        id: uid(), tournament_id: t.id, name, short_name: name.replace(/^(Los|Las|El|La|Club|Deportivo)\s+/i, '').slice(0, 3).toUpperCase(),
        color: COLORS[i % COLORS.length], logo: '', club_id: null, delegate_id: null, created_at,
      };
      S.teams.push(team);
      for (let n = 1; n <= perTeam; n++) {
        S.players.push({
          id: uid(), tournament_id: t.id, team_id: team.id, athlete_id: null, full_name: `${pick(FIRST)} ${pick(LAST)}`,
          number: n === 1 ? 1 : int(2, 30), position: '', active: true, created_at,
        });
      }
      return team;
    });
  }

  const playersOf = (teamId) => S.players.filter((p) => p.team_id === teamId);

  function addMatch(t, m) {
    const row = {
      id: uid(), tournament_id: t.id, phase_id: phasesOf(t)[0]?.id ?? null, phase: 'league', group_name: '', round: 1, stage_label: '', bracket_slot: null,
      home_team_id: null, away_team_id: null, home_score: null, away_score: null, status: 'scheduled',
      scheduled_at: null, venue: 'Cancha principal', referee: '', extra: {}, clock: {}, created_at, ...m,
    };
    S.matches.push(row);
    return row;
  }

  function event(t, match, teamId, playerId, type, value = 1, minute = null) {
    S.match_events.push({ id: uid(), tournament_id: t.id, match_id: match.id, team_id: teamId, player_id: playerId, type, value, minute, created_at });
  }

  // Resultado aleatorio coherente con cada deporte, más sus eventos.
  function play(t, match) {
    const sport = t.sport;
    let hs; let as;
    if (sport === 'baloncesto') {
      hs = int(48, 88); as = int(48, 88);
      if (hs === as) hs += 2;
    } else if (sport === 'voleibol') {
      const homeWins = rnd() > 0.5;
      const loser = int(0, 2);
      hs = homeWins ? 3 : loser; as = homeWins ? loser : 3;
    } else {
      hs = int(0, sport === 'futsal' ? 6 : 4); as = int(0, sport === 'futsal' ? 6 : 4);
    }
    match.home_score = hs; match.away_score = as; match.status = 'played';

    for (const [teamId, score] of [[match.home_team_id, hs], [match.away_team_id, as]]) {
      const squad = playersOf(teamId);
      if (sport === 'futbol' || sport === 'futsal') {
        for (let g = 0; g < score; g++) event(t, match, teamId, pick(squad.slice(1)).id, 'goal', 1, int(1, 90));
        for (let y = 0; y < int(0, 2); y++) event(t, match, teamId, pick(squad).id, 'yellow', 1, int(1, 90));
        if (rnd() < 0.08) event(t, match, teamId, pick(squad).id, 'red', 1, int(30, 90));
      } else if (sport === 'baloncesto') {
        let left = score;
        for (const p of squad.slice(0, 5)) {
          const share = Math.min(left, int(6, 24));
          if (share >= 2) event(t, match, teamId, p.id, 'pts2', Math.floor(share / 2));
          if (share % 2) event(t, match, teamId, p.id, 'pts1', 1);
          left -= share;
        }
      } else if (sport === 'voleibol') {
        for (const p of squad.slice(0, 3)) event(t, match, teamId, p.id, 'point', int(4, 14));
      }
    }
    // Si un partido de eliminación queda empatado, se define por penales.
    if (match.phase === 'knockout' && hs === as) match.extra = { pen_home: 4, pen_away: 3 };
  }

  // ---------- 1. Liga de fútbol 7 ----------
  const liga = addTournament({
    name: 'Liga Barrial Apertura 2026', sport: 'futbol', format: 'league', modality: 'Fútbol 7',
    location: 'Polideportivo Municipal', description: 'Liga de barrio, todos contra todos a una vuelta. Partidos los sábados.',
    prizes: '1.º puesto: trofeo y medallas · Goleador: balón oficial', rules_text: 'Partidos de 2 tiempos de 25 minutos. 5 amarillas = 1 fecha de suspensión.',
    settings: { points: { win: 3, draw: 1, loss: 0 }, yellowLimit: 5, periodMinutes: 25 },
  });
  const ligaTeams = addTeams(liga, ['Los Halcones', 'Deportivo Norte', 'Atlético Sur', 'Real Centro', 'Club Unión', 'Los Pumas', 'Estrella Roja', 'Juventud FC']);
  ligaTeams[0].delegate_id = U.delegado;
  S.tournament_staff.push({ tournament_id: liga.id, user_id: U.colaborador, role: 'collaborator', created_at });
  S.tournament_staff.push({ tournament_id: liga.id, user_id: U.anotador, role: 'scorer', created_at });
  const perRound = {};
  for (const p of roundRobin(ligaTeams.map((t) => t.id))) {
    perRound[p.round] = (perRound[p.round] || 0) + 1;
    const m = addMatch(liga, { round: p.round, home_team_id: p.home, away_team_id: p.away, scheduled_at: dateFor(p.round, perRound[p.round] - 1) });
    if (p.round <= 4) play(liga, m);
  }
  // Un partido de la fecha 5 en vivo, para ver la mesa de control y el cronómetro.
  {
    const m = S.matches.find((x) => x.tournament_id === liga.id && x.round === 5);
    const scorer = pick(playersOf(m.home_team_id).slice(1));
    m.status = 'live'; m.home_score = 1; m.away_score = 0; m.scheduled_at = new Date(Date.now() - 20 * 60000).toISOString();
    const kick = new Date(Date.now() - 17 * 60000).toISOString();
    m.clock = { v: 2, direction: 'up', periods: 2, period_minutes: 25, extra_periods: 2, extra_minutes: 5, period: 1, running: true,
      since: kick, elapsed_ms: 0, break: false, ended: false, added: {}, shootout: null, started_at: kick,
      log: [{ p: 1, start: kick, end: null, played_ms: null }], rev: 1 };
    event(liga, m, m.home_team_id, scorer.id, 'goal', 1, 12);
    event(liga, m, m.away_team_id, pick(playersOf(m.away_team_id)).id, 'yellow', 1, 15);
  }

  // ---------- 2. Copa de baloncesto (eliminación directa) ----------
  const copa = addTournament({
    name: 'Copa Relámpago de Básquet', sport: 'baloncesto', format: 'knockout', modality: '5x5',
    location: 'Coliseo Cubierto', description: 'Eliminación directa a partido único.', prizes: 'Campeón: trofeo',
  });
  const copaTeams = addTeams(copa, ['Titanes', 'Gigantes', 'Cóndores', 'Tiburones', 'Lobos', 'Panteras', 'Rayos', 'Toros'], 7);
  const r1 = knockoutFirstRound(copaTeams.map((t) => t.id)).map((p) => {
    const m = addMatch(copa, { phase: 'knockout', round: 1, bracket_slot: p.slot, stage_label: p.stage, home_team_id: p.home, away_team_id: p.away, scheduled_at: dateFor(1, p.slot) });
    play(copa, m);
    return m;
  });
  for (const p of nextKnockoutRound(r1, knockoutWinner)) {
    addMatch(copa, { phase: 'knockout', round: p.round, bracket_slot: p.slot, stage_label: p.stage, home_team_id: p.home, away_team_id: p.away, scheduled_at: dateFor(p.round, p.slot) });
  }

  // ---------- 3. Vóley mixto (grupos + eliminatoria) ----------
  const voley = addTournament({
    name: 'Torneo de Vóley Mixto', sport: 'voleibol', format: 'groups', modality: 'Mixto',
    location: 'Gimnasio Central', description: 'Dos grupos de cuatro; pasan los dos primeros de cada grupo.',
    phaseOptions: { groupCount: 2, qualifyPerGroup: 2 },
  });
  const voleyTeams = addTeams(voley, ['Bloqueo Total', 'Saque Directo', 'Red Alta', 'Los Remates', 'Punto de Set', 'Las Águilas', 'Mate Final', 'Zona 4'], 6);
  const groups = assignGroups(voleyTeams.map((t) => t.id), 2);
  for (const [letter, ids] of Object.entries(groups)) {
    ids.forEach((id) => { phasesOf(voley)[0].settings.groups[id] = letter; });
    let i = 0;
    for (const p of roundRobin(ids)) {
      const m = addMatch(voley, { phase: 'group', group_name: letter, round: p.round, home_team_id: p.home, away_team_id: p.away, scheduled_at: dateFor(p.round, i++ % 4) });
      if (p.round <= 2) play(voley, m);
    }
  }

  // ---------- 4. Futsal privado, en borrador ----------
  const futsal = addTournament({
    name: 'Liga Futsal Empresarial', sport: 'futsal', format: 'league', modality: 'Futsal FIFA', status: 'draft',
    is_public: false, location: 'Cancha Sintética El Parque', description: 'Torneo privado entre empresas (solo lo ve el staff).',
  });
  addTeams(futsal, ['Contadores FC', 'Ingenieros United', 'Ventas Team', 'Logística SC', 'Sistemas FC', 'RRHH Athletic'], 6);

  // ---------- 5. Una liga con dos ediciones, equipos reutilizables y registro de deportistas ----------
  const league = {
    id: uid(), owner_id: U.organizador, slug: 'liga-barrial', name: 'Liga Barrial', kind: 'amateur', sport: 'futbol', gender: 'Masculino',
    location: 'Polideportivo Municipal', description: 'Fútbol 7 de barrio, dos ediciones por año.', logo: '', cover: '', is_public: true, created_at,
  };
  S.leagues.push(league);
  liga.league_id = league.id;
  for (const tm of ligaTeams) {
    const club = { id: uid(), owner_id: U.organizador, name: tm.name, short_name: tm.short_name, color: tm.color, logo: '', city: 'Ciudad Ejemplo', coach: '', created_at };
    S.clubs.push(club);
    tm.club_id = club.id;
  }
  // Datos personales inventados, solo para ver cómo funciona el registro.
  playersOf(ligaTeams[0].id).forEach((p, i) => {
    const id = uid();
    S.athletes.push({ id, league_id: league.id, full_name: p.full_name, position: '', status: 'enabled', created_at });
    S.athlete_private.push({ id, league_id: league.id, doc_type: 'CC', doc_number: `DEMO00${i + 1}`, birth_date: `${1990 + i}-0${i + 1}-15`, gender: '', phone: '', address: '', consent_at: created_at, created_at });
    p.athlete_id = id;
  });

  // Edición anterior con fases libres: todos contra todos, copa de oro y copa de plata.
  const past = addTournament({
    name: 'Liga Barrial Clausura 2025', sport: 'futbol', format: 'custom', modality: 'Fútbol 7', season: '2025', status: 'finished',
    location: 'Polideportivo Municipal', description: 'Los dos primeros jugaron la Copa de Oro; el tercero y el cuarto, la de Plata.', league_id: league.id,
    start_date: '2025-08-02', end_date: '2025-11-29',
    phases: [
      { name: 'Todos contra todos', kind: 'league', position: 1, settings: { team_ids: null, doubleRound: false, qualify: 2 } },
      { name: 'Copa de Oro', kind: 'knockout', position: 2, settings: { team_ids: [] } },
      { name: 'Copa de Plata', kind: 'knockout', position: 3, settings: { team_ids: [] } },
    ],
  });
  const pastTeams = addTeams(past, ligaTeams.slice(0, 6).map((x) => x.name));
  pastTeams.forEach((x, i) => { x.club_id = ligaTeams[i].club_id; });
  const day = (n) => { const d = new Date('2025-08-02T15:00:00'); d.setDate(d.getDate() + n * 7); return d.toISOString(); };
  for (const p of roundRobin(pastTeams.map((x) => x.id))) {
    play(past, addMatch(past, { round: p.round, home_team_id: p.home, away_team_id: p.away, scheduled_at: day(p.round - 1) }));
  }
  const [regular, gold, silver] = phasesOf(past);
  const tables = phaseTables({ phase: regular, teams: pastTeams, matches: S.matches.filter((m) => m.tournament_id === past.id), sport: getSport('futbol'), settings: effectiveSettings(past) });
  for (const [phase, from] of [[gold, 1], [silver, 3]]) {
    phase.settings.team_ids = qualifiedIds(tables, from, from + 1);
    const [p] = knockoutFirstRound(phase.settings.team_ids);
    play(past, addMatch(past, { phase_id: phase.id, phase: 'knockout', bracket_slot: 0, stage_label: p.stage, home_team_id: p.home, away_team_id: p.away, scheduled_at: day(6) }));
  }

  return S;
}
