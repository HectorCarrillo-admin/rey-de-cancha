// En voleibol el marcador del partido son los SETS ganados (p. ej. 3-1).
export default {
  id: 'voleibol',
  name: 'Voleibol',
  icon: '🏐',
  modalities: ['Sala (6x6)', 'Playa (2x2)', 'Mixto'],
  scoreLabel: 'Sets',
  scoreShort: ['SF', 'SC'],
  allowDraw: false,
  defaults: {
    // Sistema FIVB: 3-0 o 3-1 → 3/0 · 3-2 → 2/1
    points: { win: 3, draw: 0, loss: 0, winTiebreak: 2, lossTiebreak: 1 },
    setsToWin: 3,
    yellowLimit: 0,
  },
  matchPoints(hs, as, settings) {
    const p = settings.points;
    const fifth = Math.min(hs, as) === settings.setsToWin - 1; // se llegó al set decisivo
    if (hs > as) return fifth ? [p.winTiebreak, p.lossTiebreak] : [p.win, p.loss];
    if (as > hs) return fifth ? [p.lossTiebreak, p.winTiebreak] : [p.loss, p.win];
    return [0, 0];
  },
  tiebreakers: ['pts', 'pg', 'dif', 'gf'],
  events: [
    { type: 'point', label: 'Punto (ataque)', stat: 1 },
    { type: 'ace', label: 'Ace (saque directo)', stat: 1 },
    { type: 'block', label: 'Bloqueo punto', stat: 1 },
    { type: 'yellow', label: 'Amonestación', discipline: 'yellow' },
    { type: 'red', label: 'Expulsión', discipline: 'red' },
    { type: 'timeout', label: 'Tiempo muerto', timeout: true },
  ],
  statLabel: 'Máximos anotadores',
  statUnit: 'Puntos',
  knockoutTie: 'none',
  // Sin reloj: en vivo se cuentan los puntos de cada set y el marcador son los sets ganados.
  clock: null,
  liveScore: 'sets',
  validateScore(hs, as, settings) {
    const max = settings.setsToWin;
    if (Math.max(hs, as) !== max || Math.min(hs, as) >= max) {
      return `Un partido termina cuando un equipo gana ${max} sets (p. ej. ${max}-1).`;
    }
    return null;
  },
};
