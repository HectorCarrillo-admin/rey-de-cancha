// Tabla de posiciones genérica: funciona con cualquier deporte registrado,
// porque los puntos y los desempates salen de la definición del deporte.

/**
 * @param {object} p
 * @param {object[]} p.teams
 * @param {object[]} p.matches   solo cuentan los 'played' de fase liga o grupo
 * @param {object}   p.sport     definición de js/sports
 * @param {object}   p.settings  ajustes efectivos del torneo
 * @param {boolean} [p.countOutside]  cuenta también partidos contra equipos que no están en `teams` (interzonales)
 * @returns {object[]} filas ordenadas: { team, pj, pg, pe, pp, gf, gc, dif, pts, form[] }
 */
export function computeStandings({ teams, matches, sport, settings, countOutside = false }) {
  const rows = new Map(teams.map((t) => [t.id, {
    team: t, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dif: 0, pts: 0, form: [],
  }]));

  const played = matches
    .filter((m) => m.status === 'played' && m.phase !== 'knockout'
      && (countOutside
        ? rows.has(m.home_team_id) || rows.has(m.away_team_id)
        : rows.has(m.home_team_id) && rows.has(m.away_team_id))
      && m.home_score != null && m.away_score != null)
    .sort((a, b) => (a.round - b.round) || String(a.scheduled_at).localeCompare(String(b.scheduled_at)));

  for (const m of played) {
    const h = rows.get(m.home_team_id);
    const a = rows.get(m.away_team_id);
    const hs = Number(m.home_score);
    const as = Number(m.away_score);
    const [ph, pa] = sport.matchPoints(hs, as, settings);

    for (const [r, own, other, pts] of [[h, hs, as, ph], [a, as, hs, pa]]) {
      if (!r) continue; // rival de otro grupo
      r.pj++; r.gf += own; r.gc += other; r.pts += pts;
      if (own > other) { r.pg++; r.form.push('G'); }
      else if (own < other) { r.pp++; r.form.push('P'); }
      else { r.pe++; r.form.push('E'); }
    }
  }

  // Ajustes manuales de puntos (sanciones o bonificaciones), { teamId: ±n }; los guarda cada fase
  const adj = settings.adjustments || {};
  for (const r of rows.values()) {
    r.dif = r.gf - r.gc;
    r.pts += Number(adj[r.team.id] || 0);
    r.adj = Number(adj[r.team.id] || 0);
    r.form = r.form.slice(-5);
  }

  const keys = sport.tiebreakers || ['pts', 'dif', 'gf'];
  return [...rows.values()].sort((x, y) => {
    for (const k of keys) if (y[k] !== x[k]) return y[k] - x[k];
    return x.team.name.localeCompare(y.team.name, 'es');
  });
}
