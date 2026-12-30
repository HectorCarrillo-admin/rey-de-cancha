// Pestaña Fases: estructura del torneo. Cada fase tiene sus participantes, grupos,
// fechas, partidos y tabla propia. Los partidos se generan en la pestaña Fixture.

import { html, mount, on } from '../../../core/dom.js';
import { savePhase, deletePhase, swapRounds } from '../../../data/repo.js';
import { openModal, confirmDialog, toast, toastError, withBusy } from '../../../core/ui.js';
import { assignGroups, GROUP_LETTERS } from '../../../lib/fixture.js';
import {
  PHASE_KINDS, phaseTeams, phaseMatches, phaseGroups, phaseTables, phaseRounds, qualifiedIds, groupOf,
} from '../../../lib/phases.js';
import { shuffle } from '../../../lib/shuffle.js';

const sel = (cond) => (cond ? html`selected` : '');
const checked = (cond) => (cond ? html`checked` : '');

function phaseFields(p, { lockKind }) {
  const s = p.settings || {};
  return html`<div class="form-grid">
    <div class="field" style="grid-column:1/-1"><label for="ph-name">Nombre *</label>
      <input id="ph-name" name="name" required maxlength="80" value="${p.name || ''}" placeholder="Fase regular, Cuadrangular final, Copa de Plata…"></div>
    <div class="field"><label for="ph-kind">Tipo</label>
      <select id="ph-kind" name="kind" ${lockKind ? html`disabled` : ''}>${Object.entries(PHASE_KINDS).map(([k, v]) => html`<option value="${k}" ${sel(p.kind === k)}>${v.label}</option>`)}</select>
      ${lockKind ? html`<span class="hint">No se puede cambiar: ya tiene partidos.</span>` : ''}</div>
    <div class="field" data-only="groups"><label for="ph-gc">Número de grupos</label>
      <input id="ph-gc" type="number" name="groupCount" min="2" max="16" value="${s.groupCount || 2}"></div>
    <div class="field" data-only="league groups"><label for="ph-q">Clasifican por tabla</label>
      <input id="ph-q" type="number" name="qualify" min="0" max="32" value="${s.qualify || 0}"><span class="hint">Resalta esos puestos. 0 = ninguno.</span></div>
  </div>
  <label class="check" style="margin-top:.6rem" data-only="league groups"><input type="checkbox" name="doubleRound" ${checked(s.doubleRound)}> Ida y vuelta</label>`;
}

function bindKind(form) {
  const kind = form.elements.kind;
  const sync = () => form.querySelectorAll('[data-only]').forEach((x) => { x.hidden = !x.dataset.only.split(' ').includes(kind.value); });
  kind.addEventListener('change', sync);
  sync();
}

export default {
  id: 'fases',
  label: 'Fases',
  render(el, { bundle, sport, settings, reload }) {
    const { tournament: t, teams, matches, phases } = bundle;
    const find = (id) => phases.find((p) => p.id === id);
    const done = (msg) => { toast(msg, 'ok'); reload(); };

    const card = (p, i) => {
      const own = phaseMatches(p, matches).filter((m) => m.status !== 'bye');
      const squad = phaseTeams(p, teams);
      const assigned = p.kind === 'groups' ? Object.values(phaseGroups(p, teams)).flat().length : 0;
      return html`<div class="card phase-card">
        <div class="row between">
          <h3 style="margin:0"><span class="muted">${i + 1}.</span> ${p.name}</h3>
          <div class="row">
            <button class="btn sm" data-move="-1" data-id="${p.id}" ${i === 0 ? html`disabled` : ''} aria-label="Subir ${p.name}">↑</button>
            <button class="btn sm" data-move="1" data-id="${p.id}" ${i === phases.length - 1 ? html`disabled` : ''} aria-label="Bajar ${p.name}">↓</button>
          </div>
        </div>
        <div class="card-meta">
          <span class="tag role">${PHASE_KINDS[p.kind].label}</span>
          <span class="tag">${squad.length} equipos</span>
          ${p.kind === 'groups' ? html`<span class="tag ${assigned < squad.length ? 'warn' : 'ok'}">${assigned}/${squad.length} con grupo</span>` : ''}
          <span class="tag">${own.filter((m) => m.status === 'played').length}/${own.length} partidos jugados</span>
        </div>
        <div class="row" style="margin-top:.8rem">
          <a class="btn sm primary" href="#/panel/t/${t.id}?tab=fixture&fase=${p.id}">Partidos</a>
          <button class="btn sm" data-teams="${p.id}">Participantes</button>
          ${p.kind === 'groups' ? html`<button class="btn sm" data-groups="${p.id}">Grupos</button><button class="btn sm" data-draw="${p.id}">Sortear grupos</button>` : ''}
          ${p.kind === 'knockout' ? '' : html`<button class="btn sm" data-rounds="${p.id}">Fechas</button>`}
          <button class="btn sm" data-edit="${p.id}">Editar</button>
          <button class="btn sm danger" data-del="${p.id}">Eliminar</button>
        </div></div>`;
    };

    mount(el, html`
      <div class="row between" style="margin-bottom:1rem">
        <p class="muted" style="margin:0">Combina las fases que necesites: liga, grupos, llaves, copa de oro y de plata…</p>
        <button class="btn primary" data-add>+ Fase</button>
      </div>
      ${phases.length ? html`<div class="stack">${phases.map(card)}</div>`
        : html`<div class="empty">Este torneo aún no tiene fases. Crea la primera para poder programar partidos.</div>`}`);

    // ---------- Crear, editar, ordenar, eliminar ----------
    const clean = (v, prev = {}) => {
      const s = { ...prev };
      if (v.kind !== 'knockout') { s.doubleRound = !!v.doubleRound; s.qualify = v.qualify || 0; }
      if (v.kind === 'groups') s.groupCount = v.groupCount || 2;
      return s;
    };

    el.querySelector('[data-add]').addEventListener('click', async () => {
      const ok = await openModal({
        title: 'Nueva fase',
        body: phaseFields({ kind: phases.length ? 'knockout' : 'league', settings: {} }, {}),
        submitLabel: 'Crear fase',
        onOpen: bindKind,
        onSubmit: (v) => savePhase({
          tournament_id: t.id, name: v.name, kind: v.kind,
          position: Math.max(0, ...phases.map((p) => p.position)) + 1,
          // La primera fase incluye a todos; las siguientes esperan a sus clasificados.
          settings: clean(v, { team_ids: phases.length ? [] : null }),
        }),
      });
      if (ok) done('Fase creada');
    });

    on(el, 'click', '[data-edit]', async (_e, btn) => {
      const p = find(btn.dataset.edit);
      const ok = await openModal({
        title: `Editar ${p.name}`,
        body: phaseFields(p, { lockKind: phaseMatches(p, matches).length > 0 }),
        onOpen: bindKind,
        onSubmit: (v) => {
          const kind = v.kind || p.kind; // el campo bloqueado no se envía
          return savePhase({ id: p.id, name: v.name, kind, settings: clean({ ...v, kind }, p.settings) });
        },
      });
      if (ok) done('Fase actualizada');
    });

    on(el, 'click', '[data-move]', async (_e, btn) => {
      const i = phases.findIndex((p) => p.id === btn.dataset.id);
      const other = phases[i + Number(btn.dataset.move)];
      if (!other) return;
      const order = phases.map((p) => p.id);
      [order[i], order[i + Number(btn.dataset.move)]] = [other.id, phases[i].id];
      try {
        await withBusy(btn, async () => {
          for (const [n, id] of order.entries()) if (find(id).position !== n + 1) await savePhase({ id, position: n + 1 });
        });
        reload();
      } catch (err) { toastError(err); }
    });

    on(el, 'click', '[data-del]', async (_e, btn) => {
      const p = find(btn.dataset.del);
      const n = phaseMatches(p, matches).length;
      if (!(await confirmDialog(`¿Eliminar «${p.name}»? ${n ? `Se borran sus ${n} partidos y resultados.` : 'No tiene partidos.'} Los equipos se conservan.`, { okLabel: 'Eliminar fase' }))) return;
      try { await deletePhase(p); done('Fase eliminada'); } catch (err) { toastError(err); }
    });

    // ---------- Participantes ----------
    on(el, 'click', '[data-teams]', async (_e, btn) => {
      const p = find(btn.dataset.teams);
      const current = p.settings.team_ids;
      const sources = phases.filter((x) => x.id !== p.id && x.kind !== 'knockout' && x.position < p.position);
      const tablesOf = (id) => phaseTables({ phase: find(id), teams, matches, sport, settings });
      const ok = await openModal({
        title: `Participantes · ${p.name}`,
        body: html`
          <div class="field"><label for="pt-mode">¿Quiénes juegan esta fase?</label>
            <select id="pt-mode" name="mode">
              <option value="all" ${sel(current == null)}>Todos los equipos del torneo</option>
              ${sources.length ? html`<option value="from" ${sel(current && !current.length)}>Clasificados de una fase anterior</option>` : ''}
              <option value="pick" ${sel(current?.length || (current && !sources.length))}>Elegir a mano</option>
            </select></div>
          <div data-mode="from" style="margin-top:.8rem">
            <div class="form-grid">
              <div class="field"><label for="pt-src">Fase</label><select id="pt-src" name="source">${sources.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></div>
              <div class="field"><label for="pt-from">Desde el puesto</label><input id="pt-from" type="number" name="from" min="1" max="99" value="1"></div>
              <div class="field"><label for="pt-to">Hasta el puesto</label><input id="pt-to" type="number" name="to" min="1" max="99" value="${sources[0]?.settings.qualify || 2}"></div>
            </div>
            <p class="hint small">Se toman esos puestos de cada tabla o grupo. Para una copa de plata usa, por ejemplo, del 3 al 4.</p>
            <div data-preview class="small"></div>
          </div>
          <div data-mode="pick" style="margin-top:.8rem" class="check-grid">
            ${teams.map((tm) => html`<label class="check"><input type="checkbox" value="${tm.id}" data-pick ${checked(current == null || current.includes(tm.id))}> ${tm.name}</label>`)}
          </div>
          ${phaseMatches(p, matches).length ? html`<p class="tag warn" style="margin-top:.8rem">Esta fase ya tiene partidos: después del cambio, regenera el fixture.</p>` : ''}`,
        onOpen(form) {
          const sync = () => {
            const mode = form.elements.mode.value;
            form.querySelectorAll('[data-mode]').forEach((x) => { x.hidden = x.dataset.mode !== mode; });
            if (mode !== 'from') return;
            const src = form.elements.source.value;
            const list = phaseMatches(find(src), matches);
            const pending = list.filter((m) => m.status !== 'played' && m.status !== 'bye').length;
            const ids = qualifiedIds(tablesOf(src), Number(form.elements.from.value) || 1, Number(form.elements.to.value) || 1);
            mount(form.querySelector('[data-preview]'), html`
              ${!list.length || pending ? html`<p class="tag warn">${list.length ? `Faltan ${pending} partidos: la tabla puede cambiar.` : 'Esa fase no tiene partidos todavía.'}</p>` : ''}
              <p><strong>${ids.length} clasificados:</strong> ${ids.map((id) => teams.find((x) => x.id === id)?.name).join(', ') || 'ninguno'}</p>`);
          };
          form.addEventListener('input', sync);
          form.elements.source.addEventListener('change', () => { form.elements.to.value = find(form.elements.source.value).settings.qualify || 2; sync(); });
          sync();
        },
        onSubmit(v, form) {
          let ids = null;
          if (v.mode === 'from') {
            if (!v.from || !v.to || v.to < v.from) throw new Error('Revisa los puestos: «hasta» no puede ser menor que «desde»');
            ids = qualifiedIds(tablesOf(v.source), v.from, v.to);
            if (ids.length < 2) throw new Error('Se necesitan al menos 2 clasificados');
          } else if (v.mode === 'pick') {
            const picked = [...form.querySelectorAll('[data-pick]:checked')].map((x) => x.value);
            if (picked.length < 2) throw new Error('Elige al menos 2 equipos');
            // Conserva la siembra anterior y añade los nuevos al final.
            ids = [...(current || []).filter((id) => picked.includes(id)), ...picked.filter((id) => !(current || []).includes(id))];
          }
          return savePhase({ id: p.id, settings: { ...p.settings, team_ids: ids } });
        },
      });
      if (ok) done('Participantes guardados');
    });

    // ---------- Grupos ----------
    on(el, 'click', '[data-groups]', async (_e, btn) => {
      const p = find(btn.dataset.groups);
      const letters = GROUP_LETTERS.slice(0, p.settings.groupCount || 2);
      const ok = await openModal({
        title: `Grupos · ${p.name}`,
        body: html`<div class="form-grid">${phaseTeams(p, teams).map((tm) => html`
          <div class="field"><label for="g-${tm.id}">${tm.name}</label>
            <select id="g-${tm.id}" data-team="${tm.id}"><option value="">Sin grupo</option>
              ${letters.map((g) => html`<option value="${g}" ${sel(groupOf(p, tm.id) === g)}>Grupo ${g}</option>`)}</select></div>`)}</div>`,
        onSubmit: (_v, form) => savePhase({
          id: p.id,
          settings: { ...p.settings, groups: Object.fromEntries([...form.querySelectorAll('[data-team]')].filter((x) => x.value).map((x) => [x.dataset.team, x.value])) },
        }),
      });
      if (ok) done('Grupos guardados');
    });

    on(el, 'click', '[data-draw]', async (_e, btn) => {
      const p = find(btn.dataset.draw);
      const squad = phaseTeams(p, teams);
      const n = p.settings.groupCount || 2;
      if (squad.length < n * 2) { toast(`Se necesitan al menos ${n * 2} equipos para ${n} grupos`, 'error'); return; }
      if (!(await confirmDialog(`¿Sortear los ${squad.length} equipos en ${n} grupos? Se reemplaza la asignación actual.`, { okLabel: 'Sortear', danger: false }))) return;
      try {
        const groups = {};
        for (const [g, ids] of Object.entries(assignGroups(shuffle(squad.map((x) => x.id)), n))) ids.forEach((id) => { groups[id] = g; });
        await savePhase({ id: p.id, settings: { ...p.settings, groups } });
        done('Grupos sorteados');
      } catch (err) { toastError(err); }
    });

    // ---------- Fechas (jornadas) ----------
    on(el, 'click', '[data-rounds]', async (_e, btn) => {
      const p = find(btn.dataset.rounds);
      const names = p.settings.rounds || {};
      const rounds = phaseRounds(p, matches);
      const count = (n) => phaseMatches(p, matches).filter((m) => m.round === n).length;
      const save = (next) => savePhase({ id: p.id, settings: { ...p.settings, rounds: next } });
      const typed = (form) => {
        const next = {};
        form.querySelectorAll('[data-round]').forEach((x) => {
          const name = x.value.trim().slice(0, 60);
          if (name || !count(Number(x.dataset.round))) next[x.dataset.round] = name; // las vacías se conservan
        });
        return next;
      };
      const ok = await openModal({
        title: `Fechas · ${p.name}`,
        body: html`
          ${rounds.length ? html`<ul class="event-list">${rounds.map((n, i) => html`<li class="round-row">
            <input data-round="${n}" maxlength="60" value="${names[n] || ''}" placeholder="Fecha ${n}" aria-label="Nombre de la fecha ${n}">
            <span class="muted small">${count(n)} partidos</span>
            <span class="row">
              <button type="button" class="btn sm" data-swap="${i}" ${i === 0 ? html`disabled` : ''} aria-label="Adelantar la fecha ${n}">↑</button>
              ${count(n) ? '' : html`<button type="button" class="btn sm danger" data-drop="${n}">Quitar</button>`}
            </span></li>`)}</ul>` : html`<p class="muted">Todavía no hay fechas.</p>`}
          <button type="button" class="btn sm" data-new style="margin-top:.8rem">+ Agregar fecha</button>
          <p class="hint small">Solo se pueden quitar las fechas sin partidos. Al adelantar una fecha cambia el orden, no el día ni la hora de sus partidos.</p>`,
        onOpen(form, close) {
          const act = async (b, fn) => {
            try { await withBusy(b, fn); close(); done('Fechas actualizadas'); } catch (err) { toastError(err); }
          };
          form.querySelector('[data-new]').addEventListener('click', (e) => act(e.currentTarget, () => save({ ...typed(form), [Math.max(0, ...rounds) + 1]: '' })));
          form.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => act(b, () => {
            const next = typed(form); delete next[b.dataset.drop]; return save(next);
          })));
          form.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => act(b, () => {
            const i = Number(b.dataset.swap);
            return swapRounds({ ...p, settings: { ...p.settings, rounds: typed(form) } }, matches, rounds[i - 1], rounds[i]);
          })));
        },
        onSubmit: (_v, form) => save(typed(form)),
      });
      if (ok) done('Fechas guardadas');
    });
  },
};
