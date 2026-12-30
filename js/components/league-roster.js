// Vínculo entre la plantilla de un equipo y el registro de deportistas de la liga.
// Solo se usa cuando la persona gestiona la liga: los demás no pueden leer ese registro.

import { html, mount } from '../core/dom.js';
import { openModal, toast } from '../core/ui.js';
import { listAthletes, savePlayers, linkPlayersToLeague } from '../data/repo.js';
import { ageFrom, sameName, normalizeDoc } from '../lib/athletes.js';

const describe = (a) => [a.private?.doc_number && `${a.private.doc_type} ${a.private.doc_number}`,
  ageFrom(a.private?.birth_date) != null && `${ageFrom(a.private.birth_date)} años`].filter(Boolean).join(' · ');

/** Inscribe en `team` deportistas de la liga que aún no juegan en este torneo. */
export async function pickFromLeague({ team, league, tournamentPlayers }) {
  const taken = new Set(tournamentPlayers.map((p) => p.athlete_id).filter(Boolean));
  const all = (await listAthletes(league.id)).filter((a) => !taken.has(a.id));
  const usable = all.filter((a) => a.status === 'enabled');
  if (!usable.length) { toast('No hay deportistas habilitados y libres en la liga'); return false; }
  const picked = new Set();
  return openModal({
    title: `Desde la liga · ${team.name}`,
    body: html`<div class="field"><label for="lr-q">Buscar por nombre o documento</label><input id="lr-q" type="search" data-q autocomplete="off"></div>
      <div class="check-grid" data-list style="margin-top:.8rem"></div>
      <p class="hint small">No aparecen quienes ya juegan en otro equipo de este torneo, ni los suspendidos o de baja${all.length > usable.length ? ` (${all.length - usable.length})` : ''}.</p>`,
    submitLabel: 'Inscribir',
    onOpen(form) {
      const list = form.querySelector('[data-list]');
      const paint = (q = '') => {
        const text = q.trim().toLowerCase();
        const doc = normalizeDoc(q);
        const rows = usable.filter((a) => !text || a.full_name.toLowerCase().includes(text) || (doc && a.private?.doc_number?.includes(doc)));
        mount(list, rows.length ? html`${rows.map((a) => html`<label class="check"><input type="checkbox" value="${a.id}" ${picked.has(a.id) ? html`checked` : ''}>
          <span>${a.full_name} <span class="muted small">${describe(a)}</span></span></label>`)}` : html`<p class="muted">Sin coincidencias.</p>`);
      };
      paint();
      form.querySelector('[data-q]').addEventListener('input', (e) => paint(e.target.value));
      list.addEventListener('change', (e) => { if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); });
    },
    onSubmit() {
      if (!picked.size) throw new Error('Elige al menos un deportista');
      return savePlayers(usable.filter((a) => picked.has(a.id)).map((a) => ({
        tournament_id: team.tournament_id, team_id: team.id, athlete_id: a.id, full_name: a.full_name, position: a.position, active: true,
      })));
    },
  });
}

/** Registra en la liga a los jugadores que todavía no tienen deportista vinculado. */
export async function registerInLeague({ team, league, players, tournamentPlayers }) {
  const loose = players.filter((p) => !p.athlete_id);
  const taken = new Set(tournamentPlayers.map((p) => p.athlete_id).filter(Boolean));
  const all = await listAthletes(league.id);
  const free = all.filter((a) => !taken.has(a.id));
  return openModal({
    title: `Registrar en ${league.name}`,
    body: html`<p class="small muted">Cada persona queda una sola vez en la liga. Si ya existe alguien con el mismo nombre, dinos si es la misma persona.</p>
      <div class="stack">${loose.map((p) => {
        const twins = free.filter((a) => sameName(a.full_name, p.full_name));
        return html`<div class="field"><label for="lk-${p.id}">${p.full_name}</label>
          <select id="lk-${p.id}" data-player="${p.id}" required>
            ${twins.length ? html`<option value="">— ¿Es la misma persona? —</option>` : ''}
            <option value="new">Registrar como persona nueva</option>
            ${twins.map((a) => html`<option value="${a.id}">Es ${a.full_name}${describe(a) ? ` (${describe(a)})` : ' (sin documento)'}</option>`)}
          </select>
          ${all.some((a) => taken.has(a.id) && sameName(a.full_name, p.full_name)) ? html`<span class="hint danger-text">Ya hay alguien de la liga con este nombre en este torneo. Si es la misma persona, cancela y quita al jugador repetido.</span>` : ''}</div>`;
      })}</div>`,
    submitLabel: 'Registrar',
    onSubmit(_v, form) {
      const links = [...form.querySelectorAll('[data-player]')].map((s) => ({
        player: loose.find((p) => p.id === s.dataset.player), athlete_id: s.value === 'new' ? null : s.value,
      }));
      const used = links.map((l) => l.athlete_id).filter(Boolean);
      if (new Set(used).size !== used.length) throw new Error('Elegiste a la misma persona dos veces');
      return linkPlayersToLeague(league.id, team.tournament_id, links);
    },
  });
}
