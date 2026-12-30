// Formulario de datos del torneo. Lo usan "Crear torneo" y la pestaña "General" del panel.

import { html, formToObject } from '../core/dom.js';
import { listSports, getSport, effectiveSettings } from '../sports/index.js';
import { FORMAT_LABELS, STATUS_LABELS } from './views.js';
import { imageField, bindImageFields } from './media.js';

const opt = (value, label, current) => html`<option value="${value}" ${String(value) === String(current) ? html`selected` : ''}>${label}</option>`;

/**
 * @param {object} t        torneo (o valores iniciales)
 * @param {object} opts     { leagues: ligas que puede usar esta persona, creating, base: edición de la que se copia }
 */
export function tournamentFormHtml(t = {}, { leagues = [], creating = false, base = null } = {}) {
  const sport = getSport(t.sport || 'futbol');
  const s = effectiveSettings({ ...t, sport: sport.id });
  return html`
    <form class="form" data-tournament-form novalidate>
      <div class="form-grid">
        <div class="field" style="grid-column:1/-1">
          <label for="tf-name">Nombre del torneo *</label>
          <input id="tf-name" name="name" required minlength="2" maxlength="120" value="${t.name || ''}" placeholder="Liga Barrial Apertura 2026">
        </div>
        <div class="field">
          <label for="tf-sport">Deporte</label>
          <select id="tf-sport" name="sport">${listSports().map((sp) => opt(sp.id, `${sp.icon} ${sp.name}`, sport.id))}</select>
        </div>
        <div class="field">
          <label for="tf-modality">Modalidad</label>
          <input id="tf-modality" name="modality" list="tf-modalities" value="${t.modality || ''}" placeholder="${sport.modalities[0]}">
          <datalist id="tf-modalities">${sport.modalities.map((m) => html`<option value="${m}">`)}</datalist>
        </div>
        ${leagues.length ? html`<div class="field">
          <label for="tf-league">Liga</label>
          <select id="tf-league" name="league_id"><option value="">Sin liga (torneo suelto)</option>${leagues.map((l) => opt(l.id, l.name, t.league_id))}</select>
        </div>` : ''}
        ${creating && !base ? html`<div class="field">
          <label for="tf-format">Fases iniciales</label>
          <select id="tf-format" name="format">${Object.entries(FORMAT_LABELS).map(([v, l]) => opt(v, l, t.format || 'league'))}</select>
          <span class="hint">Después puedes agregar, quitar o cambiar fases.</span>
        </div>` : ''}
        <div class="field">
          <label for="tf-status">Estado</label>
          <select id="tf-status" name="status">${Object.entries(STATUS_LABELS).map(([v, l]) => opt(v, l, t.status || 'draft'))}</select>
        </div>
        <div class="field">
          <label for="tf-season">Temporada</label>
          <input id="tf-season" name="season" value="${t.season || ''}" placeholder="2026-I">
        </div>
        <div class="field">
          <label for="tf-location">Sede</label>
          <input id="tf-location" name="location" value="${t.location || ''}" placeholder="Polideportivo Municipal">
        </div>
        <div class="field">
          <label for="tf-start">Inicio</label>
          <input id="tf-start" type="date" name="start_date" value="${t.start_date || ''}">
        </div>
        <div class="field">
          <label for="tf-end">Fin</label>
          <input id="tf-end" type="date" name="end_date" value="${t.end_date || ''}">
        </div>
        <div class="field">
          <label for="tf-fee">Costo de inscripción</label>
          <input id="tf-fee" name="entry_fee" maxlength="60" value="${t.entry_fee || ''}" placeholder="Gratis, $200.000 por equipo…"><span class="hint">Solo informativo: aquí no se cobra.</span>
        </div>
        <div class="field">
          <label for="tf-max">Máximo de equipos</label>
          <input id="tf-max" type="number" name="max_teams" min="2" max="500" value="${t.max_teams ?? ''}" placeholder="Sin límite">
        </div>
      </div>
      ${base ? html`<div class="card" style="box-shadow:none">
        <strong>Copiar de «${base.name}»</strong>
        <p class="hint small">Las reglas y las fases se copian siempre, sin partidos ni resultados.</p>
        <label class="check"><input type="checkbox" name="copyTeams" checked> Copiar los equipos</label>
        <label class="check"><input type="checkbox" name="copyPlayers" checked> Copiar también sus jugadores habilitados</label>
      </div>` : ''}

      <fieldset class="card" style="box-shadow:none">
        <legend><strong>Reglas de puntuación</strong></legend>
        <div class="form-grid">
          <div class="field"><label for="tf-win">Puntos por victoria</label><input id="tf-win" type="number" min="0" max="10" name="pts_win" value="${s.points.win}"></div>
          <div class="field" data-draw-field ${sport.allowDraw ? '' : html`hidden`}><label for="tf-draw">Puntos por empate</label><input id="tf-draw" type="number" min="0" max="10" name="pts_draw" value="${s.points.draw}"></div>
          <div class="field"><label for="tf-loss">Puntos por derrota</label><input id="tf-loss" type="number" min="0" max="10" name="pts_loss" value="${s.points.loss}"></div>
          <div class="field"><label for="tf-yellow">Amarillas para suspensión</label><input id="tf-yellow" type="number" min="0" max="20" name="yellowLimit" value="${s.yellowLimit ?? 0}"><span class="hint">0 = sin acumulación</span></div>
          <div class="field" data-clock-field ${sport.clock ? '' : html`hidden`}><label for="tf-pmin">Minutos por periodo</label><input id="tf-pmin" type="number" min="1" max="90" name="periodMinutes" value="${s.periodMinutes || sport.clock?.periodMinutes || ''}"><span class="hint" data-clock-hint>${sport.clock ? `${sport.clock.periods} periodos · reloj en vivo` : ''}</span></div>
        </div>
        <div class="form-grid" style="margin-top:.6rem" ${creating && !base ? '' : html`hidden`}>
          <label class="check" data-format-only="league"><input type="checkbox" name="doubleRound" ${s.doubleRound ? html`checked` : ''}> Ida y vuelta</label>
          <div class="field" data-format-only="groups"><label for="tf-groups">Número de grupos</label><input id="tf-groups" type="number" min="2" max="16" name="groupCount" value="${s.groupCount || 2}"></div>
          <div class="field" data-format-only="groups"><label for="tf-qual">Clasifican por grupo</label><input id="tf-qual" type="number" min="1" max="8" name="qualifyPerGroup" value="${s.qualifyPerGroup || 2}"></div>
        </div>
        <p class="hint small" style="margin-top:.5rem" data-sport-note>${sport.name}: los desempates son ${sport.tiebreakers.join(' → ').toUpperCase()}.</p>
      </fieldset>

      <div class="field"><label for="tf-desc">Descripción</label><textarea id="tf-desc" name="description" rows="2">${t.description || ''}</textarea></div>
      <div class="field"><label for="tf-prizes">Premios</label><textarea id="tf-prizes" name="prizes" rows="2">${t.prizes || ''}</textarea></div>
      <div class="field"><label for="tf-rules">Bases / reglamento</label><textarea id="tf-rules" name="rules_text" rows="4">${t.rules_text || ''}</textarea></div>
      ${imageField('cover', t.cover, 'Portada', 'cover')}
      <label class="check"><input type="checkbox" name="is_public" ${t.is_public !== false ? html`checked` : ''}> Torneo público (cualquiera puede verlo sin cuenta)</label>

      <div class="row"><button class="btn primary" type="submit">Guardar</button></div>
    </form>`;
}

/**
 * Activa la interactividad del formulario (campos según deporte y formato).
 * Llama onSubmit(datos, { phaseOptions, copyTeams, copyPlayers }).
 */
export function bindTournamentForm(form, onSubmit, current = {}) {
  const resolveImages = bindImageFields(form);
  const sync = () => {
    const sport = getSport(form.sport.value);
    const format = form.elements.format?.value;
    form.querySelector('[data-draw-field]').hidden = !sport.allowDraw;
    form.querySelectorAll('[data-format-only]').forEach((el) => { el.hidden = el.dataset.formatOnly !== format; });
    form.querySelector('#tf-modalities').innerHTML = sport.modalities.map((m) => `<option value="${m}">`).join('');
    form.querySelector('[data-clock-field]').hidden = !sport.clock;
    form.querySelector('[data-clock-hint]').textContent = sport.clock ? `${sport.clock.periods} periodos · reloj en vivo` : '';
    form.querySelector('[data-sport-note]').textContent = `${sport.name}: los desempates son ${sport.tiebreakers.join(' → ').toUpperCase()}.`;
  };
  form.sport.addEventListener('change', () => {
    // Al cambiar de deporte se cargan sus puntos por defecto.
    const d = getSport(form.sport.value).defaults;
    form.pts_win.value = d.points.win; form.pts_draw.value = d.points.draw; form.pts_loss.value = d.points.loss;
    form.yellowLimit.value = d.yellowLimit ?? 0;
    form.periodMinutes.value = getSport(form.sport.value).clock?.periodMinutes || '';
    sync();
  });
  form.elements.format?.addEventListener('change', sync);
  const copyTeams = form.elements.copyTeams;
  copyTeams?.addEventListener('change', () => {
    form.elements.copyPlayers.disabled = !copyTeams.checked;
    if (!copyTeams.checked) form.elements.copyPlayers.checked = false;
  });
  sync();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const v = formToObject(form);
    if (v.start_date && v.end_date && v.end_date < v.start_date) {
      form.end_date.setCustomValidity('La fecha de fin no puede ser anterior al inicio');
      form.reportValidity();
      form.end_date.setCustomValidity('');
      return;
    }
    const sportDefaults = getSport(v.sport).defaults;
    const data = {
      name: v.name, sport: v.sport, modality: v.modality, format: v.format || current.format || 'league', status: v.status, season: v.season,
      location: v.location, start_date: v.start_date || null, end_date: v.end_date || null,
      description: v.description, prizes: v.prizes, rules_text: v.rules_text, is_public: v.is_public,
      league_id: v.league_id === undefined ? current.league_id ?? null : v.league_id || null,
      entry_fee: v.entry_fee, max_teams: v.max_teams || null, cover: v.cover,
      settings: {
        ...(current.settings || {}),
        points: { ...sportDefaults.points, ...(current.settings?.points || {}), win: v.pts_win ?? 0, draw: v.pts_draw ?? 0, loss: v.pts_loss ?? 0 },
        yellowLimit: v.yellowLimit ?? 0,
        periodMinutes: v.periodMinutes || null,
      },
    };
    const extra = {
      phaseOptions: { doubleRound: !!v.doubleRound, groupCount: v.groupCount || 2, qualifyPerGroup: v.qualifyPerGroup || 2 },
      copyTeams: !!v.copyTeams, copyPlayers: !!v.copyPlayers,
    };
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try { await onSubmit(await resolveImages(data), extra); } finally { btn.disabled = false; }
  });
}
