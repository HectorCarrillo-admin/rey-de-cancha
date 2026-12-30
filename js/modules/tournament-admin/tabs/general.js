// Pestaña General: datos del torneo, ajustes de puntos y zona de peligro.

import { html, mount, on } from '../../../core/dom.js';
import { navigate } from '../../../core/router.js';
import { updateTournament, deleteTournament, savePhase, listMyLeagues } from '../../../data/repo.js';
import { toast, toastError, confirmDialog, openModal } from '../../../core/ui.js';
import { phaseTeams } from '../../../lib/phases.js';
import { tournamentFormHtml, bindTournamentForm } from '../../../components/tournament-form.js';

export default {
  id: 'general',
  label: 'General',
  async render(el, { bundle, perms, reload }) {
    const t = bundle.tournament;
    // Solo el dueño puede mover el torneo de liga; los demás conservan la que tiene.
    const leagues = perms.role === 'owner' ? await listMyLeagues() : [];
    if (leagues.length && bundle.league && !leagues.some((l) => l.id === bundle.league.id)) leagues.push(bundle.league);
    // Los ajustes pertenecen a cada fase con tabla.
    const phases = bundle.phases.filter((p) => p.kind !== 'knockout');
    const adjusted = phases.flatMap((phase) => phaseTeams(phase, bundle.teams)
      .filter((tm) => phase.settings.adjustments?.[tm.id])
      .map((tm) => ({ phase, tm, pts: phase.settings.adjustments[tm.id] })));

    mount(el, html`
      <div class="card">${tournamentFormHtml(t, { leagues })}</div>

      <div class="card" style="margin-top:1rem">
        <div class="row between"><h3 style="margin:0">Ajustes de puntos</h3><button class="btn sm" data-adjust>Agregar ajuste</button></div>
        <p class="small muted">Sanciones o bonificaciones que se suman o restan en la tabla (p. ej. −3 por no presentarse).</p>
        ${adjusted.length ? html`<ul class="event-list">${adjusted.map(({ phase, tm, pts }) => html`
          <li><span>${tm.name}: <strong>${pts > 0 ? '+' : ''}${pts} pts</strong>${phases.length > 1 ? html` <span class="muted">(${phase.name})</span>` : ''}</span>
          <button class="btn sm danger" data-unadjust="${tm.id}" data-phase="${phase.id}">Quitar</button></li>`)}</ul>` : html`<p class="small muted">Sin ajustes.</p>`}
      </div>

      ${perms.delete ? html`
      <div class="card" style="margin-top:1rem;border-color:#f3c1bc">
        <h3>Zona de peligro</h3>
        <p class="small muted">Eliminar el torneo borra para siempre equipos, jugadores, partidos y resultados.</p>
        <button class="btn danger" data-delete>Eliminar torneo</button>
      </div>` : ''}`);

    bindTournamentForm(el.querySelector('[data-tournament-form]'), async (data) => {
      try {
        await updateTournament(t.id, data);
        toast('Cambios guardados', 'ok');
        reload();
      } catch (err) { toastError(err, 'No se pudo guardar'); }
    }, t);

    const saveAdj = async (phaseId, teamId, pts) => {
      const phase = phases.find((p) => p.id === phaseId);
      const next = { ...(phase.settings.adjustments || {}) };
      if (pts) next[teamId] = pts; else delete next[teamId];
      await savePhase({ id: phase.id, settings: { ...phase.settings, adjustments: next } });
      toast('Ajuste guardado', 'ok');
      reload();
    };

    el.querySelector('[data-adjust]').addEventListener('click', () => {
      if (!bundle.teams.length) { toast('Primero agrega equipos'); return; }
      if (!phases.length) { toast('Los ajustes solo se aplican en fases con tabla de posiciones'); return; }
      openModal({
        title: 'Ajuste de puntos',
        body: html`<div class="form-grid">
          <div class="field"><label for="aj-phase">Fase</label><select id="aj-phase" name="phase">
            ${phases.map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select></div>
          <div class="field"><label for="aj-team">Equipo</label><select id="aj-team" name="team" required>
            ${bundle.teams.map((tm) => html`<option value="${tm.id}">${tm.name}</option>`)}</select></div>
          <div class="field"><label for="aj-pts">Puntos (+/−)</label><input id="aj-pts" name="pts" type="number" min="-99" max="99" required value="-3"></div></div>`,
        onSubmit: (v) => saveAdj(v.phase, v.team, Number(v.pts) || 0),
      });
    });

    on(el, 'click', '[data-unadjust]', async (_e, btn) => {
      try { await saveAdj(btn.dataset.phase, btn.dataset.unadjust, 0); } catch (err) { toastError(err); }
    });

    el.querySelector('[data-delete]')?.addEventListener('click', async () => {
      const ok = await confirmDialog(`¿Eliminar «${t.name}»? Esta acción no se puede deshacer.`, { okLabel: 'Eliminar para siempre' });
      if (!ok) return;
      try {
        await deleteTournament(t.id);
        toast('Torneo eliminado', 'ok');
        navigate('/panel');
      } catch (err) { toastError(err, 'No se pudo eliminar'); }
    });
  },
};
