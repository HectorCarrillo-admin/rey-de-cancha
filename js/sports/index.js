// Registro de deportes. Para añadir uno nuevo:
//   1. Crea js/sports/<id>.js copiando la forma de futbol.js.
//   2. Impórtalo y agrégalo a la lista SPORTS de abajo.
// Nada más cambia: tablas, fixture, estadísticas y formularios leen la definición.
//
// Forma de una definición de deporte:
// {
//   id, name, icon,
//   scoreLabel: 'Goles', scoreShort: ['GF','GC'],
//   allowDraw: boolean,
//   defaults: { points: { win, draw, loss }, yellowLimit, ... },
//   matchPoints(hs, as, settings) → [puntosLocal, puntosVisita],
//   tiebreakers: ['pts', 'dif', 'gf', ...],
//   events: [{ type, label, stat?: number, discipline?: 'yellow'|'red', forOpponent?: boolean }],
//   statLabel: 'Goleadores', statUnit: 'Goles',
//   knockoutTie: 'penalties' | 'none',
//   validateScore?(hs, as, settings) → mensaje de error | null
//   clock: { direction: 'up'|'down', periods, periodMinutes, extraMinutes, extraPeriods (0 = sin límite), periodName, breakLabel } | null
//   events[].timeout: true → tiempo muerto (no pide jugador; en la mesa detiene el reloj)
//   liveScore: 'events' (el marcador sale de los eventos) | 'sets' (puntos por set)
// }

import futbol from './futbol.js';
import futsal from './futsal.js';
import baloncesto from './baloncesto.js';
import voleibol from './voleibol.js';

const SPORTS = [futbol, futsal, baloncesto, voleibol];
const byId = new Map(SPORTS.map((s) => [s.id, s]));

export function listSports() { return SPORTS; }

/** Devuelve el deporte; si no existe, fútbol (para no romper vistas con datos viejos). */
export function getSport(id) { return byId.get(id) || futbol; }

/** Ajustes efectivos del torneo: defaults del deporte + lo guardado en tournament.settings. */
export function effectiveSettings(tournament) {
  const sport = getSport(tournament?.sport);
  const s = tournament?.settings || {};
  return {
    ...sport.defaults,
    ...s,
    points: { ...sport.defaults.points, ...(s.points || {}) },
  };
}

export { standardPoints } from './common.js';
