// Pestaña Fixture: genera y edita los partidos de cada fase del torneo.

import { html, mount, on, formToObject, toLocalInput } from '../../../core/dom.js';
import { replaceMatches, addMatches, updateMatch, deleteMatch } from '../../../data/repo.js';
import { openModal, confirmDialog, toast, toastError, withBusy } from '../../../core/ui.js';
import { roundRobin, knockoutFirstRound, nextKnockoutRound, knockoutWinner, interzonal } from '../../../lib/fixture.js';
import { PHASE_KINDS, phaseTeams, phaseMatches, phaseGroups, groupOf } from '../../../lib/phases.js';
import { shuffle } from '../../../lib/shuffle.js';
import { matchList } from '../../../components/views.js';

const todayISO = () => new Date().toISOString().slice(0, 10);

function scheduleFields(t, id = 'sc') {
  return html`<div class="form-grid">
    <div class="field"><label for="${id}-date">Primera fecha</label><input id="${id}-date" type="date" name="start" value="${t.start_date || todayISO()}"></div>
    <div class="field"><label for="${id}-time">Hora del primer partido</label><input id="${id}-time" type="time" name="time" value="15:00"></div>
    <div class="field"><label for="${id}-gap">Minutos entre partidos</label><input id="${id}-gap" type="number" name="gap" min="0" max="600" value="90"></div>
    <div class="field"><label for="${id}-days">Días entre fechas</label><input id="${id}-days" type="number" name="days" min="1" max="60" value="7"></div>
    <div class="field" style="grid-column:1/-1"><label for="${id}-venue">Sede por defecto</label><input id="${id}-venue" name="venue" value="${t.location || ''}"></div>
  </div>`;
}

/** Devuelve una función (ronda, índice) → fecha ISO según las opciones del formulario. */
function scheduler(opts, first = 1) {
  if (!opts.start) return () => null;
  const [h, m] = (opts.time || '15:00').split(':').map(Number);
  // `first` es la primera ronda que se genera: esa cae en la fecha elegida.
  return (round, idx) => {
    const d = new Date(`${opts.start}T00:00:00`);
    d.setDate(d.getDate() + (round - first) * (Number(opts.days) || 7));
    d.setHours(h, m + idx * (Number(opts.gap) || 0), 0, 0);
    return d.toISOString();
  };
}

/** Convierte emparejamientos en filas de partidos, numerando el orden dentro de cada ronda. */
function toRows(t, pairings, base, opts) {
  const when = scheduler(opts, Math.min(...pairings.map((p) => p.round)));
  const perRound = {};
  return pairings.map((p) => {
    const idx = perRound[p.round] = (perRound[p.round] ?? -1) + 1;
    return {
      tournament_id: t.id, venue: opts.venue || '', round: p.round,
      home_team_id: p.home, away_team_id: p.away ?? null,
      scheduled_at: p.bye ? null : when(p.round, idx),
      status: p.bye ? 'bye' : 'scheduled',
      bracket_slot: p.slot ?? null, stage_label: p.stage || '',
      group_name: p.group || '',
      ...base,
    };
  });
}

function matchFields(m, { teams, letters }) {
  const teamOpts = (sel) => html`<option value="">Por definir</option>${teams.map((tm) => html`<option value="${tm.id}" ${tm.id === sel ? html`selected` : ''}>${tm.name}</option>`)}`;
  return html`<div class="form-grid">
    <div class="field"><label for="mf-home">Local</label><select id="mf-home" name="home_team_id">${teamOpts(m.home_team_id)}</select></div>
    <div class="field"><label for="mf-away">Visitante</label><select id="mf-away" name="away_team_id">${teamOpts(m.away_team_id)}</select></div>
    <div class="field"><label for="mf-round">Fecha / ronda nº</label><input id="mf-round" type="number" name="round" min="1" max="200" required value="${m.round || 1}"></div>
    ${m.phase === 'group' ? html`<div class="field"><label for="mf-group">Grupo</label><select id="mf-group" name="group_name">
      ${letters.map((g) => html`<option value="${g}" ${m.group_name === g ? html`selected` : ''}>Grupo ${g}</option>`)}
      <option value="" ${m.group_name ? '' : html`selected`}>Interzonal (grupos distintos)</option></select></div>` : ''}
    ${m.phase === 'knockout' ? html`<div class="field"><label for="mf-stage">Etapa</label><input id="mf-stage" name="stage_label" value="${m.stage_label || ''}" placeholder="Semifinal"></div>` : ''}
    <div class="field"><label for="mf-when">Día y hora</label><input id="mf-when" type="datetime-local" name="scheduled_at" value="${toLocalInput(m.scheduled_at)}"></div>
    <div class="field"><label for="mf-venue">Sede / cancha</label><input id="mf-venue" name="venue" value="${m.venue || ''}"></div>
    <div class="field"><label for="mf-ref">Árbitro</label><input id="mf-ref" name="referee" value="${m.referee || ''}"></div>
  </div>`;
}

/** Valida que el grupo elegido coincida con los equipos: si no, la tabla quedaría mal. */
function checkGroup(v, phase) {
  if (phase.kind !== 'groups' || !v.home_team_id || !v.away_team_id) return;
  const [a, b] = [groupOf(phase, v.home_team_id), groupOf(phase, v.away_team_id)];
  if (v.group_name && (a !== v.group_name || b !== v.group_name)) throw new Error(`Los dos equipos deben ser del grupo ${v.group_name}. Si son de grupos distintos, elige «Interzonal».`);
  if (!v.group_name && a === b) throw new Error('Un partido interzonal enfrenta equipos de grupos distintos');
}

function cleanMatch(v, phase) {
  if (v.home_team_id && v.home_team_id === v.away_team_id) throw new Error('Un equipo no puede jugar contra sí mismo');
  checkGroup(v, phase);
  return {
    ...v,
    home_team_id: v.home_team_id || null,
    away_team_id: v.away_team_id || null,
    scheduled_at: v.scheduled_at ? new Date(v.scheduled_at).toISOString() : null,
  };
}

export default {
  id: 'fixture',
  label: 'Fixture',
  render(el, { bundle, teamsById, reload }) {
    const { tournament: t, phases } = bundle;
    if (!phases.length) {
      mount(el, html`<div class="empty">Primero crea una fase en <a href="#/panel/t/${t.id}?tab=fases">Fases</a>.</div>`);
      return;
    }
    const wanted = new URLSearchParams(location.hash.split('?')[1] || '').get('fase');
    const phase = phases.find((p) => p.id === wanted) || phases[0];
    const teams = phaseTeams(phase, bundle.teams);
    const matches = phaseMatches(phase, bundle.matches);
    const byGroup = phaseGroups(phase, bundle.teams);
    const letters = Object.keys(byGroup);
    const matchPhase = PHASE_KINDS[phase.kind].matchPhase;
    const base = { phase_id: phase.id, phase: matchPhase };
    const played = (list) => list.filter((m) => m.status === 'played').length;
    const doubleRound = !!phase.settings.doubleRound;

    const picker = phases.length > 1 ? html`<div class="row" style="margin-bottom:1rem" role="group" aria-label="Fase">${phases.map((p) => html`
      <a class="btn sm ${p.id === phase.id ? 'primary' : ''}" href="#/panel/t/${t.id}?tab=fixture&fase=${p.id}" ${p.id === phase.id ? html`aria-current="true"` : ''}>${p.name}</a>`)}</div>` : '';

    if (teams.length < 2) {
      mount(el, html`${picker}<div class="empty">${bundle.teams.length < 2
        ? html`Necesitas al menos 2 equipos. Agrégalos en <a href="#/panel/t/${t.id}?tab=equipos">Equipos</a>.`
        : html`«${phase.name}» todavía no tiene participantes. Elígelos o trae los clasificados en <a href="#/panel/t/${t.id}?tab=fases">Fases</a>.`}</div>`);
      return;
    }

    const lastRound = matches.length ? Math.max(...matches.map((m) => m.round)) : 0;
    const existing = matches.length ? html`<span class="small muted">Hay ${matches.length} partidos (${played(matches)} jugados). Regenerar los reemplaza.</span>` : '';
    const submit = (label) => html`<div class="row" style="margin-top:.8rem"><button class="btn primary" type="submit">${matches.length ? 'Regenerar' : 'Generar'} ${label}</button>${existing}</div>`;

    // ---------- Bloques de generación según el tipo de fase ----------
    let generator;
    if (phase.kind === 'league') {
      generator = html`<div class="card">
        <h3>Todos contra todos</h3>
        <p class="small muted">${teams.length} equipos · ${doubleRound ? 'ida y vuelta' : 'una vuelta'}${teams.length % 2 ? ' · número impar: cada fecha descansa un equipo' : ''}. Se cambia en Fases.</p>
        <form data-gen="league">${scheduleFields(t)}${submit('fixture')}</form></div>`;
    } else if (phase.kind === 'groups') {
      const ungrouped = teams.length - Object.values(byGroup).flat().length;
      const inter = matches.filter((m) => !m.group_name);
      generator = html`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))">
        <div class="card">
          <h3>Partidos de grupo</h3>
          ${ungrouped ? html`<p class="tag warn">${ungrouped} equipos sin grupo. Asígnalos en <a href="#/panel/t/${t.id}?tab=fases">Fases</a>.</p>`
            : html`<p class="small muted">${letters.length} grupos · ${doubleRound ? 'ida y vuelta' : 'una vuelta'}</p>
          <form data-gen="group">${scheduleFields(t)}${submit('grupos')}</form>`}
        </div>
        <div class="card">
          <h3>Partidos interzonales</h3>
          <p class="small muted">Cruces entre equipos de grupos distintos. Suman en la tabla del grupo de cada equipo.</p>
          ${letters.length < 2 ? html`<p class="small muted">Necesitas al menos 2 grupos con equipos.</p>` : html`
          <form data-gen="inter">
            <div class="field"><label for="iz-n">Rivales de cada grupo por equipo</label><input id="iz-n" type="number" name="perPair" min="1" max="32" value="1"></div>
            <details style="margin-top:.6rem"><summary class="small">Día, hora y sede</summary>${scheduleFields(t, 'iz')}</details>
            <div class="row" style="margin-top:.8rem"><button class="btn" type="submit">${inter.length ? `Regenerar interzonales (${inter.length})` : 'Agregar interzonales'}</button></div>
          </form>`}
        </div></div>`;
    } else {
      generator = html`<div class="card">
        <h3>Llave de eliminación directa</h3>
        <p class="small muted">${teams.length} equipos. Si no es potencia de 2, los mejores sembrados pasan directo a la segunda ronda.</p>
        <form data-gen="knockout">${scheduleFields(t)}
          <label class="check" style="margin-top:.6rem"><input type="checkbox" name="random" ${phase.settings.team_ids ? '' : html`checked`}> Sorteo al azar (si no, se respeta el orden de siembra de los participantes)</label>
          ${submit('llave')}</form></div>`;
    }

    const lastKo = phase.kind === 'knockout' ? matches.filter((m) => m.round === lastRound) : [];
    const champion = lastKo.length === 1 ? knockoutWinner(lastKo[0]) : null;
    const nextRoundBox = lastKo.length ? html`<div class="card" style="margin-top:1rem">
      <div class="row between">
        <div><strong>Ronda actual:</strong> «${lastKo[0].stage_label || lastRound}» — ${played(lastKo) + lastKo.filter((m) => m.status === 'bye').length}/${lastKo.length} definidos.
          ${champion ? html`<span class="tag ok">Campeón: ${teamsById.get(champion)?.name}</span>` : ''}</div>
        ${champion || lastKo.length === 1 ? '' : html`<button class="btn accent" data-next-round>Generar siguiente ronda</button>`}
      </div></div>` : '';

    mount(el, html`
      ${picker}
      ${matches.length ? html`<details class="generator"><summary><strong>Generar partidos</strong></summary>${generator}</details>` : generator}
      ${nextRoundBox}
      <div class="row between" style="margin-top:1.5rem">
        <h3 style="margin:0">Partidos de ${phase.name}</h3>
        <button class="btn sm" data-add-match>+ Partido manual</button>
      </div>
      ${matchList(matches, teamsById, {
        phases: [phase],
        actions: (m) => html`<button class="btn sm" data-edit="${m.id}">Editar</button>
          <button class="btn sm danger" data-del="${m.id}">Eliminar</button>`,
      })}`);

    // ---------- Acciones ----------
    const confirmReplace = async (list) => {
      if (!list.length) return true;
      const withResults = list.filter((m) => m.status === 'played' || m.status === 'live').length;
      return confirmDialog(
        `Se reemplazarán ${list.length} partidos de «${phase.name}»${withResults ? `, incluidos ${withResults} jugados o en vivo` : ''}. ¿Continuar?`,
        { okLabel: 'Reemplazar' },
      );
    };

    const GENERATORS = {
      league: (opts) => toRows(t, roundRobin(shuffle(teams.map((x) => x.id)), { doubleRound }), base, opts),
      // Todos los grupos se programan juntos: si no, dos partidos caerían a la misma hora en la misma sede.
      group: (opts) => toRows(t, letters.flatMap((g) => roundRobin(shuffle(byGroup[g].map((x) => x.id)), { doubleRound })
        .map((p) => ({ ...p, group: g }))), base, opts),
      knockout: (opts) => {
        const ids = teams.map((x) => x.id);
        return toRows(t, knockoutFirstRound(opts.random ? shuffle(ids) : ids), base, opts);
      },
      inter: (opts) => {
        const grouped = matches.filter((m) => m.group_name);
        const startRound = grouped.length ? Math.max(...grouped.map((m) => m.round)) + 1 : 1;
        const ids = Object.fromEntries(letters.map((g) => [g, shuffle(byGroup[g].map((x) => x.id))]));
        return toRows(t, interzonal(ids, { perPair: opts.perPair || 1, startRound }), { ...base, group_name: '' }, opts);
      },
    };

    on(el, 'submit', '[data-gen]', async (e, form) => {
      e.preventDefault();
      const kind = form.dataset.gen;
      const opts = formToObject(form);
      const button = form.querySelector('[type=submit]');
      const isInter = kind === 'inter';
      if (!(await confirmReplace(isInter ? matches.filter((m) => !m.group_name) : matches))) return;
      try {
        await withBusy(button, async () => {
          const rows = GENERATORS[kind](opts);
          if (!rows.length) throw new Error('No hay cruces para generar');
          await replaceMatches(t.id, phase.id, rows, isInter ? { group_name: '' } : {});
        });
        toast('Partidos generados', 'ok'); reload();
      } catch (err) { toastError(err, 'No se pudo generar'); }
    });

    el.querySelector('[data-next-round]')?.addEventListener('click', async (e) => {
      try {
        await withBusy(e.target, async () => {
          const pairings = nextKnockoutRound(lastKo, knockoutWinner);
          await addMatches(t.id, toRows(t, pairings, base, { start: null, venue: t.location }));
        });
        toast('Siguiente ronda creada. Asigna día y hora en cada partido.', 'ok'); reload();
      } catch (err) { toastError(err, 'No se pudo avanzar'); }
    });

    el.querySelector('[data-add-match]').addEventListener('click', async () => {
      const draft = { phase: matchPhase, round: lastRound || 1, venue: t.location, group_name: letters[0] || '' };
      const ok = await openModal({
        title: 'Partido manual',
        body: matchFields(draft, { teams, letters }),
        onSubmit: (v) => addMatches(t.id, [{ ...cleanMatch(v, phase), ...base, tournament_id: t.id, status: 'scheduled' }]),
      });
      if (ok) { toast('Partido agregado', 'ok'); reload(); }
    });

    on(el, 'click', '[data-edit]', async (_e, btn) => {
      const m = matches.find((x) => x.id === btn.dataset.edit);
      const ok = await openModal({
        title: 'Editar partido',
        body: matchFields(m, { teams, letters }),
        onSubmit: (v) => updateMatch(m, cleanMatch(v, phase)),
      });
      if (ok) { toast('Partido actualizado', 'ok'); reload(); }
    });

    on(el, 'click', '[data-del]', async (_e, btn) => {
      const m = matches.find((x) => x.id === btn.dataset.del);
      if (!(await confirmDialog('¿Eliminar este partido y sus eventos?', { okLabel: 'Eliminar' }))) return;
      try { await deleteMatch(m); toast('Partido eliminado', 'ok'); reload(); } catch (err) { toastError(err); }
    });
  },
};
