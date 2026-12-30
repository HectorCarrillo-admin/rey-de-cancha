// Reloj de partido en vivo: funciones puras (sin DOM ni datos).
//
// PRINCIPIO: nunca se guarda "el minuto" ni se cuenta con temporizadores.
// Se guarda cuánto tiempo se había jugado (elapsed_ms) y, si el reloj corre,
// desde qué instante (since, hora del servidor). Cualquier pantalla calcula:
//
//     tiempo = elapsed_ms + (ahora − since)
//
// Así no hay deriva acumulada: da igual que el teléfono se bloquee, la pestaña
// se duerma o alguien recargue; al volver, el cálculo vuelve a ser exacto.
// Cada acción recibe el instante `at` (ms, hora del servidor) en que se tocó
// el botón, no el instante en que se guardó: la latencia de red no altera el tiempo.
//
// matches.clock = {
//   v: 2,
//   direction: 'up' | 'down',        ascendente (fútbol) o cuenta regresiva (baloncesto)
//   periods, period_minutes,         tiempos reglamentarios
//   extra_periods, extra_minutes,    prórrogas permitidas (0 = sin límite) y su duración
//   period: 1,                       periodo actual (> periods = prórroga)
//   running: false, since: ISO|null, elapsed_ms: 0,
//   break: false,                    descanso antes de `period`
//   ended: false,
//   added: { "1": 3 },               tiempo añadido anunciado por periodo (minutos)
//   log: [{ p, start, end, played_ms }],   registro real de cada periodo
//   shootout: null | { home: [true,false…], away: […] },   tanda de penales
//   started_at: ISO,                 inicio real del partido
//   sets: [[h,a]…], set_home, set_away,    voleibol
//   rev: 0                           versión: evita que dos dispositivos se pisen
// }

const iso = (ms) => new Date(ms).toISOString();
const clone = (c) => JSON.parse(JSON.stringify(c || {}));

export function newClock(sport, settings = {}) {
  const c = sport.clock;
  const base = { v: 2, period: 1, running: false, since: null, elapsed_ms: 0, break: false, ended: false, added: {}, log: [], shootout: null, rev: 0 };
  if (!c) return { ...base, sets: [], set_home: 0, set_away: 0 };
  return {
    ...base,
    direction: c.direction,
    periods: Number(settings.periods) || c.periods,
    period_minutes: Number(settings.periodMinutes) || c.periodMinutes,
    extra_periods: c.extraPeriods ?? 2,
    extra_minutes: Number(settings.extraMinutes) || c.extraMinutes,
  };
}

/** Estado completo (rellena campos que falten en relojes guardados por versiones anteriores). */
export function normalize(clock, sport, settings) {
  return { ...newClock(sport, settings), ...clone(clock) };
}

// ---------- Cálculos ----------
export const isExtra = (c, p = c.period) => p > (c.periods || 0);

/** Duración del periodo, en minutos. */
export function periodLength(c, p = c.period) {
  return isExtra(c, p) ? (c.extra_minutes || c.period_minutes) : c.period_minutes;
}

/** Minuto en que empieza el periodo (el 2.º tiempo de 45 empieza en el 45). */
export function periodStartMinute(c, p = c.period) {
  let m = 0;
  for (let i = 1; i < p; i++) m += periodLength(c, i);
  return m;
}

/** Tiempo jugado en el periodo actual, sin límite (puede superar la duración: tiempo añadido). */
export function rawElapsedMs(c, now) {
  if (!c) return 0;
  let ms = Number(c.elapsed_ms) || 0;
  if (c.running && c.since) ms += now - Date.parse(c.since);
  return Math.max(0, ms);
}

/** Tiempo jugado para mostrar: en cuenta regresiva se detiene en la duración del periodo (00:00). */
export function elapsedMs(c, now) {
  const ms = rawElapsedMs(c, now);
  if (c?.direction === 'down' && c.period_minutes) return Math.min(ms, periodLength(c) * 60000);
  return ms;
}

/** Milisegundos que faltan para cumplir el periodo (negativo si ya se cumplió). */
export function remainingMs(c, now) {
  return periodLength(c) * 60000 - rawElapsedMs(c, now);
}

/** true si el periodo ya cumplió su duración. */
export function periodOver(c, now) {
  if (!c?.period_minutes || c.break) return false;
  return remainingMs(c, now) <= 0;
}

export function fmtMMSS(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Igual que fmtMMSS pero con décimas en el último minuto (como el reloj oficial de baloncesto). */
export function fmtCountdown(ms) {
  const t = Math.max(0, Math.ceil(ms / 100)); // décimas, redondeo hacia arriba: 0.0 solo al terminar
  if (t >= 600) return fmtMMSS(Math.ceil(ms / 1000) * 1000);
  return `${Math.floor(t / 10)}.${t % 10}`;
}

/**
 * Minuto oficial de un evento ocurrido en el instante `at`.
 * Devuelve { minute, added }: el gol en el 2.º minuto de añadido del primer tiempo es { 45, 2 } → "45+2'".
 * En el descanso se usa el final del periodo anterior.
 */
export function eventMinute(c, at) {
  if (!c?.period_minutes) return { minute: null, added: null };
  if (c.break) {
    const prev = c.period - 1;
    return { minute: Math.max(1, periodStartMinute(c, prev) + periodLength(c, prev)), added: null };
  }
  const start = periodStartMinute(c);
  const len = periodLength(c);
  const m = Math.floor(rawElapsedMs(c, at) / 60000);
  if (m >= len) {
    if (c.direction === 'down') return { minute: start + len, added: null };
    return { minute: start + len, added: Math.min(60, m - len + 1) };
  }
  return { minute: start + m + 1, added: null };
}

export function fmtEventMinute(e) {
  if (e?.minute == null) return '';
  return `${e.minute}${e.added_minute ? `+${e.added_minute}` : ''}'`;
}

/** Nombre del periodo: "1.er tiempo", "3.er cuarto", "Prórroga 1", "Set 2". */
export function periodName(sport, c) {
  if (!sport.clock) return `Set ${c?.period || 1}`;
  const p = c?.period || 1;
  if (isExtra(c, p)) {
    const n = p - c.periods;
    return `Prórroga${n > 1 || (c.extra_periods || 0) !== 1 ? ` ${n}` : ''}`;
  }
  const ord = { 1: '1.er', 2: '2.º', 3: '3.er', 4: '4.º' }[p] || `${p}.º`;
  return `${ord} ${sport.clock.periodName}`;
}

/** Tiempo añadido anunciado para el periodo actual (minutos) o 0. */
export const announcedAdded = (c) => Number(c?.added?.[c?.period]) || 0;

/** ¿Se puede jugar otra prórroga? */
export function canAddExtra(c) {
  if (!c.periods) return false;
  const played = c.period - 1 - c.periods; // prórrogas ya jugadas (estando en descanso)
  return !c.extra_periods || played < c.extra_periods;
}

/**
 * Lo que ve el público, estilo marcador de buscador:
 *   fútbol → "67'" o "45+2'" · baloncesto → "C3 · 05:12" · voleibol → "Set 3"
 */
export function liveLabel(match, sport, now) {
  const c = match.clock || {};
  if (!sport.clock) return `Set ${c.period || 1}`;
  if (c.shootout) return 'Penales';
  if (c.break) return c.period > (c.periods || 0) ? 'Fin del tiempo reglamentario' : sport.clock.breakLabel;
  if (!c.period_minutes) return 'En juego';
  const len = periodLength(c);
  if (c.direction === 'down') {
    const tag = isExtra(c) ? 'PR' : `C${c.period}`;
    return `${tag} · ${fmtMMSS(Math.ceil(Math.max(0, remainingMs(c, now)) / 1000) * 1000)}`;
  }
  const start = periodStartMinute(c);
  const m = Math.floor(rawElapsedMs(c, now) / 60000);
  if (m >= len) return `${start + len}+${m - len + 1}'`;
  return `${start + m + 1}'`;
}

/** Texto grande del reloj para la mesa de control. */
export function consoleTime(c, now) {
  if (!c?.period_minutes) return '';
  if (c.direction === 'down') return fmtCountdown(Math.max(0, remainingMs(c, now)));
  return fmtMMSS(periodStartMinute(c) * 60000 + rawElapsedMs(c, now));
}

/** Resumen del registro de tiempos: [{ name, start, end, played_ms, regular_ms }]. */
export function periodSummary(sport, c) {
  return (c.log || []).map((e) => ({
    name: periodName(sport, { ...c, period: e.p }),
    start: e.start, end: e.end, played_ms: e.played_ms ?? null,
    regular_ms: periodLength(c, e.p) * 60000,
  }));
}

// ---------- Transiciones: devuelven un estado nuevo; `at` = instante del toque (ms) ----------
const bump = (c, patch) => ({ ...c, ...patch, rev: (c.rev || 0) + 1 });

function logEntry(c) {
  return (c.log || []).find((e) => e.p === c.period);
}

/** Pone en marcha (o reanuda) el reloj. */
export function start(c, at) {
  if (c.running || c.ended || c.shootout) return c;
  const log = clone(c.log || []);
  if (!log.find((e) => e.p === c.period)) log.push({ p: c.period, start: iso(at), end: null, played_ms: null });
  return bump(c, { running: true, since: iso(at), break: false, log, started_at: c.started_at || iso(at) });
}

/** Detiene el reloj conservando el tiempo exacto jugado hasta `at`. */
export function pause(c, at) {
  if (!c.running) return c;
  return bump(c, { running: false, since: null, elapsed_ms: elapsedMs(c, at) });
}

/** Termina el periodo en el instante `at` y deja el reloj en descanso. */
export function endPeriod(c, at) {
  if (c.break) return c;
  const played = elapsedMs(c, at);
  const log = clone(c.log || []).map((e) => (e.p === c.period ? { ...e, end: iso(at), played_ms: played } : e));
  return bump(c, { running: false, since: null, elapsed_ms: 0, break: true, period: c.period + 1, log });
}

/**
 * Deshace un "Terminar periodo" tocado por error: vuelve al periodo anterior
 * con el tiempo que tenía, detenido, listo para reanudar.
 */
export function undoEndPeriod(c) {
  if (!c.break || c.period <= 1) return c;
  const prev = c.period - 1;
  const entry = (c.log || []).find((e) => e.p === prev);
  const log = clone(c.log || []).map((e) => (e.p === prev ? { ...e, end: null, played_ms: null } : e));
  return bump(c, { period: prev, break: false, running: false, since: null, elapsed_ms: entry?.played_ms ?? 0, log });
}

/** Fija el tiempo jugado del periodo actual (ajuste manual). */
export function setElapsed(c, ms, at) {
  let clean = Math.max(0, Math.round(ms));
  if (c.direction === 'down') clean = Math.min(clean, periodLength(c) * 60000);
  return bump(c, { elapsed_ms: clean, since: c.running ? iso(at) : null });
}

/** Suma o resta tiempo al reloj (±1 s, ±1 min…). En cuenta regresiva, sumar tiempo = restar jugado. */
export function nudge(c, deltaMs, at) {
  const shown = c.direction === 'down' ? -deltaMs : deltaMs;
  return setElapsed(c, rawElapsedMs(c, at) + shown, at);
}

/** Anuncia el tiempo añadido del periodo actual. */
export function announceAdded(c, minutes) {
  return bump(c, { added: { ...(c.added || {}), [c.period]: Math.max(0, Math.round(minutes)) } });
}

/** Cierra el partido en `at`: detiene el reloj y anota el fin del periodo en curso. */
export function finish(c, at) {
  let next = c;
  if (!c.break && c.period_minutes && logEntry(c)) {
    const played = elapsedMs(c, at);
    const log = clone(c.log).map((e) => (e.p === c.period && !e.end ? { ...e, end: iso(at), played_ms: played } : e));
    next = { ...c, log, elapsed_ms: played };
  }
  return bump(next, { running: false, since: null, ended: true });
}

/** Vuelve a abrir un partido terminado (reloj detenido donde quedó). */
export function reopen(c) {
  return bump(c, { ended: false, running: false, since: null });
}

// ---------- Tanda de penales ----------
export function startShootout(c, at) {
  const paused = c.running ? pause(c, at) : c;
  return bump(paused, { shootout: { home: [], away: [] } });
}

export function shootoutKick(c, side, scored) {
  const so = clone(c.shootout || { home: [], away: [] });
  so[side].push(!!scored);
  return bump(c, { shootout: so });
}

export function shootoutUndo(c) {
  const so = clone(c.shootout || { home: [], away: [] });
  // Quita el último tiro: el del equipo que más ha pateado (o el visitante si van iguales).
  const side = so.away.length >= so.home.length && so.away.length ? 'away' : 'home';
  so[side].pop();
  return bump(c, { shootout: so });
}

export function cancelShootout(c) { return bump(c, { shootout: null }); }

export function shootoutScore(c) {
  const so = c?.shootout;
  if (!so) return null;
  return { home: so.home.filter(Boolean).length, away: so.away.filter(Boolean).length };
}

/** Avance del contador de cambios (sin cambiar nada más). */
export function touch(c) { return bump(c, {}); }
