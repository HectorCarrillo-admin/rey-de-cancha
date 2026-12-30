// Convierte los datos demo de la versión anterior (sin fases ni ligas) al modelo actual,
// para no perder los torneos de prueba que la persona ya había creado.

import { defaultPhases } from '../lib/phases.js';

export function migrateV2(old) {
  const S = { ...structuredClone(old), leagues: [], clubs: [], athletes: [], athlete_private: [], phases: [] };
  for (const t of S.tournaments) {
    const { adjustments, doubleRound, groupCount, qualifyPerGroup, ...settings } = t.settings || {};
    Object.assign(t, { league_id: null, cover: '', entry_fee: '', max_teams: null, settings });
    const teams = S.teams.filter((x) => x.tournament_id === t.id);
    const matches = S.matches.filter((m) => m.tournament_id === t.id);
    const phases = defaultPhases(t.format, { doubleRound, groupCount, qualifyPerGroup })
      .map((p) => ({ id: crypto.randomUUID(), created_at: t.created_at, tournament_id: t.id, ...p }));
    const kindOf = { league: 'league', group: 'groups', knockout: 'knockout' };
    for (const m of matches) {
      let phase = phases.find((p) => p.kind === kindOf[m.phase]);
      if (!phase) { // el formato se cambió después de generar partidos
        const [base] = defaultPhases(kindOf[m.phase], {});
        phase = { id: crypto.randomUUID(), created_at: t.created_at, tournament_id: t.id, ...base, position: phases.length + 1 };
        phases.push(phase);
      }
      m.phase_id = phase.id;
    }
    for (const p of phases) {
      if (p.kind === 'groups') p.settings.groups = Object.fromEntries(teams.filter((x) => x.group_name).map((x) => [x.id, x.group_name]));
      if (p.kind === 'knockout' && p.settings.team_ids) {
        p.settings.team_ids = [...new Set(matches.filter((m) => m.phase_id === p.id && m.round === 1)
          .flatMap((m) => [m.home_team_id, m.away_team_id]).filter(Boolean))];
      }
    }
    const points = phases.find((p) => p.kind !== 'knockout');
    if (points && adjustments) points.settings.adjustments = adjustments;
    S.phases.push(...phases);
  }
  S.teams.forEach((x) => { delete x.group_name; x.club_id = null; x.logo = ''; });
  S.players.forEach((x) => { x.athlete_id = null; });
  return S;
}
