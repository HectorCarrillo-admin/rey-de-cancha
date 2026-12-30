// Pestaña Deportistas: registro único de la liga. Solo lo ve quien gestiona la liga.

import { html, mount, on, fmtDate } from '../../../core/dom.js';
import { listAthletes, saveAthlete, deleteAthlete, athleteHistory } from '../../../data/repo.js';
import { openModal, confirmDialog, toast, toastError } from '../../../core/ui.js';
import { ageFrom, normalizeDoc } from '../../../lib/athletes.js';
import { statusTag } from '../../../components/views.js';
import { GENDERS } from '../../../components/league-form.js';

const DOCS = ['CC', 'TI', 'RC', 'CE', 'Pasaporte', 'Otro'];
const STATUS = { enabled: ['Habilitado', 'ok'], suspended: ['Suspendido', 'danger'], out: ['De baja', ''] };
const sel = (c) => (c ? html`selected` : '');

function fields(a = {}) {
  const p = a.private || {};
  return html`
    <div class="form-grid">
      <div class="field" style="grid-column:1/-1"><label for="at-name">Nombre completo *</label><input id="at-name" name="full_name" required maxlength="80" value="${a.full_name || ''}"></div>
      <div class="field"><label for="at-pos">Posición</label><input id="at-pos" name="position" maxlength="30" value="${a.position || ''}"></div>
      <div class="field"><label for="at-st">Estado</label><select id="at-st" name="status">${Object.entries(STATUS).map(([k, [l]]) => html`<option value="${k}" ${sel(a.status === k)}>${l}</option>`)}</select></div>
    </div>
    <fieldset class="card" style="box-shadow:none;margin-top:1rem"><legend><strong>🔒 Datos privados</strong></legend>
      <p class="hint small">Todos son opcionales y solo los ve quien gestiona la liga. Pide únicamente los que necesites.</p>
      <div class="form-grid">
        <div class="field"><label for="at-dt">Tipo de documento</label><select id="at-dt" name="doc_type">${DOCS.map((d) => html`<option ${sel(p.doc_type === d)}>${d}</option>`)}</select></div>
        <div class="field"><label for="at-dn">Número de documento</label><input id="at-dn" name="doc_number" maxlength="30" autocomplete="off" value="${p.doc_number || ''}"></div>
        <div class="field"><label for="at-bd">Fecha de nacimiento</label><input id="at-bd" type="date" name="birth_date" max="${new Date().toISOString().slice(0, 10)}" value="${p.birth_date || ''}"></div>
        <div class="field"><label for="at-g">Género</label><select id="at-g" name="gender"><option value="">Sin especificar</option>${GENDERS.map((g) => html`<option ${sel(p.gender === g)}>${g}</option>`)}</select></div>
        <div class="field"><label for="at-ph">Teléfono</label><input id="at-ph" type="tel" name="phone" maxlength="30" autocomplete="off" value="${p.phone || ''}"></div>
        <div class="field"><label for="at-ad">Dirección</label><input id="at-ad" name="address" maxlength="120" autocomplete="off" value="${p.address || ''}"></div>
      </div>
      <label class="check" style="margin-top:.8rem"><input type="checkbox" name="consent" ${p.consent_at ? html`checked` : ''}>
        <span>Tengo la autorización de esta persona para guardar sus datos. Si es menor de edad, la de su representante legal.</span></label>
    </fieldset>`;
}

export default {
  async render(el, { league, reload }) {
    const all = await listAthletes(league.id);
    const box = document.createElement('div');
    el.replaceChildren(box);
    mount(box, html`
      <div class="row between" style="margin-bottom:1rem">
        <input type="search" data-q placeholder="Buscar por nombre o documento…" aria-label="Buscar deportista" style="flex:1 1 240px;min-width:0">
        <button class="btn primary" data-add>+ Deportista</button></div>
      <div data-list></div>
      <p class="small muted" style="margin-top:.8rem">Cada persona se registra una sola vez y se inscribe en los equipos desde la pestaña <strong>Jugadores</strong> de cada edición.</p>`);
    const list = box.querySelector('[data-list]');
    const paint = (q = '') => {
      const text = q.trim().toLowerCase();
      const doc = normalizeDoc(q);
      const rows = all.filter((a) => !text || a.full_name.toLowerCase().includes(text) || (doc && a.private?.doc_number?.includes(doc)));
      mount(list, rows.length ? html`<div class="table-wrap"><table>
        <thead><tr><th>Nombre</th><th>Documento</th><th class="num">Edad</th><th>Posición</th><th>Estado</th><th></th></tr></thead>
        <tbody>${rows.map((a) => html`<tr><td><strong>${a.full_name}</strong></td>
          <td>${a.private?.doc_number ? `${a.private.doc_type} ${a.private.doc_number}` : html`<span class="muted">—</span>`}</td>
          <td class="num">${ageFrom(a.private?.birth_date) ?? '—'}</td><td>${a.position}</td>
          <td><span class="tag ${STATUS[a.status][1]}">${STATUS[a.status][0]}</span></td>
          <td style="text-align:right"><button class="btn sm" data-history="${a.id}">Historial</button>
            <button class="btn sm" data-edit="${a.id}">Editar</button> <button class="btn sm danger" data-del="${a.id}">Eliminar</button></td></tr>`)}</tbody></table></div>`
        : html`<div class="empty">${all.length ? 'Nadie coincide con la búsqueda.' : 'Aún no hay deportistas registrados.'}</div>`);
    };
    paint();
    box.querySelector('[data-q]').addEventListener('input', (e) => paint(e.target.value));

    const edit = async (a) => {
      const ok = await openModal({
        title: a ? `Editar ${a.full_name}` : 'Nuevo deportista',
        body: fields(a || undefined),
        onSubmit: ({ full_name, position, status, consent, ...v }) => {
          const priv = { ...v, doc_number: normalizeDoc(v.doc_number), birth_date: v.birth_date || null };
          const personal = priv.doc_number || priv.birth_date || priv.phone || priv.address;
          if (personal && !consent) throw new Error('Para guardar datos personales confirma que tienes la autorización');
          priv.consent_at = consent ? a?.private?.consent_at || new Date().toISOString() : null;
          return saveAthlete(a, league.id, { full_name, position, status }, priv);
        },
      });
      if (ok) { toast('Deportista guardado', 'ok'); reload(); }
    };
    const find = (id) => all.find((x) => x.id === id);
    box.querySelector('[data-add]').addEventListener('click', () => edit(null));
    on(box, 'click', '[data-edit]', (_e, b) => edit(find(b.dataset.edit)));
    on(box, 'click', '[data-del]', async (_e, b) => {
      const a = find(b.dataset.del);
      if (!(await confirmDialog(`¿Eliminar a ${a.full_name} del registro, con sus datos privados? Sus participaciones y goles se conservan en cada torneo.`, { okLabel: 'Eliminar' }))) return;
      try { await deleteAthlete(a.id); toast('Deportista eliminado', 'ok'); reload(); } catch (err) { toastError(err); }
    });
    on(box, 'click', '[data-history]', async (_e, b) => {
      const a = find(b.dataset.history);
      try {
        const rows = await athleteHistory(a.id);
        openModal({
          title: `Historial · ${a.full_name}`,
          body: rows.length ? html`<ul class="event-list">${rows.map((r) => html`<li><span><strong>${r.team?.name}</strong> · ${r.tournament?.name}
            <span class="muted small">${r.tournament?.start_date ? fmtDate(`${r.tournament.start_date}T12:00:00`) : ''} · ${r.events.length} eventos registrados</span></span>${r.tournament ? statusTag(r.tournament) : ''}</li>`)}</ul>`
            : html`<p class="muted">Todavía no está inscrito en ningún equipo.</p>`,
        });
      } catch (err) { toastError(err); }
    });
  },
};
