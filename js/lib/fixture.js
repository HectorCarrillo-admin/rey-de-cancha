// Generación de fixture. Funciones puras: reciben ids y devuelven emparejamientos,
// sin tocar la base de datos ni el DOM (fáciles de probar y reutilizar).

/**
 * Todos contra todos (método del círculo). Con número impar, un equipo descansa por fecha.
 * @returns {{round:number, home:string, away:string}[]}
 */
export function roundRobin(teamIds, { doubleRound = false } = {}) {
  const teams = [...teamIds];
  if (teams.length < 2) return [];
  if (teams.length % 2) teams.push(null); // null = descanso
  const n = teams.length;
  const rounds = n - 1;
  const out = [];
  let arr = teams.slice();

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a === null || b === null) continue;
      // Alterna localía para que cada equipo juegue de local ~la mitad de las veces.
      const swap = i === 0 ? r % 2 === 1 : i % 2 === 1;
      out.push({ round: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
    // Rotación: el primero queda fijo, el resto gira.
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }

  if (doubleRound) {
    const first = out.slice();
    for (const m of first) out.push({ round: m.round + rounds, home: m.away, away: m.home });
  }
  return out;
}

/** Equipos que descansan en cada fecha (para mostrarlo en el fixture). */
export function byesPerRound(teamIds, pairings) {
  const out = {};
  for (const m of pairings) {
    out[m.round] ??= new Set(teamIds);
    out[m.round].delete(m.home);
    out[m.round].delete(m.away);
  }
  return Object.fromEntries(Object.entries(out).map(([r, s]) => [r, [...s]]));
}

// ---------------- Eliminación directa ----------------

const nextPow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

/** Orden estándar de cabezas de serie: el 1 y el 2 solo se cruzan en la final. */
export function bracketOrder(size) {
  let order = [1, 2];
  while (order.length < size) {
    const len = order.length * 2;
    order = order.flatMap((s) => [s, len + 1 - s]);
  }
  return order;
}

export function stageLabel(teamsInRound) {
  return ({
    2: 'Final', 4: 'Semifinal', 8: 'Cuartos de final', 16: 'Octavos de final', 32: 'Dieciseisavos de final',
  })[teamsInRound] || `Ronda de ${teamsInRound}`;
}

/**
 * Primera ronda de una llave. `seededIds` va ordenado por siembra (el primero es el mejor).
 * Si el número no es potencia de 2, los mejores sembrados pasan directo ("bye", away = null).
 * @returns {{round, slot, home, away, stage, bye}[]}
 */
export function knockoutFirstRound(seededIds) {
  const size = nextPow2(seededIds.length);
  const order = bracketOrder(size);
  const out = [];
  for (let i = 0; i < order.length; i += 2) {
    const home = seededIds[order[i] - 1] ?? null;
    const away = seededIds[order[i + 1] - 1] ?? null;
    if (!home && !away) continue;
    out.push({
      round: 1, slot: i / 2, stage: stageLabel(size),
      home: home || away, away: home ? away : null, bye: !home || !away,
    });
  }
  return out;
}

/**
 * Siguiente ronda a partir de los partidos de la ronda anterior.
 * `winnerOf(match)` devuelve el id del ganador o null si aún no se define.
 * Lanza error si algún partido no tiene ganador.
 */
export function nextKnockoutRound(prevRoundMatches, winnerOf) {
  const sorted = [...prevRoundMatches].sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0));
  if (sorted.length < 2) throw new Error('La llave ya terminó: hay campeón.');
  const winners = sorted.map((m) => {
    const w = winnerOf(m);
    if (!w) throw new Error('Todos los partidos de la ronda deben tener ganador antes de avanzar.');
    return w;
  });
  const round = (sorted[0].round || 1) + 1;
  const out = [];
  for (let i = 0; i < winners.length; i += 2) {
    out.push({ round, slot: i / 2, stage: stageLabel(winners.length), home: winners[i], away: winners[i + 1] ?? null, bye: !winners[i + 1] });
  }
  return out;
}

/** Ganador de un partido de eliminación: marcador y, si hay empate, penales (extra.pen_home / pen_away). */
export function knockoutWinner(match) {
  if (match.status === 'bye') return match.home_team_id || match.away_team_id;
  if (match.status !== 'played') return null;
  const { home_score: h, away_score: a } = match;
  if (h > a) return match.home_team_id;
  if (a > h) return match.away_team_id;
  const ph = match.extra?.pen_home;
  const pa = match.extra?.pen_away;
  if (ph != null && pa != null && ph !== pa) return ph > pa ? match.home_team_id : match.away_team_id;
  return null;
}

// ---------------- Grupos ----------------

export const GROUP_LETTERS = 'ABCDEFGHIJKLMNOP'.split('');

/** Reparte equipos en `count` grupos en serpentina (A B C C B A …), conservando el orden de siembra. */
export function assignGroups(teamIds, count) {
  const groups = {};
  const letters = GROUP_LETTERS.slice(0, count);
  letters.forEach((l) => { groups[l] = []; });
  teamIds.forEach((id, i) => {
    const lap = Math.floor(i / count);
    const pos = i % count;
    const letter = letters[lap % 2 === 0 ? pos : count - 1 - pos];
    groups[letter].push(id);
  });
  return groups;
}

/**
 * Partidos interzonales: cada equipo juega contra `perPair` equipos de cada grupo rival.
 * En cada fecha un equipo juega como máximo una vez; con grupos impares, uno descansa.
 * @param {Record<string, string[]>} groups  { A: [ids], B: [ids], … }
 */
export function interzonal(groups, { perPair = 1, startRound = 1 } = {}) {
  const out = [];
  let round = startRound;
  const letters = Object.keys(groups).sort();
  const blocks = {};
  for (const p of roundRobin(letters)) (blocks[p.round] ??= []).push([p.home, p.away]);
  for (const pairs of Object.values(blocks)) {
    // Cuántas fechas necesita el bloque: el cruce con más equipos manda.
    const turns = Math.max(...pairs.map(([x, y]) => Math.min(perPair, Math.max(groups[x].length, groups[y].length))));
    for (let r = 0; r < turns; r++) {
      for (const [x, y] of pairs) {
        const size = Math.max(groups[x].length, groups[y].length);
        if (r >= size) continue;
        for (let i = 0; i < size; i++) {
          const a = groups[x][i];
          const b = groups[y][(i + r) % size];
          if (!a || !b) continue;
          const swap = (i + r) % 2 === 1;
          out.push({ round, home: swap ? b : a, away: swap ? a : b });
        }
      }
      round++;
    }
  }
  return out;
}

/**
 * Siembra para la eliminatoria desde grupos: primero todos los 1.º (A1, B1, …), luego los 2.º…
 * Con bracketOrder esto evita que dos equipos del mismo grupo se crucen en la primera ronda.
 * @param {Record<string, string[]>} rankedByGroup  { A: [idPrimero, idSegundo…], … }
 */
export function seedsFromGroups(rankedByGroup, perGroup) {
  const letters = Object.keys(rankedByGroup).sort();
  const seeds = [];
  for (let pos = 0; pos < perGroup; pos++) {
    for (const l of letters) {
      const id = rankedByGroup[l][pos];
      if (id) seeds.push(id);
    }
  }
  return seeds;
}
