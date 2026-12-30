// Pestaña Resultados: marcador, penales y eventos (goles/puntos, tarjetas) de cada partido.
// Disponible para dueño, colaboradores y anotadores.

import { html, mount, on } from '../../../core/dom.js';
import { saveResult } from '../../../data/repo.js';
import { openModal, toast } from '../../../core/ui.js';
import { matchList } from '../../../components/views.js';
import { fmtEventMinute } from '../../../lib/clock.js';

const FILTERS = [
  { id: 'pending', label: 'Pendientes' },
  { id: 'played', label: 'Jugados' },
  { id: 'all', label: 'Todos' },
];

function resultBody(m, { sport, teamsById, isKo }) {
  const home = teamsById.get(m.home_team_id);
  const away = teamsById.get(m.away_team_id);
  const showPens = isKo && sport.knockoutTie === 'penalties';
  return html`
    <div class="form-grid" style="align-items:end">
      <div class="field"><label for="rs-h">${home?.name || 'Local'} (${sport.scoreLabel})</label>
        <input id="rs-h" name="home_score" type="number" min="0" max="999" value="${m.home_score ?? ''}"></div>
      <div class="field"><label for="rs-a">${away?.name || 'Visitante'} (${sport.scoreLabel})</label>
        <input id="rs-a" name="away_score" type="number" min="0" max="999" value="${m.away_score ?? ''}"></div>
      <div class="field"><label for="rs-st">Estado</label>
        <select id="rs-st" name="status">
          <option value="played" ${m.status !== 'cancelled' ? html`selected` : ''}>Jugado</option>
          <option value="scheduled">Pendiente (borrar marcador)</option>
          <option value="cancelled" ${m.status === 'cancelled' ? html`selected` : ''}>Suspendido</option>
        </select></div>
    </div>
    ${showPens ? html`<div class="form-grid" style="margin-top:.6rem" data-pens>
      <div class="field"><label for="rs-ph">Penales ${home?.name || 'local'}</label><input id="rs-ph" name="pen_home" type="number" min="0" max="99" value="${m.extra?.pen_home ?? ''}"></div>
      <div class="field"><label for="rs-pa">Penales ${away?.name || 'visitante'}</label><input id="rs-pa" name="pen_away" type="number" min="0" max="99" value="${m.extra?.pen_away ?? ''}"></div>
      <span class="hint" style="grid-column:1/-1">Solo si el partido de eliminación terminó empatado.</span>
    </div>` : ''}

    <h4 style="margin:1.2rem 0 .4rem">Eventos del partido</h4>
    <p class="hint small" style="margin:0 0 .5rem">Opcional, pero alimenta la tabla de anotadores y la disciplina.</p>
    <div class="form-grid" data-ev-form style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr));align-items:end">
      <div class="field"><label for="ev-team">Equipo</label><select id="ev-team" data-ev-team>
        <option value="${m.home_team_id}">${home?.name}</option><option value="${m.away_team_id}">${away?.name}</option></select></div>
      <div class="field"><label for="ev-player">Jugador</label><select id="ev-player" data-ev-player></select></div>
      <div class="field"><label for="ev-type">Evento</label><select id="ev-type" data-ev-type>
        ${sport.events.map((e) => html`<option value="${e.type}">${e.label}</option>`)}</select></div>
      <div class="field"><label for="ev-min">Minuto</label><input id="ev-min" type="number" min="0" max="200" data-ev-minute></div>
      <div class="field"><label for="ev-val">Cantidad</label><input id="ev-val" type="number" min="1" max="99" value="1" data-ev-value></div>
      <button type="button" class="btn" data-ev-add>Añadir</button>
    </div>
    <div data-ev-summary class="small muted" style="margin:.6rem 0 .3rem"></div>
    <ul class="event-list" data-ev-list></ul>`;
}

export default {
  id: 'resultados',
  label: 'Resultados',
  render(el, { bundle, sport, settings, teamsById, reload }) {
    const { matches, players } = bundle;
    const filter = new URLSearchParams(location.hash.split('?')[1] || '').get('f') || 'pending';
    const playable = matches.filter((m) => m.status !== 'bye' && m.home_team_id && m.away_team_id);
    const list = playable.filter((m) => filter === 'all' || (filter === 'played' ? m.status === 'played' : m.status !== 'played'));

    mount(el, html`
      <div class="row" style="margin-bottom:.8rem">${FILTERS.map((f) => html`
        <a class="btn sm ${f.id === filter ? 'primary' : ''}" href="#/panel/t/${bundle.tournament.id}?tab=resultados&f=${f.id}">${f.label}
          (${f.id === 'all' ? playable.length : playable.filter((m) => (f.id === 'played') === (m.status === 'played')).length})</a>`)}
      </div>
      <p class="hint small" style="margin:0 0 .8rem">«Mesa en vivo» abre el control del partido para el teléfono del árbitro: reloj, goles y tarjetas al instante, y el público lo sigue en tiempo real.</p>
      ${matchList(list, teamsById, {
        sport, phases: bundle.phases,
        actions: (m) => html`
          ${m.status !== 'played' ? html`<a class="btn sm ${m.status === 'live' ? 'danger' : 'accent'}" href="#/panel/partido/${m.id}">${m.status === 'live' ? '● Mesa en vivo' : '▶ Mesa en vivo'}</a>` : ''}
          <button class="btn sm" data-result="${m.id}">
          ${m.status === 'played' ? 'Editar resultado' : 'Resultado final'}</button>`,
      })}`);

    on(el, 'click', '[data-result]', (_e, btn) => {
      const m = matches.find((x) => x.id === btn.dataset.result);
      const isKo = m.phase === 'knockout';
      const typeDef = new Map(sport.events.map((e) => [e.type, e]));
      const pName = new Map(players.map((p) => [p.id, p]));
      let events = bundle.events.filter((e) => e.match_id === m.id).map((e) => ({ ...e }));

      openModal({
        title: `${teamsById.get(m.home_team_id)?.name} vs ${teamsById.get(m.away_team_id)?.name}`,
        body: resultBody(m, { sport, teamsById, isKo }),
        submitLabel: 'Guardar resultado',
        onOpen(form) {
          const teamSel = form.querySelector('[data-ev-team]');
          const playerSel = form.querySelector('[data-ev-player]');
          const listEl = form.querySelector('[data-ev-list]');
          const summary = form.querySelector('[data-ev-summary]');

          const fillPlayers = () => {
            const squad = players.filter((p) => p.team_id === teamSel.value && p.active);
            mount(playerSel, html`<option value="">— Sin jugador —</option>${squad.map((p) => html`<option value="${p.id}">${p.number != null ? `#${p.number} ` : ''}${p.full_name}</option>`)}`);
          };
          const paint = () => {
            const totals = {};
            for (const e of events) {
              const d = typeDef.get(e.type);
              if (d?.stat) totals[e.team_id] = (totals[e.team_id] || 0) + d.stat * (e.value || 1);
            }
            summary.textContent = `${sport.scoreLabel} registrados por jugador: ${teamsById.get(m.home_team_id)?.name} ${totals[m.home_team_id] || 0} · ${teamsById.get(m.away_team_id)?.name} ${totals[m.away_team_id] || 0}`;
            mount(listEl, events.length ? html`${events.map((e, i) => html`<li>
              <span>${e.minute != null ? html`<strong>${fmtEventMinute(e)}</strong> ` : ''}${typeDef.get(e.type)?.label || e.type}${(e.value || 1) > 1 ? ` ×${e.value}` : ''}
                · ${pName.get(e.player_id)?.full_name || 'Sin jugador'} <span class="muted">(${teamsById.get(e.team_id)?.name || ''})</span></span>
              <button type="button" class="btn ghost sm" data-ev-del="${i}" aria-label="Quitar evento">✕</button></li>`)}`
              : html`<li class="muted">Sin eventos.</li>`);
          };

          teamSel.addEventListener('change', fillPlayers);
          form.querySelector('[data-ev-add]').addEventListener('click', () => {
            const minute = form.querySelector('[data-ev-minute]').value;
            events.push({
              team_id: teamSel.value,
              player_id: playerSel.value || null,
              type: form.querySelector('[data-ev-type]').value,
              minute: minute === '' ? null : Number(minute),
              added_minute: null,
              value: Math.max(1, Number(form.querySelector('[data-ev-value]').value) || 1),
            });
            paint();
          });
          on(listEl, 'click', '[data-ev-del]', (_ev, b) => { events.splice(Number(b.dataset.evDel), 1); paint(); });
          fillPlayers();
          paint();
        },
        async onSubmit(v) {
          const status = v.status;
          const patch = { status, extra: { ...(m.extra || {}) } };
          delete patch.extra.pen_home; delete patch.extra.pen_away;

          if (status === 'played') {
            if (v.home_score == null || v.away_score == null) throw new Error('Escribe el marcador de ambos equipos');
            const hs = v.home_score; const as = v.away_score;
            const sportError = sport.validateScore?.(hs, as, settings);
            if (sportError) throw new Error(sportError);
            if (isKo && hs === as) {
              if (sport.knockoutTie !== 'penalties') throw new Error('En eliminación directa debe haber un ganador');
              if (v.pen_home == null || v.pen_away == null || v.pen_home === v.pen_away) throw new Error('Empate en eliminatoria: indica los penales (sin empate)');
              patch.extra.pen_home = v.pen_home; patch.extra.pen_away = v.pen_away;
            }
            patch.home_score = hs; patch.away_score = as;
          } else {
            patch.home_score = null; patch.away_score = null;
          }

          const keep = status === 'played' ? events : [];
          await saveResult(m, patch, keep.map(({ team_id, player_id, type, minute, added_minute, value }) => ({ team_id, player_id, type, minute, added_minute: added_minute ?? null, value })));
          toast('Resultado guardado', 'ok');
          reload();
        },
      });
    });
  },
};
