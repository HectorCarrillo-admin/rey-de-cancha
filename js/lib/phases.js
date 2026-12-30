// Fases de un torneo. Funciones puras, sin base de datos ni DOM.
//
// Una fase = { id, tournament_id, name, kind, position, settings }
//   kind: 'league' (todos contra todos) | 'groups' | 'knockout' (eliminación directa)
//   settings: {
//     team_ids: null (todos los equipos) | [ids en orden de siembra],
//     groups: { teamId: 'A' }, groupCount, doubleRound,
//     qualify: n (cuántos clasifican por tabla; solo resalta la fila),
//     adjustments: { teamId: ±puntos },
//     rounds: { '3': 'Fecha de clásicos', '4': '' }   nombres propios y fechas creadas vacías
//   }
// Cada partido guarda `phase_id` y, en `phase`, el tipo de cruce: 'league' | 'group' | 'knockout'.
// En una fase de grupos, un partido sin `group_name` es interzonal (equipos de grupos distintos).

import { computeStandings } from './standings.js';
import { seedsFromGroups } from './fixture.js';

export const PHASE_KINDS = {
  league: { label: 'Todos contra todos', matchPhase: 'league' },
  groups: { label: 'Grupos', matchPhase: 'group' },
  knockout: { label: 'Eliminación directa', matchPhase: 'knockout' },
};

/** Fases iniciales según el formato elegido al crear el torneo. `custom` empieza sin fases. */
export function defaultPhases(format, { doubleRound = false, groupCount = 2, qualifyPerGroup = 2 } = {}) {
  if (format === 'knockout') return [{ name: 'Eliminatoria', kind: 'knockout', position: 1, settings: { team_ids: null } }];
  if (format === 'groups') {
    return [
      { name: 'Fase de grupos', kind: 'groups', position: 1, settings: { team_ids: null, groupCount, doubleRound, qualify: qualifyPerGroup, groups: {} } },
      { name: 'Fase final', kind: 'knockout', position: 2, settings: { team_ids: [] } },
    ];
  }
  if (format === 'league') return [{ name: 'Fase regular', kind: 'league', position: 1, settings: { team_ids: null, doubleRound } }];
  return [];
}

/** Copia la estructura de una fase para otra edición, sin equipos, grupos ni ajustes. */
export function blankPhase(phase) {
  const { team_ids, groups, adjustments, rounds, ...rest } = phase.settings || {};
  return {
    name: phase.name, kind: phase.kind, position: phase.position,
    settings: { ...rest, team_ids: team_ids == null ? null : [] },
  };
}

export const sortPhases = (phases = []) => [...phases].sort((a, b) => a.position - b.position);

/** Equipos de la fase, en orden de siembra. Ignora equipos que ya no existen. */
export function phaseTeams(phase, teams) {
  const ids = phase?.settings?.team_ids;
  if (ids == null) return teams;
  const byId = new Map(teams.map((t) => [t.id, t]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export const phaseMatches = (phase, matches) => matches.filter((m) => m.phase_id === phase.id);

export const groupOf = (phase, teamId) => phase?.settings?.groups?.[teamId] || '';

/** { A: [equipos], B: [equipos] } con los equipos ya asignados. */
export function phaseGroups(phase, teams) {
  const out = {};
  for (const t of phaseTeams(phase, teams)) {
    const g = groupOf(phase, t.id);
    if (g) (out[g] ??= []).push(t);
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** Tablas de la fase: una en liga, una por grupo en grupos, ninguna en eliminatoria. */
export function phaseTables({ phase, teams, matches, sport, settings }) {
  if (phase.kind === 'knockout') return [];
  const own = phaseMatches(phase, matches);
  const s = { ...settings, adjustments: phase.settings?.adjustments || {} };
  const qualify = Number(phase.settings?.qualify) || 0;
  if (phase.kind === 'league') {
    return [{ group: '', qualify, rows: computeStandings({ teams: phaseTeams(phase, teams), matches: own, sport, settings: s }) }];
  }
  return Object.entries(phaseGroups(phase, teams)).map(([group, list]) => ({
    group, qualify,
    // Los interzonales suman a cada equipo en la tabla de su propio grupo.
    rows: computeStandings({
      teams: list, sport, settings: s, countOutside: true,
      matches: own.filter((m) => m.group_name === group || !m.group_name),
    }),
  }));
}

/** Clasificados del puesto `from` al `to` de cada tabla: primero todos los 1.º, luego los 2.º… */
export function qualifiedIds(tables, from, to) {
  const ranked = Object.fromEntries(tables.map((t) => [t.group || 'A', t.rows.slice(from - 1, to).map((r) => r.team.id)]));
  return seedsFromGroups(ranked, to - from + 1);
}

export function roundName(phase, match) {
  if (match.phase === 'knockout') return match.stage_label || `Ronda ${match.round}`;
  return phase?.settings?.rounds?.[match.round] || `Fecha ${match.round}`;
}

/** Título completo: «Fase · Grupo A · Fecha 3». El nombre de la fase solo si hay varias. */
export function matchStage(match, phases = []) {
  const phase = phases.find((p) => p.id === match.phase_id);
  return [
    phases.length > 1 ? phase?.name : '',
    match.phase === 'group' ? (match.group_name ? `Grupo ${match.group_name}` : 'Interzonal') : '',
    roundName(phase, match),
  ].filter(Boolean).join(' · ');
}

/** Números de fecha de la fase, incluidas las creadas sin partidos. */
export function phaseRounds(phase, matches) {
  const set = new Set(phaseMatches(phase, matches).map((m) => m.round));
  Object.keys(phase.settings?.rounds || {}).forEach((n) => set.add(Number(n)));
  return [...set].sort((a, b) => a - b);
}

/** Comparador cronológico: fase, ronda y hora. La ronda sola no sirve: cada fase vuelve a empezar en 1. */
export function matchOrder(phases = []) {
  const pos = new Map(phases.map((p) => [p.id, p.position]));
  return (a, b) => ((pos.get(a.phase_id) ?? 0) - (pos.get(b.phase_id) ?? 0))
    || (a.round - b.round)
    || String(a.scheduled_at || '').localeCompare(String(b.scheduled_at || ''));
}
