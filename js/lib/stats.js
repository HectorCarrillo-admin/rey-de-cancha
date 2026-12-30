// Estadísticas individuales y disciplina, a partir de match_events.

import { matchOrder } from './phases.js';

/**
 * Ranking de anotadores. Cada evento con `stat` suma stat × value.
 * @returns {{player, team, total, matches}[]}
 */
export function computePlayerStats({ events, players, teams, sport }) {
  const statTypes = new Map(sport.events.filter((e) => e.stat).map((e) => [e.type, e.stat]));
  const pById = new Map(players.map((p) => [p.id, p]));
  const tById = new Map(teams.map((t) => [t.id, t]));
  const acc = new Map();

  for (const e of events) {
    if (!statTypes.has(e.type) || !e.player_id) continue;
    const player = pById.get(e.player_id);
    if (!player) continue;
    const row = acc.get(e.player_id) || { player, team: tById.get(player.team_id), total: 0, matches: new Set() };
    row.total += statTypes.get(e.type) * (Number(e.value) || 1);
    row.matches.add(e.match_id);
    acc.set(e.player_id, row);
  }

  return [...acc.values()]
    .map((r) => ({ ...r, matches: r.matches.size }))
    .sort((a, b) => b.total - a.total || a.player.full_name.localeCompare(b.player.full_name, 'es'));
}

/**
 * Tarjetas por jugador y sanción para la próxima fecha.
 * Regla: suspendido si en el último partido jugado de su equipo recibió roja,
 * o si en ese partido alcanzó un múltiplo del límite de amarillas.
 */
export function computeDiscipline({ events, players, teams, matches, phases = [], sport, settings }) {
  const kind = new Map(sport.events.filter((e) => e.discipline).map((e) => [e.type, e.discipline]));
  const pById = new Map(players.map((p) => [p.id, p]));
  const tById = new Map(teams.map((t) => [t.id, t]));
  const mById = new Map(matches.map((m) => [m.id, m]));
  const limit = Number(settings.yellowLimit) || 0;
  const order = matchOrder(phases);

  // Último partido jugado de cada equipo
  const lastMatch = new Map();
  for (const m of matches) {
    if (m.status !== 'played') continue;
    for (const tid of [m.home_team_id, m.away_team_id]) {
      const prev = lastMatch.get(tid);
      if (!prev || order(m, prev) > 0) {
        lastMatch.set(tid, m);
      }
    }
  }

  const acc = new Map();
  const sortedEvents = events.filter((e) => mById.has(e.match_id))
    .sort((a, b) => order(mById.get(a.match_id), mById.get(b.match_id)));
  for (const e of sortedEvents) {
    const k = kind.get(e.type);
    if (!k || !e.player_id) continue;
    const player = pById.get(e.player_id);
    if (!player) continue;
    const row = acc.get(player.id) || { player, team: tById.get(player.team_id), yellow: 0, red: 0, suspended: false, reason: '' };
    const isLast = lastMatch.get(player.team_id)?.id === e.match_id;
    if (k === 'yellow') {
      row.yellow++;
      if (isLast && limit && row.yellow % limit === 0) { row.suspended = true; row.reason = `${limit} amarillas acumuladas`; }
    } else {
      row.red++;
      if (isLast) { row.suspended = true; row.reason = 'Expulsión en la última fecha'; }
    }
    acc.set(player.id, row);
  }

  return [...acc.values()].sort((a, b) => (b.suspended - a.suspended) || (b.red - a.red) || (b.yellow - a.yellow));
}
