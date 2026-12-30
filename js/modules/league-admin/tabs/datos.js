// Pestaña Datos: edición de la liga y eliminación.

import { html, mount } from '../../../core/dom.js';
import { navigate } from '../../../core/router.js';
import { saveLeague, deleteLeague } from '../../../data/repo.js';
import { confirmDialog, toast, toastError } from '../../../core/ui.js';
import { leagueFormHtml, bindLeagueForm } from '../../../components/league-form.js';

export default {
  render(el, { league, editions, reload }) {
    mount(el, html`<div class="card">${leagueFormHtml(league)}</div>
      <p class="small muted">Si cambias la dirección pública, los enlaces que ya compartiste dejan de funcionar.</p>
      <div class="card" style="margin-top:1rem;border-color:#f3c1bc"><h3>Zona de peligro</h3>
        <p class="small muted">Se borra la liga con su registro de deportistas y sus datos privados. Las ${editions.length} ediciones se conservan como torneos sueltos.</p>
        <button class="btn danger" data-delete>Eliminar liga</button></div>`);
    bindLeagueForm(el.querySelector('[data-league-form]'), async (v, images) => {
      try { await saveLeague({ id: league.id, ...(await images(v)) }); toast('Cambios guardados', 'ok'); reload(); } catch (err) { toastError(err, 'No se pudo guardar'); }
    }, league);
    el.querySelector('[data-delete]').addEventListener('click', async () => {
      if (!(await confirmDialog(`¿Eliminar «${league.name}» y su registro de deportistas? No se puede deshacer.`, { okLabel: 'Eliminar para siempre' }))) return;
      try { await deleteLeague(league.id); toast('Liga eliminada', 'ok'); navigate('/panel'); } catch (err) { toastError(err, 'No se pudo eliminar'); }
    });
  },
};
