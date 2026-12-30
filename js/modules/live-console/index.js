// Módulo: mesa de control en vivo (para árbitros y anotadores).
// Pensada para el teléfono en la mesa: botones grandes, un toque por evento.
//
// Reglas de precisión del reloj (ver js/lib/clock.js):
//  - El instante de cada acción se toma AL TOCAR el botón, antes de diálogos o guardados.
//  - Las acciones del reloj se ponen en cola: un toque nunca se pierde aunque haya
//    otra escritura en curso.
//  - Cada cambio del reloj se guarda solo si nadie lo cambió antes (versión `rev`).
//  - El marcador se suma en el servidor de forma atómica.

import { html, mount, on, fmtDate } from '../../core/dom.js';
import {
  getMatch, getTournamentBundle, listMatchEvents, watchMatch, updateLive, saveLiveClock, addLiveEvent, removeLiveEvent,
} from '../../data/repo.js';
import { getSession } from '../../core/session.js';
import { canScore } from '../../core/permissions.js';
import { getSport, effectiveSettings } from '../../sports/index.js';
import { serverNow, timeSyncInfo } from '../../core/time.js';
import { openModal, confirmDialog, toast, toastError } from '../../core/ui.js';
import * as C from '../../lib/clock.js';
import { scoreDelta, timelineList, setsLine, shootoutView } from '../../components/live-views.js';

// ---------- Aviso sonoro y vibración al cumplirse el tiempo ----------
let audio = null;
function unlockAudio() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { /* sin audio */ }
}
function buzz() {
  try { navigator.vibrate?.([400, 150, 400]); } catch { /* opcional */ }
  if (!audio) return;
  try {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'square'; o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + 0.9);
  } catch { /* opcional */ }
}

async function view(el, ctx) {
  const first = await getMatch(ctx.params.id);
  if (ctx.stale) return;
  if (!first) {
    mount(el, html`<div class="empty"><h2>Partido no encontrado</h2><a class="btn" href="#/panel">Volver al panel</a></div>`);
    return;
  }
  const bundle = await getTournamentBundle(first.tournament_id);
  if (ctx.stale) return;
  const t = bundle.tournament;
  const { profile } = getSession();
  if (!canScore(profile, t, bundle.staff)) {
    mount(el, html`<div class="empty"><h2>Sin permiso</h2><p>Solo el staff del torneo puede usar la mesa de control.</p>
      <a class="btn" href="#/partido/${first.id}">Ver el partido</a></div>`);
    return;
  }

  const sport = getSport(t.sport);
  const settings = effectiveSettings(t);
  const sets = sport.liveScore === 'sets';
  const isKo = first.phase === 'knockout';
  const penalties = isKo && sport.knockoutTie === 'penalties';
  const teams = new Map(bundle.teams.map((x) => [x.id, x]));
  const playersById = new Map(bundle.players.map((p) => [p.id, p]));
  const defs = new Map(sport.events.map((e) => [e.type, e]));

  let match = first;
  let events = bundle.events.filter((e) => e.match_id === match.id);
  let busy = false;
  let online = true;
  const alerted = new Set(); // periodos ya avisados

  const home = () => teams.get(match.home_team_id);
  const away = () => teams.get(match.away_team_id);
  const squad = (teamId) => bundle.players.filter((p) => p.team_id === teamId && p.active);
  const clock = () => C.normalize(match.clock, sport, settings);
  const live = () => match.status === 'live';
  document.title = `Mesa: ${home()?.name} vs ${away()?.name}`;

  // Mantiene la pantalla encendida mientras la mesa está abierta (si el navegador lo permite).
  let wakeLock = null;
  const lock = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ } };
  lock();
  const onVisible = () => { if (document.visibilityState === 'visible') { lock(); refreshFromServer(); } };
  document.addEventListener('visibilitychange', onVisible);
  ctx.onCleanup(() => { document.removeEventListener('visibilitychange', onVisible); try { wakeLock?.release(); } catch { /* liberado */ } });

  // ---------- Escrituras ----------
  async function run(fn) {
    busy = true;
    el.classList.add('is-busy');
    try {
      await fn();
      online = true;
    } catch (err) {
      if (err.conflict) {
        match = err.fresh;
        toast(err.message, 'error', 6000);
      } else {
        toastError(err, 'No se guardó');
      }
      try { await reload(); online = true; } catch { online = false; }
    } finally {
      busy = false;
      el.classList.remove('is-busy');
      paint();
    }
  }
  // Cola: las acciones se ejecutan en orden y ninguna se descarta.
  let chain = Promise.resolve();
  const queue = (fn) => { chain = chain.then(() => run(fn)); return chain; };
  // Acciones que no deben repetirse por un doble toque (finalizar, iniciar…).
  const once = (fn) => (busy ? Promise.resolve() : queue(fn));

  async function reload() {
    const [m, evs] = await Promise.all([getMatch(match.id), listMatchEvents(match.id)]);
    if (m) match = m;
    events = evs;
  }
  async function refreshFromServer() {
    if (busy) return;
    try { await reload(); online = true; } catch { online = false; }
    if (!busy) paint();
  }
  const saveClock = async (next, extra = {}) => { match = await saveLiveClock(match, next, extra); };

  // ---------- Pintado ----------
  function syncBadge() {
    const { rtt } = timeSyncInfo();
    const prec = rtt == null ? '' : ` · ±${Math.max(1, Math.round(rtt / 2))} ms`;
    return html`<span class="small ${online ? 'ok-text' : 'danger-text'}" title="Precisión de la hora del servidor">${online ? `● Sincronizado${prec}` : '● Sin conexión'}</span>`;
  }

  function preMatch(c) {
    return html`
      ${sport.clock ? html`<div class="kick-config">
        <label>Periodos<input type="number" min="1" max="8" value="${c.periods}" data-cfg="periods"></label>
        <label>Minutos<input type="number" min="1" max="90" value="${c.period_minutes}" data-cfg="period_minutes"></label>
        <label>Prórroga (min)<input type="number" min="1" max="30" value="${c.extra_minutes}" data-cfg="extra_minutes"></label>
        <label>Reloj<select data-cfg="direction">
          <option value="up" ${c.direction === 'up' ? html`selected` : ''}>Ascendente</option>
          <option value="down" ${c.direction === 'down' ? html`selected` : ''}>Regresivo</option></select></label>
      </div>` : ''}
      <button class="btn primary xl block" data-act="kickoff">▶ Iniciar partido</button>`;
  }

  function shootoutPanel(c) {
    const sc = C.shootoutScore(c);
    return html`
      <h3 class="center" style="margin:.2rem 0">Tanda de penales</h3>
      ${shootoutView(c, home(), away())}
      <div class="so-grid">
        ${['home', 'away'].map((side) => html`<div>
          <div class="small strong center">${(side === 'home' ? home() : away())?.name}</div>
          <div class="so-btns">
            <button class="btn ok-btn" data-act="kick" data-side="${side}" data-scored="1">✓ Gol</button>
            <button class="btn danger" data-act="kick" data-side="${side}" data-scored="0">✗ Falla</button>
          </div></div>`)}
      </div>
      <div class="console-actions">
        <button class="btn" data-act="kick-undo">↶ Deshacer último</button>
        <button class="btn ghost" data-act="so-cancel">Cancelar tanda</button>
        <button class="btn primary" data-act="finish" ${sc.home === sc.away ? html`disabled title="La tanda no puede terminar empatada"` : ''}>Finalizar partido</button>
      </div>`;
  }

  function clockPanel() {
    const c = clock();
    if (match.status === 'scheduled') return preMatch(c);
    if (match.status === 'cancelled') {
      return html`<p class="muted small center">Partido suspendido.</p>
        ${c.log?.length ? html`<button class="btn primary block" data-act="resume-match">Reanudar partido</button>` : preMatch(c)}`;
    }
    if (match.status === 'played') {
      return html`<p class="muted small center">Partido finalizado. Puedes reabrirlo si fue un error.</p>
        <button class="btn block" data-act="reopen">Reabrir en vivo</button>`;
    }
    if (c.shootout) return shootoutPanel(c);

    if (!sport.clock) {
      // Voleibol: puntos del set actual.
      return html`
        <div class="set-board">
          <div><button class="btn xl" data-act="pt" data-team="home" data-d="1">+1</button><b>${c.set_home || 0}</b><button class="btn sm" data-act="pt" data-team="home" data-d="-1">−1</button></div>
          <div class="center"><div class="muted small">Set ${c.period}</div><div class="muted small">puntos</div></div>
          <div><button class="btn xl" data-act="pt" data-team="away" data-d="1">+1</button><b>${c.set_away || 0}</b><button class="btn sm" data-act="pt" data-team="away" data-d="-1">−1</button></div>
        </div>
        ${setsLine(match)}
        <div class="console-actions">
          <button class="btn primary" data-act="close-set">Cerrar set ${c.period}</button>
          <button class="btn danger" data-act="finish">Finalizar partido</button>
          <button class="btn ghost" data-act="suspend">Suspender</button>
        </div>`;
    }

    if (c.break) {
      const regularDone = c.period > c.periods;
      const tied = (match.home_score ?? 0) === (match.away_score ?? 0);
      const extraOk = regularDone && C.canAddExtra(c) && (isKo || !sport.allowDraw);
      return html`
        <div class="console-clock">
          <div class="muted small">${regularDone ? 'Tiempo reglamentario terminado' : `${sport.clock.breakLabel} · sigue ${C.periodName(sport, c)}`}</div>
          <div class="big-time">${C.consoleTime({ ...c, break: false }, 0)}</div>
        </div>
        <div class="console-actions">
          ${!regularDone ? html`<button class="btn primary xl" data-act="start">▶ Iniciar ${C.periodName(sport, c)}</button>` : ''}
          ${extraOk ? html`<button class="btn ${tied ? 'primary' : ''}" data-act="start">▶ Iniciar ${C.periodName(sport, c)}</button>` : ''}
          ${regularDone && penalties ? html`<button class="btn ${tied && !C.canAddExtra(c) ? 'primary' : ''}" data-act="so-start">Tanda de penales</button>` : ''}
          ${regularDone ? html`<button class="btn ${tied && (extraOk || penalties) ? 'danger' : 'primary'}" data-act="finish">Finalizar partido</button>` : ''}
          <button class="btn ghost" data-act="undo-end">↶ Reanudar ${C.periodName(sport, { ...c, period: c.period - 1 })}</button>
          ${!regularDone ? html`<button class="btn danger" data-act="finish">Finalizar partido</button>` : ''}
        </div>`;
    }

    const added = C.announcedAdded(c);
    return html`
      <div class="console-clock ${c.running ? 'running' : 'paused'}">
        <div class="muted small">${C.periodName(sport, c)} · ${c.direction === 'down' ? 'tiempo restante' : `de ${C.periodLength(c)} min`}${c.running ? '' : html` · <strong class="danger-text">EN PAUSA</strong>`}</div>
        <div class="big-time" data-console-time>${C.consoleTime(c, serverNow())}</div>
        ${added ? html`<div class="added-board">+${added}</div>` : ''}
        <div class="small over-note" data-over hidden></div>
      </div>
      <button class="btn xl block toggle ${c.running ? '' : 'primary'}" data-act="${c.running ? 'pause' : 'start'}">
        ${c.running ? '⏸ Pausar' : '▶ Reanudar'} <span class="kbd">espacio</span></button>
      <div class="nudges" role="group" aria-label="Corregir reloj">
        ${[[-60, '−1 min'], [-10, '−10 s'], [-1, '−1 s'], [1, '+1 s'], [10, '+10 s'], [60, '+1 min']].map(([d, l]) => html`<button class="btn sm" data-act="nudge" data-d="${d}">${l}</button>`)}
      </div>
      <div class="console-actions">
        ${c.direction === 'up' ? html`<button class="btn" data-act="added">⏱ Tiempo añadido${added ? ` (+${added})` : ''}</button>` : ''}
        <button class="btn" data-act="adjust">Ajustar reloj</button>
        <button class="btn" data-act="end-period">Terminar ${C.periodName(sport, c)}</button>
        <button class="btn danger" data-act="finish">Finalizar partido</button>
        <button class="btn ghost" data-act="suspend">Suspender</button>
      </div>`;
  }

  function teamPanel(side) {
    const team = side === 'home' ? home() : away();
    const enabled = live() && !clock().shootout;
    return html`<div class="team-panel" style="--team:${team?.color || '#999'}">
      <h3>${team?.name || 'Por definir'}</h3>
      <div class="ev-buttons">
        ${sport.events.map((e) => html`<button class="btn ev-btn ${e.discipline || (e.stat ? 'stat' : '')} ${e.timeout ? 'timeout' : ''}" data-ev="${e.type}" data-team="${side}" ${enabled ? '' : html`disabled`}>
          ${e.discipline ? html`<span class="card-icon ${e.discipline}"></span>` : ''}${e.forOpponent ? 'Autogol (suma al rival)' : e.label}</button>`)}
      </div>
    </div>`;
  }

  function timeLog() {
    const c = clock();
    const rows = C.periodSummary(sport, c);
    if (!rows.length) return '';
    const time = (v) => (v ? new Date(v).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
    return html`<details class="card"><summary><strong>Registro de tiempos</strong></summary>
      ${c.started_at ? html`<p class="small muted" style="margin:.5rem 0">Inicio real: ${fmtDate(c.started_at, true)}</p>` : ''}
      <div class="table-wrap"><table>
        <thead><tr><th>Periodo</th><th>Inicio</th><th>Fin</th><th class="num">Jugado</th><th class="num">Añadido</th></tr></thead>
        <tbody>${rows.map((r) => {
          const extra = r.played_ms == null ? null : r.played_ms - r.regular_ms;
          return html`<tr><td>${r.name}</td><td>${time(r.start)}</td><td>${time(r.end)}</td>
            <td class="num">${r.played_ms == null ? 'en juego' : C.fmtMMSS(r.played_ms)}</td>
            <td class="num">${extra == null ? '' : extra > 0 ? `+${C.fmtMMSS(extra)}` : '—'}</td></tr>`;
        })}</tbody></table></div></details>`;
  }

  function paint() {
    mount(el, html`
      <div class="console">
        <div class="row between console-top">
          <a href="#/panel/t/${t.id}?tab=resultados" class="small">← Resultados</a>
          ${syncBadge()}
          <a href="#/partido/${match.id}" class="small">Vista pública ↗</a>
        </div>
        <section class="scoreboard">
          <div class="sb-team"><span class="dot" style="background:${home()?.color}"></span>${home()?.name}</div>
          <div class="sb-score">${match.home_score ?? 0}<span>-</span>${match.away_score ?? 0}</div>
          <div class="sb-team"><span class="dot" style="background:${away()?.color}"></span>${away()?.name}</div>
          <div class="sb-meta small">${t.name}${live() ? html` · <span class="live-badge">En vivo</span>` : ''}
            ${live() ? html` <button class="btn ghost sm" data-act="fix-score">Corregir marcador</button>` : ''}</div>
        </section>
        <section class="card clock-panel">${clockPanel()}</section>
        <section class="team-panels">${teamPanel('home')}${teamPanel('away')}</section>
        ${sets && live() ? html`<p class="hint small center">En voleibol, los puntos con jugador suman al set actual. Usa −1 para corregir.</p>` : ''}
        <section class="card">
          <h3>Cronología</h3>
          ${timelineList(events, { sport, match, playersById, undo: live() })}
        </section>
        ${timeLog()}
      </div>`);
    tick();
  }

  // ---------- Reloj en pantalla, avisos y parada automática en 0 ----------
  function tick() {
    const c = clock();
    const now = serverNow();
    const timeEl = el.querySelector('[data-console-time]');
    if (timeEl) timeEl.textContent = C.consoleTime(c, now);
    const over = el.querySelector('[data-over]');
    const isOver = live() && !c.shootout && C.periodOver(c, now);
    if (over) {
      over.hidden = !isOver;
      if (isOver) over.textContent = c.direction === 'down' ? 'Tiempo cumplido' : `Se cumplieron los ${C.periodLength(c)} min · corre el tiempo añadido`;
    }
    if (!isOver) alerted.delete(c.period); // si se corrigió el reloj hacia atrás, vuelve a avisar
    if (isOver && c.running && !alerted.has(c.period)) {
      alerted.add(c.period);
      buzz();
      // Cuenta regresiva: se detiene sola exactamente en 0, en el instante en que se cumplió.
      if (c.direction === 'down') {
        const zeroAt = Date.parse(c.since) + (C.periodLength(c) * 60000 - c.elapsed_ms);
        queue(async () => {
          const cur = clock();
          if (!cur.running || cur.period !== c.period) return;
          try { await saveClock(C.pause(cur, zeroAt)); } catch (e) { if (!e.conflict) throw e; match = e.fresh; }
        });
      }
    }
  }
  const timer = setInterval(tick, 100);
  // Respaldo por si se pierde algún aviso en tiempo real.
  const poll = setInterval(() => { if (live()) refreshFromServer(); }, 20000);
  ctx.onCleanup(() => { clearInterval(timer); clearInterval(poll); });

  // ---------- Acciones ----------
  const ACTIONS = {
    kickoff: () => once(async () => {
      const base = C.newClock(sport, settings);
      el.querySelectorAll('[data-cfg]').forEach((i) => {
        const v = i.dataset.cfg === 'direction' ? i.value : Number(i.value);
        if (v) base[i.dataset.cfg] = v;
      });
      const at = serverNow();
      const next = sport.clock ? C.start(base, at) : C.touch(base);
      await saveClock(next, { status: 'live', home_score: match.home_score ?? 0, away_score: match.away_score ?? 0 });
      toast('¡Partido en vivo!', 'ok');
    }),
    start: (_b, at) => queue(() => saveClock(C.start(clock(), at))),
    pause: (_b, at) => queue(() => saveClock(C.pause(clock(), at))),
    nudge: (b, at) => queue(() => saveClock(C.nudge(clock(), Number(b.dataset.d) * 1000, at))),
    'end-period': async (_b, at) => {
      const name = C.periodName(sport, clock());
      if (!await confirmDialog(`¿Terminar el ${name}? El tiempo se detiene en el instante en que tocaste el botón.`, { okLabel: 'Terminar', danger: false })) return;
      queue(() => saveClock(C.endPeriod(clock(), at)));
    },
    'undo-end': async () => {
      if (!await confirmDialog('¿Volver al periodo anterior? El reloj queda detenido donde terminó, listo para reanudar.', { okLabel: 'Volver', danger: false })) return;
      queue(() => saveClock(C.undoEndPeriod(clock())));
    },
    added: async () => {
      const cur = C.announcedAdded(clock());
      await openModal({
        title: 'Tiempo añadido',
        body: html`<p class="small muted">Minutos que anuncia el árbitro para el ${C.periodName(sport, clock())}. El público los ve junto al reloj.</p>
          <div class="pick-grid added-grid">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15].map((m) => html`<button type="button" class="btn pick ${m === cur ? 'primary' : ''}" data-pick="${m}"><b>${m ? `+${m}` : '0'}</b>${m ? 'min' : 'sin añadido'}</button>`)}</div>`,
        onOpen(form, close) {
          form.addEventListener('click', (e) => {
            const b = e.target.closest('[data-pick]');
            if (!b) return;
            close();
            queue(() => saveClock(C.announceAdded(clock(), Number(b.dataset.pick))));
          });
        },
      });
    },
    adjust: async (_b, at) => {
      const c = clock();
      const shown = c.direction === 'down' ? C.remainingMs(c, at) : C.periodStartMinute(c) * 60000 + C.rawElapsedMs(c, at);
      const safe = Math.max(0, shown);
      await openModal({
        title: 'Ajustar reloj',
        body: html`<p class="small muted">${c.direction === 'down' ? 'Tiempo restante' : 'Tiempo de partido'} del ${C.periodName(sport, c)}, en el momento en que tocaste «Ajustar».
          ${c.running ? ' El reloj sigue corriendo desde ese valor.' : ''}</p>
          <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr">
            <div class="field"><label for="adj-m">Min</label><input id="adj-m" name="m" type="number" min="0" max="200" value="${Math.floor(safe / 60000)}"></div>
            <div class="field"><label for="adj-s">Seg</label><input id="adj-s" name="s" type="number" min="0" max="59" value="${Math.floor(safe / 1000) % 60}"></div>
            <div class="field"><label for="adj-d">Décimas</label><input id="adj-d" name="d" type="number" min="0" max="9" value="${Math.floor(safe / 100) % 10}"></div>
          </div>`,
        submitLabel: 'Ajustar',
        onSubmit: (v) => {
          const target = ((v.m || 0) * 60 + (v.s || 0)) * 1000 + (v.d || 0) * 100;
          const inPeriod = c.direction === 'down' ? C.periodLength(c) * 60000 - target : target - C.periodStartMinute(c) * 60000;
          if (inPeriod < 0) throw new Error(c.direction === 'down' ? `El máximo es ${C.periodLength(c)}:00` : 'Ese tiempo es anterior al inicio del periodo');
          // Se aplica como si se hubiera fijado en el instante `at` (lo que corrió mientras escribías se suma).
          queue(() => saveClock(C.setElapsed(clock(), inPeriod + (clock().running ? serverNow() - at : 0), serverNow())));
        },
      });
    },
    finish: async (_b, at) => {
      if (busy) return;
      const hs = match.home_score ?? 0;
      const as = match.away_score ?? 0;
      const c = clock();
      const err = sport.validateScore?.(hs, as, settings);
      if (err) { toast(err, 'error', 6000); return; }
      const extra = { ...(match.extra || {}) };
      delete extra.pen_home; delete extra.pen_away;
      if (isKo && hs === as) {
        if (!penalties) { toast('En eliminación directa debe haber un ganador: juega la prórroga.', 'error', 6000); return; }
        const so = C.shootoutScore(c);
        let pens = so && so.home !== so.away ? { h: so.home, a: so.away } : null;
        if (!pens) {
          pens = await openModal({
            title: 'Resultado de los penales',
            body: html`<p class="small muted">Empate en eliminatoria. Indica cómo terminó la tanda (o usa «Tanda de penales» para registrarla tiro a tiro).</p>
              <div class="form-grid" style="grid-template-columns:1fr 1fr">
              <div class="field"><label for="pn-h">${home()?.name}</label><input id="pn-h" name="h" type="number" min="0" max="99" required></div>
              <div class="field"><label for="pn-a">${away()?.name}</label><input id="pn-a" name="a" type="number" min="0" max="99" required></div></div>`,
            submitLabel: 'Guardar penales',
            onSubmit: (v) => {
              if (v.h == null || v.a == null || v.h === v.a) throw new Error('Indica los penales sin empate');
              return v;
            },
          });
          if (!pens || pens === true) return;
        }
        extra.pen_home = pens.h; extra.pen_away = pens.a;
      }
      const pen = extra.pen_home != null ? ` (penales ${extra.pen_home}-${extra.pen_away})` : '';
      if (!await confirmDialog(`¿Finalizar ${home()?.name} ${hs} - ${as} ${away()?.name}${pen}? El resultado contará en la tabla.`, { okLabel: 'Finalizar' })) return;
      once(async () => {
        await saveClock(C.finish(clock(), at), { status: 'played', home_score: hs, away_score: as, extra });
        toast('Partido finalizado', 'ok');
      });
    },
    suspend: async (_b, at) => {
      if (!await confirmDialog('¿Suspender el partido? El reloj se detiene y el partido no cuenta en la tabla. Podrás reanudarlo después.', { okLabel: 'Suspender' })) return;
      once(() => saveClock(C.pause(clock(), at), { status: 'cancelled' }));
    },
    'resume-match': () => once(() => saveClock(C.touch(clock()), { status: 'live' })),
    reopen: async () => {
      if (!await confirmDialog('¿Reabrir el partido en vivo? Dejará de contar en la tabla hasta que lo finalices de nuevo.', { okLabel: 'Reabrir', danger: false })) return;
      once(() => saveClock(C.reopen(clock()), { status: 'live' }));
    },
    'fix-score': async () => {
      await openModal({
        title: 'Corregir marcador',
        body: html`<p class="small muted">Úsalo solo si el marcador no coincide. Los eventos no cambian.</p>
          <div class="form-grid" style="grid-template-columns:1fr 1fr">
            <div class="field"><label for="fx-h">${home()?.name}</label><input id="fx-h" name="h" type="number" min="0" max="999" value="${match.home_score ?? 0}"></div>
            <div class="field"><label for="fx-a">${away()?.name}</label><input id="fx-a" name="a" type="number" min="0" max="999" value="${match.away_score ?? 0}"></div></div>`,
        submitLabel: 'Guardar',
        onSubmit: (v) => { queue(async () => { match = await updateLive(match, { home_score: v.h ?? 0, away_score: v.a ?? 0 }); }); },
      });
    },
    // Penales
    'so-start': (_b, at) => queue(() => saveClock(C.startShootout(clock(), at))),
    kick: (b) => queue(() => saveClock(C.shootoutKick(clock(), b.dataset.side, b.dataset.scored === '1'))),
    'kick-undo': () => queue(() => saveClock(C.shootoutUndo(clock()))),
    'so-cancel': async () => {
      if (!await confirmDialog('¿Cancelar la tanda? Se borran los tiros registrados.', { okLabel: 'Cancelar tanda' })) return;
      queue(() => saveClock(C.cancelShootout(clock())));
    },
    // Voleibol
    pt: (b) => queue(async () => {
      const c = clock();
      const key = b.dataset.team === 'home' ? 'set_home' : 'set_away';
      await saveClock(C.touch({ ...c, [key]: Math.max(0, (c[key] || 0) + Number(b.dataset.d)) }));
    }),
    'close-set': async () => {
      const c = clock();
      const h = c.set_home || 0;
      const a = c.set_away || 0;
      if (h === a) { toast('El set no puede cerrarse empatado', 'error'); return; }
      if (!await confirmDialog(`¿Cerrar el set ${c.period} ${h}-${a}?`, { okLabel: 'Cerrar set', danger: false })) return;
      queue(async () => {
        const cur = clock();
        const hh = cur.set_home || 0;
        const aa = cur.set_away || 0;
        const next = C.touch({ ...cur, sets: [...(cur.sets || []), [hh, aa]], set_home: 0, set_away: 0, period: cur.period + 1 });
        const hs = (match.home_score ?? 0) + (hh > aa ? 1 : 0);
        const as = (match.away_score ?? 0) + (aa > hh ? 1 : 0);
        await saveClock(next, { home_score: hs, away_score: as });
        if (Math.max(hs, as) >= (settings.setsToWin || 3)) toast('Un equipo ya ganó el partido: pulsa «Finalizar partido».', 'ok', 6000);
      });
    },
  };

  // ---------- Eventos de jugador ----------
  async function pickPlayer(teamId, def) {
    let chosen;
    await openModal({
      title: def.label,
      body: html`<p class="small muted">${teams.get(teamId)?.name}: ¿quién fue?</p>
        <div class="pick-grid">
          ${squad(teamId).map((p) => html`<button type="button" class="btn pick" data-pick="${p.id}"><b>${p.number ?? ''}</b>${p.full_name}</button>`)}
          <button type="button" class="btn pick ghost-border" data-pick="">Sin jugador</button>
        </div>`,
      onOpen(form, close) {
        form.addEventListener('click', (e) => {
          const b = e.target.closest('[data-pick]');
          if (!b) return;
          chosen = b.dataset.pick;
          close();
        });
      },
    });
    return chosen; // undefined = canceló; '' = sin jugador
  }

  async function addEvent(btn, at) {
    if (!live()) return;
    const def = defs.get(btn.dataset.ev);
    const teamId = btn.dataset.team === 'home' ? match.home_team_id : match.away_team_id;
    // El minuto se fija en el instante del toque, no cuando se elige al jugador.
    const { minute, added } = sport.clock ? C.eventMinute(clock(), at) : { minute: null, added: null };
    let playerId = null;
    if (def.timeout) {
      // Tiempo muerto: detiene el reloj en el instante del toque.
      if (clock().running) queue(() => saveClock(C.pause(clock(), at)));
    } else {
      const picked = await pickPlayer(teamId, def);
      if (picked === undefined) return;
      playerId = picked || null;
    }
    queue(async () => {
      const ev = { team_id: teamId, player_id: playerId, type: def.type, value: 1, minute, added_minute: added };
      const delta = scoreDelta(ev, def, match);
      if (sets && (delta[0] || delta[1])) {
        const c = clock();
        await saveClock(C.touch({ ...c, set_home: (c.set_home || 0) + Math.sign(delta[0]), set_away: (c.set_away || 0) + Math.sign(delta[1]) }));
      }
      const res = await addLiveEvent(match, ev, sets ? [0, 0] : delta);
      match = res.match;
      events = [...events, res.event];
    });
  }

  async function undo(id) {
    const ev = events.find((e) => e.id === id);
    if (!ev || !await confirmDialog('¿Quitar este evento? Si sumó al marcador, se descuenta.', { okLabel: 'Quitar' })) return;
    queue(async () => {
      const delta = sets ? [0, 0] : scoreDelta(ev, defs.get(ev.type), match);
      match = await removeLiveEvent(match, id, delta);
      events = events.filter((e) => e.id !== id);
    });
  }

  // El instante se captura en el mismo toque, antes de cualquier diálogo o espera.
  on(el, 'click', '[data-act]', (_e, btn) => { const at = serverNow(); unlockAudio(); ACTIONS[btn.dataset.act]?.(btn, at); });
  on(el, 'click', '[data-ev]', (_e, btn) => { const at = serverNow(); unlockAudio(); addEvent(btn, at); });
  on(el, 'click', '[data-undo]', (_e, btn) => undo(btn.dataset.undo));

  // Barra espaciadora: pausar / reanudar (útil con portátil en la mesa).
  const onKey = (e) => {
    if (e.code !== 'Space' || e.repeat || document.getElementById('modal')?.open) return;
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
    const c = clock();
    if (!live() || !sport.clock || c.break || c.shootout) return;
    e.preventDefault();
    const at = serverNow();
    (c.running ? ACTIONS.pause : ACTIONS.start)(null, at);
  };
  document.addEventListener('keydown', onKey);
  ctx.onCleanup(() => document.removeEventListener('keydown', onKey));

  // Otro dispositivo cambió el partido: sincroniza.
  const stop = watchMatch(match.id, async ({ row }) => {
    if (busy || !row) return;
    if ((row.clock?.rev ?? 0) === (match.clock?.rev ?? 0) && row.status === match.status
      && row.home_score === match.home_score && row.away_score === match.away_score) {
      // Mismo estado del partido, pero puede haber un evento nuevo de otra mesa.
      try { events = await listMatchEvents(match.id); } catch { /* reintento con el respaldo */ }
      if (!busy) paint();
      return;
    }
    await refreshFromServer();
  });
  ctx.onCleanup(stop);

  paint();
}

export default {
  id: 'live-console',
  routes: [{ path: '/panel/partido/:id', view, auth: true, title: 'Mesa de control' }],
};
