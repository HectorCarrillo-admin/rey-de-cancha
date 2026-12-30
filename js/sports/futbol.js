import { standardPoints } from './common.js';

export default {
  id: 'futbol',
  name: 'Fútbol',
  icon: '⚽',
  modalities: ['Fútbol 11', 'Fútbol 9', 'Fútbol 8', 'Fútbol 7', 'Fútbol 6', 'Fútbol 5'],
  scoreLabel: 'Goles',
  scoreShort: ['GF', 'GC'],
  allowDraw: true,
  defaults: {
    points: { win: 3, draw: 1, loss: 0 },
    yellowLimit: 5,        // amarillas acumuladas que generan 1 fecha de suspensión
    matchMinutes: 90,
  },
  matchPoints: standardPoints,
  tiebreakers: ['pts', 'dif', 'gf', 'pg'],
  events: [
    { type: 'goal', label: 'Gol', stat: 1 },
    { type: 'penalty_goal', label: 'Gol de penal', stat: 1 },
    { type: 'own_goal', label: 'Autogol', forOpponent: true },
    { type: 'yellow', label: 'Tarjeta amarilla', discipline: 'yellow' },
    { type: 'red', label: 'Tarjeta roja', discipline: 'red' },
  ],
  statLabel: 'Goleadores',
  statUnit: 'Goles',
  knockoutTie: 'penalties',
  // Reloj del partido en vivo (el torneo puede cambiar la duración en sus ajustes).
  clock: { direction: 'up', periods: 2, periodMinutes: 45, extraMinutes: 15, extraPeriods: 2, periodName: 'tiempo', breakLabel: 'Entretiempo' },
  liveScore: 'events',
};
