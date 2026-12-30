import { standardPoints } from './common.js';

export default {
  id: 'baloncesto',
  name: 'Baloncesto',
  icon: '🏀',
  modalities: ['5x5', '3x3'],
  scoreLabel: 'Puntos',
  scoreShort: ['PF', 'PC'],
  allowDraw: false,
  defaults: {
    // Sistema FIBA: 2 por victoria, 1 por derrota jugada.
    points: { win: 2, draw: 0, loss: 1 },
    yellowLimit: 0,        // en baloncesto no hay acumulación de amarillas
    matchMinutes: 40,
  },
  matchPoints: standardPoints,
  tiebreakers: ['pts', 'pg', 'dif', 'gf'],
  events: [
    { type: 'pts3', label: 'Triple (3 pts)', stat: 3 },
    { type: 'pts2', label: 'Doble (2 pts)', stat: 2 },
    { type: 'pts1', label: 'Tiro libre (1 pt)', stat: 1 },
    { type: 'technical', label: 'Falta técnica', discipline: 'yellow' },
    { type: 'disqualifying', label: 'Falta descalificante', discipline: 'red' },
    { type: 'timeout', label: 'Tiempo muerto', timeout: true },
  ],
  statLabel: 'Máximos anotadores',
  statUnit: 'Puntos',
  knockoutTie: 'none',
  // Cuenta regresiva por cuarto, como el reloj oficial.
  clock: { direction: 'down', periods: 4, periodMinutes: 10, extraMinutes: 5, extraPeriods: 0, timeouts: true, periodName: 'cuarto', breakLabel: 'Descanso' },
  liveScore: 'events',
  validateScore(hs, as) {
    return hs === as ? 'En baloncesto no hay empates: registra el resultado tras la prórroga.' : null;
  },
};
