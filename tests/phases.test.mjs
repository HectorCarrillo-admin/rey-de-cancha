// Pruebas de fases, tablas e interzonales. Ejecutar:  node tests/phases.test.mjs

import { defaultPhases, blankPhase, phaseTables, phaseTeams, qualifiedIds, matchStage, phaseRounds } from '../js/lib/phases.js';
import { interzonal, knockoutFirstRound, roundRobin } from '../js/lib/fixture.js';
import { computeDiscipline } from '../js/lib/stats.js';
import { migrateV2 } from '../js/data/demo-migrate.js';
import { getSport } from '../js/sports/index.js';
import { slugify, SLUG_RE } from '../js/lib/slug.js';

let fails = 0; let count = 0;
function eq(actual, expected, name) {
  count++;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) { fails++; console.log(`FALLA  ${name}\n  esperado ${JSON.stringify(expected)}\n  obtenido ${JSON.stringify(actual)}`); }
}
const sport = getSport('futbol');
const settings = { points: { win: 3, draw: 1, loss: 0 }, yellowLimit: 2 };
const teams = 'abcdefgh'.split('').map((id) => ({ id, name: id.toUpperCase() }));
const M = (phase_id, phase, round, h, a, hs, as, group_name = '') => ({ id: `${phase_id}${round}${h}${a}`, phase_id, phase, round, group_name, home_team_id: h, away_team_id: a, home_score: hs, away_score: as, status: hs == null ? 'scheduled' : 'played' });

// Plantillas
eq(defaultPhases('league').map((p) => p.kind), ['league'], 'plantilla liga');
eq(defaultPhases('groups', { groupCount: 4 }).map((p) => [p.kind, p.settings.groupCount ?? null]), [['groups', 4], ['knockout', null]], 'plantilla grupos');
eq(defaultPhases('custom'), [], 'plantilla a medida');
eq(blankPhase({ name: 'F', kind: 'groups', position: 2, settings: { groupCount: 2, groups: { a: 'A' }, team_ids: ['a'], adjustments: { a: 1 }, rounds: { 1: 'x' } } }).settings, { groupCount: 2, team_ids: [] }, 'copia limpia');

// Cada fase cuenta solo sus partidos y sus participantes
const f1 = { id: 'f1', name: 'Uno', kind: 'league', position: 1, settings: { team_ids: null, adjustments: { b: 5 } } };
const f2 = { id: 'f2', name: 'Dos', kind: 'league', position: 2, settings: { team_ids: ['b', 'a', 'zz'], qualify: 1 } };
const ms = [M('f1', 'league', 1, 'a', 'b', 2, 0), M('f2', 'league', 1, 'a', 'b', 0, 1)];
eq(phaseTeams(f2, teams).map((t) => t.id), ['b', 'a'], 'participantes en orden e ignora borrados');
const t1 = phaseTables({ phase: f1, teams, matches: ms, sport, settings })[0].rows;
eq(t1.slice(0, 2).map((r) => [r.team.id, r.pts]), [['b', 5], ['a', 3]], 'ajustes solo en su fase');
eq(phaseTables({ phase: f2, teams, matches: ms, sport, settings })[0].rows.map((r) => [r.team.id, r.pts, r.pj]), [['b', 3, 1], ['a', 0, 1]], 'segunda fase empieza de cero');

// Grupos con interzonales
const g = { id: 'g', name: 'Grupos', kind: 'groups', position: 1, settings: { team_ids: null, groups: { a: 'A', b: 'A', c: 'B', d: 'B' } } };
const gm = [M('g', 'group', 1, 'a', 'b', 1, 0, 'A'), M('g', 'group', 1, 'c', 'd', 2, 2, 'B'), M('g', 'group', 2, 'd', 'a', 0, 3), M('g', 'group', 2, 'b', 'c', 1, 1)];
const tb = phaseTables({ phase: g, teams, matches: gm, sport, settings });
eq(tb.map((x) => [x.group, x.rows.map((r) => [r.team.id, r.pts, r.gf, r.gc])]), [
  ['A', [['a', 6, 4, 0], ['b', 1, 1, 2]]], ['B', [['c', 2, 3, 3], ['d', 1, 2, 5]]]], 'interzonal suma en la tabla de cada grupo');
eq(qualifiedIds(tb, 1, 2), ['a', 'c', 'b', 'd'], 'clasificados 1.º y 2.º');
eq(qualifiedIds(tb, 2, 2), ['b', 'd'], 'solo los segundos (copa de plata)');
eq(knockoutFirstRound(qualifiedIds(tb, 1, 2)).map((p) => p.home + p.away), ['ad', 'cb'], 'no se cruzan del mismo grupo');

// Generador interzonal: nunca dentro del grupo, nadie juega dos veces por fecha, sin repetir cruces
for (const [name, groups, perPair] of [
  ['2x4', { A: ['a', 'b', 'c', 'd'], B: ['e', 'f', 'g', 'h'] }, 2],
  ['desiguales', { A: ['a', 'b', 'c'], B: ['d', 'e'] }, 3],
  ['3 grupos', { A: ['a', 'b'], B: ['c', 'd'], C: ['e', 'f'] }, 1],
  ['3 desiguales', { A: ['a', 'b', 'c'], B: ['d'], C: ['e', 'f'] }, 9],
]) {
  const list = interzonal(groups, { perPair, startRound: 5 });
  const gOf = Object.fromEntries(Object.entries(groups).flatMap(([l, ids]) => ids.map((i) => [i, l])));
  eq(list.some((m) => gOf[m.home] === gOf[m.away]), false, `${name}: solo entre grupos`);
  const seen = new Set(); let dup = false; const pairs = new Set(); let rep = false;
  for (const m of list) {
    for (const x of [m.home, m.away]) { const k = `${m.round}${x}`; if (seen.has(k)) dup = true; seen.add(k); }
    const k = [m.home, m.away].sort().join(''); if (pairs.has(k)) rep = true; pairs.add(k);
  }
  eq([dup, rep, Math.min(...list.map((m) => m.round))], [false, false, 5], `${name}: sin choques`);
}
eq(interzonal({ A: ['a', 'b', 'c', 'd'], B: ['e', 'f', 'g', 'h'] }, { perPair: 2 }).length, 8, '2 cruces por equipo');
eq(interzonal({ A: ['a', 'b', 'c'], B: ['d', 'e'] }, { perPair: 9 }).length, 6, 'todos contra todos los del otro grupo');
eq(roundRobin(['a', 'b', 'c']).length, 3, 'liga impar');

// Títulos y fechas
eq(matchStage(gm[2], [g, f2]), 'Grupos · Interzonal · Fecha 2', 'título con fase');
eq(matchStage(ms[0], [f1]), 'Fecha 1', 'título con una sola fase');
eq(phaseRounds({ ...f1, settings: { rounds: { 3: 'Clásicos', 7: '' } } }, ms), [1, 3, 7], 'fechas vacías incluidas');

// Disciplina entre fases: la ronda 1 de la fase 2 es posterior a la ronda 5 de la fase 1
const dm = [M('f1', 'league', 5, 'a', 'b', 1, 0), M('f2', 'league', 1, 'a', 'b', 1, 0)];
const players = [{ id: 'p', team_id: 'a', full_name: 'P' }];
const red = (match_id) => [{ match_id, player_id: 'p', type: 'red' }];
const disc = (events) => computeDiscipline({ events, players, teams, matches: dm, phases: [f1, f2], sport, settings })[0].suspended;
eq([disc(red(dm[0].id)), disc(red(dm[1].id))], [false, true], 'suspensión según la última fase');

// Conversión de datos demo anteriores
const old = { profiles: [], auth_users: [], tournament_staff: [], match_events: [],
  tournaments: [{ id: 't', format: 'groups', settings: { groupCount: 2, qualifyPerGroup: 2, adjustments: { a: -3 }, points: { win: 3 } } }],
  teams: [{ id: 'a', tournament_id: 't', group_name: 'A' }, { id: 'c', tournament_id: 't', group_name: 'B' }], players: [{ id: 'p', tournament_id: 't' }],
  matches: [{ id: 'm1', tournament_id: 't', phase: 'group', round: 1 }, { id: 'm2', tournament_id: 't', phase: 'knockout', round: 1, home_team_id: 'a', away_team_id: 'c' }] };
const S = migrateV2(old);
eq(S.phases.map((p) => p.kind), ['groups', 'knockout'], 'conversión: fases');
eq([S.phases[0].settings.groups, S.phases[0].settings.adjustments, S.phases[1].settings.team_ids], [{ a: 'A', c: 'B' }, { a: -3 }, ['a', 'c']], 'conversión: grupos, ajustes y llave');
eq(S.matches.map((m) => m.phase_id), S.phases.map((p) => p.id), 'conversión: partidos en su fase');

// Direcciones
eq([slugify('Liga Barrial Ñuñoa 2026!'), slugify('  --Copa  ÁÉÍ-- ')], ['liga-barrial-nunoa-2026', 'copa-aei'], 'slugify');
eq(['ab', '-abc', 'abc', 'a-b', 'Abc', 'x'.repeat(41)].map((s) => SLUG_RE.test(s)), [false, false, true, true, false, false], 'regla de dirección');

console.log(`${count - fails}/${count} pruebas de fases correctas`);
process.exit(fails ? 1 : 0);
