// Pruebas del reloj de partido. Ejecutar:  node tests/clock.test.mjs
// No necesita instalar nada.

import * as C from '../js/lib/clock.js';

let fails = 0;
let count = 0;
function eq(actual, expected, name) {
  count++;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) { fails++; console.log(`FALLA  ${name}\n       esperado ${JSON.stringify(expected)}\n       obtenido ${JSON.stringify(actual)}`); }
}

const FUT = { clock: { direction: 'up', periods: 2, periodMinutes: 45, extraMinutes: 15, extraPeriods: 2, periodName: 'tiempo', breakLabel: 'Entretiempo' } };
const BAS = { clock: { direction: 'down', periods: 4, periodMinutes: 10, extraMinutes: 5, extraPeriods: 0, periodName: 'cuarto', breakLabel: 'Descanso' } };
const VOL = { clock: null };
const T0 = Date.parse('2026-06-01T15:00:00.000Z');
const S = 1000; const M = 60000;
const label = (c, sport, at) => C.liveLabel({ clock: c }, sport, at);

// ---- Configuración ----
let c = C.newClock(FUT, { periodMinutes: 25 });
eq([c.periods, c.period_minutes, c.extra_minutes, c.extra_periods, c.direction], [2, 25, 15, 2, 'up'], 'config desde ajustes del torneo');
eq(C.newClock(FUT).period_minutes, 45, 'config por defecto');

// ---- Arranque y minuto mostrado ----
c = C.start(C.newClock(FUT), T0);
eq(c.started_at, new Date(T0).toISOString(), 'hora de inicio registrada');
eq(label(c, FUT, T0), "1'", 'segundo 0 = minuto 1');
eq(label(c, FUT, T0 + 59999), "1'", '59,999 s sigue en el minuto 1');
eq(label(c, FUT, T0 + 60000), "2'", '60 s exactos = minuto 2');
eq(label(c, FUT, T0 + 44 * M + 59 * S), "45'", 'final del minuto 45');
eq(label(c, FUT, T0 + 45 * M), "45+1'", 'empieza el añadido');
eq(label(c, FUT, T0 + 47 * M + 30 * S), "45+3'", 'añadido avanzado');
eq(C.consoleTime(c, T0 + 47 * M + 30 * S), '47:30', 'mesa muestra tiempo real jugado');
eq(C.periodOver(c, T0 + 45 * M - 1), false, 'aún no se cumple el periodo');
eq(C.periodOver(c, T0 + 45 * M), true, 'periodo cumplido');

// ---- Pausas: el tiempo detenido no cuenta, sin deriva ----
let p = c;
let at = T0;
let played = 0;
for (let i = 0; i < 50; i++) {        // 50 ciclos de jugar 37,3 s y parar 11,9 s
  at += 37300; played += 37300;
  p = C.pause(p, at);
  at += 11900;
  p = C.start(p, at);
}
eq(C.rawElapsedMs(p, at), played, '50 pausas y reanudaciones: tiempo exacto al milisegundo');
eq(C.rawElapsedMs(C.pause(p, at + 1), at + 999999), played + 1, 'en pausa el reloj no avanza');
eq(C.start(C.start(c, T0 + 5 * S), T0 + 9 * S).since, c.since, 'reanudar dos veces no reinicia el reloj');
eq(C.pause(C.pause(c, T0 + 5 * S), T0 + 9 * S).elapsed_ms, 5000, 'pausar dos veces no cambia el tiempo');

// ---- Fin de periodo y registro ----
let e = C.endPeriod(c, T0 + 47 * M + 12 * S);
eq([e.period, e.break, e.running, e.elapsed_ms], [2, true, false, 0], 'fin del 1.er tiempo');
eq(e.log[0].played_ms, 47 * M + 12 * S, 'registro: tiempo jugado del 1.er tiempo con añadido');
eq(e.log[0].end, new Date(T0 + 47 * M + 12 * S).toISOString(), 'registro: hora de fin');
eq(label(e, FUT, T0 + 50 * M), 'Entretiempo', 'descanso');
eq(C.eventMinute(e, T0 + 50 * M), { minute: 45, added: null }, 'evento en el descanso = final del 1.er tiempo');
eq(C.endPeriod(e, T0 + 51 * M), e, 'terminar un periodo en descanso no hace nada');
let h2 = C.start(e, T0 + 62 * M);
eq(label(h2, FUT, T0 + 62 * M), "46'", '2.º tiempo empieza en el 46');
eq(C.consoleTime(h2, T0 + 62 * M + 30 * S), '45:30', 'mesa 2.º tiempo');
eq(label(h2, FUT, T0 + 62 * M + 46 * M), "90+2'", 'añadido del 2.º tiempo');
eq(h2.log.length, 2, 'registro del 2.º tiempo creado');

// ---- Deshacer "Terminar periodo" ----
let u = C.undoEndPeriod(e);
eq([u.period, u.break, u.running, u.elapsed_ms, u.log[0].end], [1, false, false, 47 * M + 12 * S, null], 'deshacer fin de periodo recupera el tiempo');
eq(C.consoleTime(C.start(u, T0 + 70 * M), T0 + 70 * M + 8 * S), '47:20', 'y se puede reanudar donde iba');
eq(C.undoEndPeriod(c), c, 'sin descanso no hay nada que deshacer');

// ---- Minuto de los eventos ----
eq(C.eventMinute(c, T0 + 12 * M + 1), { minute: 13, added: null }, 'evento minuto 13');
eq(C.eventMinute(c, T0 + 46 * M + 10 * S), { minute: 45, added: 2 }, 'evento en 45+2');
eq(C.eventMinute(h2, T0 + 62 * M + 46 * M), { minute: 90, added: 2 }, 'evento en 90+2');
eq(C.fmtEventMinute({ minute: 45, added_minute: 2 }), "45+2'", 'formato 45+2');
eq(C.fmtEventMinute({ minute: 47, added_minute: null }), "47'", 'formato 47');

// ---- Prórroga ----
let x = C.endPeriod(h2, T0 + 110 * M);
eq([x.period, C.canAddExtra(x)], [3, true], 'puede jugarse prórroga');
x = C.start(x, T0 + 115 * M);
eq(C.periodName(FUT, x), 'Prórroga 1', 'nombre de la prórroga');
eq(label(x, FUT, T0 + 115 * M + 30 * S), "91'", 'prórroga empieza en el 91');
eq(label(x, FUT, T0 + 115 * M + 15 * M), "105+1'", 'añadido de la 1.ª prórroga');
x = C.start(C.endPeriod(x, T0 + 131 * M), T0 + 132 * M);
eq(label(x, FUT, T0 + 132 * M), "106'", '2.ª prórroga empieza en el 106');
x = C.endPeriod(x, T0 + 148 * M);
eq(C.canAddExtra(x), false, 'no hay 3.ª prórroga en fútbol');

// ---- Tiempo añadido anunciado ----
let a = C.announceAdded(c, 4);
eq(C.announcedAdded(a), 4, 'añadido anunciado');
eq(C.announcedAdded(C.endPeriod(a, T0 + 50 * M)), 0, 'el anuncio es por periodo');

// ---- Ajustes manuales ----
let adj = C.setElapsed(c, 30 * M, T0 + 10 * M);
eq(C.consoleTime(adj, T0 + 10 * M), '30:00', 'ajuste a 30:00');
eq(C.consoleTime(adj, T0 + 10 * M + 5 * S), '30:05', 'sigue corriendo tras el ajuste');
eq(C.consoleTime(C.nudge(c, -10 * S, T0 + 60 * S), T0 + 60 * S), '00:50', 'restar 10 s');
eq(C.consoleTime(C.nudge(c, -5 * M, T0 + 60 * S), T0 + 60 * S), '00:00', 'nunca negativo');

// ---- Cuenta regresiva (baloncesto) ----
let b = C.start(C.newClock(BAS), T0);
eq(C.consoleTime(b, T0), '10:00', 'cuarto completo');
eq(C.consoleTime(b, T0 + 1), '10:00', 'muestra 10:00 hasta completar el primer segundo');
eq(C.consoleTime(b, T0 + 1000), '09:59', 'un segundo después');
eq(C.consoleTime(b, T0 + 9 * M), '01:00', 'último minuto');
eq(C.consoleTime(b, T0 + 9 * M + 50), '01:00', 'redondeo hacia arriba: 59,95 s se ve 1:00');
eq(C.consoleTime(b, T0 + 9 * M + 100), '59.9', 'décimas en el último minuto');
eq(C.consoleTime(b, T0 + 10 * M - 1), '0.1', 'casi cero');
eq(C.consoleTime(b, T0 + 10 * M), '0.0', 'cero exacto');
eq(C.consoleTime(b, T0 + 11 * M), '0.0', 'no baja de cero');
eq(label(b, BAS, T0 + 4 * M + 48 * S), 'C1 · 05:12', 'etiqueta pública');
eq(C.pause(b, T0 + 12 * M).elapsed_ms, 10 * M, 'pausar después de cero guarda el cuarto exacto');
eq(C.eventMinute(b, T0 + 3 * M + 1), { minute: 4, added: null }, 'evento en baloncesto');
eq(C.eventMinute(b, T0 + 11 * M), { minute: 10, added: null }, 'sin añadido en baloncesto');
eq(C.consoleTime(C.nudge(C.pause(b, T0 + 5 * M), 10 * S, T0 + 5 * M), T0 + 5 * M), '05:10', 'sumar 10 s al tiempo restante');
let bx = C.newClock(BAS); bx.period = 5; bx.break = true;
eq([C.canAddExtra(bx), C.periodName(BAS, bx)], [true, 'Prórroga 1'], 'prórrogas ilimitadas en baloncesto');

// ---- Finalizar ----
let f = C.finish(c, T0 + 20 * M);
eq([f.running, f.ended, f.log[0].played_ms], [false, true, 20 * M], 'finalizar anota el tiempo jugado');
eq(C.start(f, T0 + 21 * M), f, 'un partido terminado no arranca');
eq(C.reopen(f).ended, false, 'reabrir');

// ---- Penales ----
let so = C.startShootout(c, T0 + 30 * M);
eq([so.running, so.elapsed_ms], [false, 30 * M], 'la tanda detiene el reloj');
so = C.shootoutKick(so, 'home', true); so = C.shootoutKick(so, 'away', false); so = C.shootoutKick(so, 'home', true);
eq(C.shootoutScore(so), { home: 2, away: 0 }, 'marcador de penales');
so = C.shootoutUndo(so);
eq([so.shootout.home.length, so.shootout.away.length], [1, 1], 'deshacer el último penal');
eq(label(so, FUT, 0), 'Penales', 'etiqueta penales');

// ---- Versiones (evitan que dos dispositivos se pisen) ----
eq([c.rev, C.pause(c, T0 + 1).rev, C.touch(c).rev], [1, 2, 2], 'cada cambio sube la versión');

// ---- Voleibol ----
eq(label({ period: 3 }, VOL, 0), 'Set 3', 'voleibol');

// ---- Relojes guardados por la versión anterior ----
const old = { direction: 'up', periods: 2, period_minutes: 25, period: 1, running: true, since: new Date(T0).toISOString(), elapsed_ms: 0, rev: 1 };
const n = C.normalize(old, FUT, {});
eq([n.period_minutes, Array.isArray(n.log), C.consoleTime(n, T0 + 90 * S)], [25, true, '01:30'], 'reloj antiguo sigue funcionando');

console.log(`\n${count - fails}/${count} pruebas correctas${fails ? ` · ${fails} FALLAS` : ''}`);
process.exit(fails ? 1 : 0);
