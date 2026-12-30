import { standardPoints } from './common.js';

export default {
  id: 'futsal',
  name: 'Fútbol sala',
  icon: '🥅',
  modalities: ['Futsal FIFA', 'Microfútbol'],
  scoreLabel: 'Goles',
  scoreShort: ['GF', 'GC'],
  allowDraw: true,
  defaults: {
    points: { win: 3, draw: 1, loss: 0 },
    yellowLimit: 3,
    matchMinutes: 40,
  },
  matchPoints: standardPoints,
  tiebreakers: ['pts', 'dif', 'gf', 'pg'],
  events: [
    { type: 'goal', label: 'Gol', stat: 1 },
    { type: 'own_goal', label: 'Autogol', forOpponent: true },
    { type: 'yellow', label: 'Tarjeta amarilla', discipline: 'yellow' },
    { type: 'red', label: 'Tarjeta roja', discipline: 'red' },
  ],
  statLabel: 'Goleadores',
  statUnit: 'Goles',
  knockoutTie: 'penalties',
  clock: { direction: 'up', periods: 2, periodMinutes: 20, extraMinutes: 5, extraPeriods: 2, periodName: 'tiempo', breakLabel: 'Entretiempo' },
  liveScore: 'events',
};
