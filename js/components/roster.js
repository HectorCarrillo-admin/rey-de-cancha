// Gestión de plantilla de un equipo. La usan el panel del torneo (pestaña Jugadores)
// y el panel del delegado. Se encarga de sus propios datos y errores.

import { html, mount, on } from '../core/dom.js';
import { openModal, confirmDialog, toast, toastError } from '../core/ui.js';
import { pickFromLeague, registerInLeague } from './league-roster.js';
import { listTournamentPlayers, listTeamPlayers, savePlayer, savePlayers, deletePlayer } from '../data/repo.js';

function playerFields(p = {}) {
  return html`
    <div class="form-grid">
      <div class="field" style="grid-column:1/-1"><label for="pf-name">Nombre completo *</label>
        <input id="pf-name" name="full_name" required maxlength="80" value="${p.full_name || ''}"></div>
      <div class="field"><label for="pf-num">Número</label>
        <input id="pf-num" name="number" type="number" min="0" max="999" value="${p.number ?? ''}"></div>
      <div class="field"><label for="pf-pos">Posición</label>
        <input id="pf-pos" name="position" maxlength="30" value="${p.position || ''}" placeholder="Portero, base, líbero…"></div>
    </div>
    <label class="check" style="margin-top:.6rem"><input type="checkbox" name="active" ${p.active !== false ? html`checked` : ''}> Habilitado para jugar</label>`;
}

/**
 * Pinta la plantilla de `team` dentro de `el`.
 * @param {HTMLElement} el
 * @param {{ team, canEdit: boolean, league?: object, onChange?: () => void }} opts
 *   `league`: solo si la persona gestiona la liga del torneo (activa el registro de deportistas).
 */
export async function renderRoster(host, { team, canEdit, league = null, onChange }) {
  const players = await listTeamPlayers(team.id);
  // Contenedor nuevo en cada render: los manejadores anteriores se descartan con el viejo.
  const el = document.createElement('div');
  host.replaceChildren(el);
  const loose = league ? players.filter((p) => !p.athlete_id).length : 0;
  const dupNumbers = new Set(players.map((p) => p.number).filter((n, i, a) => n != null && a.indexOf(n) !== i));

  mount(el, html`
    <div class="row between" style="margin-bottom:.8rem">
      <h3 style="margin:0">${team.name} <span class="muted small">(${players.length} jugadores)</span></h3>
      ${canEdit ? html`<div class="row">
        ${league ? html`<button class="btn sm" data-league>Desde la liga</button>` : ''}
        ${loose ? html`<button class="btn sm" data-register>Registrar en la liga (${loose})</button>` : ''}
        <button class="btn sm" data-bulk>Agregar varios</button>
        <button class="btn primary sm" data-add>+ Jugador</button></div>` : ''}
    </div>
    ${dupNumbers.size ? html`<p class="tag warn">Números repetidos: ${[...dupNumbers].join(', ')}</p>` : ''}
    ${players.length ? html`<div class="table-wrap"><table>
      <thead><tr><th class="num">#</th><th>Nombre</th><th>Posición</th><th>Estado</th>${canEdit ? html`<th></th>` : ''}</tr></thead>
      <tbody>${players.map((p) => html`<tr>
        <td class="num">${p.number ?? '—'}</td><td>${p.full_name}${league && p.athlete_id ? html` <span class="tag role" title="Registrado en la liga">Liga</span>` : ''}</td><td>${p.position || ''}</td>
        <td>${p.active ? html`<span class="tag ok">Habilitado</span>` : html`<span class="tag">Inactivo</span>`}</td>
        ${canEdit ? html`<td style="text-align:right">
          <button class="btn sm" data-edit="${p.id}">Editar</button>
          <button class="btn sm danger" data-del="${p.id}">Quitar</button></td>` : ''}
      </tr>`)}</tbody></table></div>` : html`<div class="empty">Este equipo aún no tiene jugadores.</div>`}`);

  if (!canEdit) return;
  const refresh = async () => { await renderRoster(host, { team, canEdit, league, onChange }); onChange?.(); };

  el.querySelector('[data-league]')?.addEventListener('click', async () => {
    try {
      const ok = await pickFromLeague({ team, league, tournamentPlayers: await listTournamentPlayers(team.tournament_id) });
      if (ok) { toast('Deportistas inscritos', 'ok'); refresh(); }
    } catch (err) { toastError(err); }
  });

  el.querySelector('[data-register]')?.addEventListener('click', async () => {
    try {
      const ok = await registerInLeague({ team, league, players, tournamentPlayers: await listTournamentPlayers(team.tournament_id) });
      if (ok) { toast('Registrados en la liga', 'ok'); refresh(); }
    } catch (err) { toastError(err); }
  });

  el.querySelector('[data-add]')?.addEventListener('click', async () => {
    const ok = await openModal({
      title: `Nuevo jugador · ${team.name}`,
      body: playerFields(),
      onSubmit: (v) => savePlayer({ ...v, team_id: team.id, tournament_id: team.tournament_id }),
    });
    if (ok) { toast('Jugador agregado', 'ok'); refresh(); }
  });

  el.querySelector('[data-bulk]')?.addEventListener('click', async () => {
    const ok = await openModal({
      title: `Agregar varios · ${team.name}`,
      body: html`<div class="field"><label for="bulk">Un jugador por línea: <code>número, nombre</code> o solo el nombre</label>
        <textarea id="bulk" name="bulk" rows="8" required placeholder="10, Juan Pérez&#10;7, Luis Gómez&#10;Carlos Rojas"></textarea></div>`,
      submitLabel: 'Agregar',
      onSubmit: (v) => {
        const rows = v.bulk.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
          const m = line.match(/^(\d{1,3})\s*[,;.\-\t]\s*(.+)$/);
          return {
            team_id: team.id, tournament_id: team.tournament_id, active: true,
            number: m ? Number(m[1]) : null, full_name: (m ? m[2] : line).slice(0, 80),
          };
        });
        if (!rows.length) throw new Error('No hay nombres para agregar');
        return savePlayers(rows);
      },
    });
    if (ok) { toast('Jugadores agregados', 'ok'); refresh(); }
  });

  on(el, 'click', '[data-edit]', async (_e, btn) => {
    const p = players.find((x) => x.id === btn.dataset.edit);
    const ok = await openModal({
      title: 'Editar jugador',
      body: playerFields(p),
      onSubmit: (v) => savePlayer({ id: p.id, team_id: p.team_id, tournament_id: p.tournament_id, ...v }),
    });
    if (ok) { toast('Jugador actualizado', 'ok'); refresh(); }
  });

  on(el, 'click', '[data-del]', async (_e, btn) => {
    const p = players.find((x) => x.id === btn.dataset.del);
    if (!(await confirmDialog(`¿Quitar a ${p.full_name} del equipo? Sus goles/puntos registrados quedarán sin jugador.`, { okLabel: 'Quitar' }))) return;
    try { await deletePlayer(p); toast('Jugador quitado', 'ok'); refresh(); } catch (err) { toastError(err); }
  });
}
