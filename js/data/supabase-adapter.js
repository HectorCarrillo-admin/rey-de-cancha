// Adaptador Supabase. La librería se carga desde CDN solo en este modo.

const SUPABASE_CDN = 'https://esm.sh/@supabase/supabase-js@2';

function translate(error) {
  const msg = error?.message || String(error);
  if (/leagues_slug_key/i.test(msg)) return 'Esa dirección ya está ocupada';
  if (/leagues_slug_check/i.test(msg)) return 'La dirección debe tener de 3 a 40 letras minúsculas, números o guiones';
  if (/teams_club_once/i.test(msg)) return 'Ese equipo ya está inscrito en el torneo';
  if (/players_athlete_once/i.test(msg)) return 'Ese deportista ya juega en otro equipo de este torneo';
  if (/athlete_doc_once/i.test(msg)) return 'Ya hay un deportista con ese documento en la liga';
  if (/row-level security|permission denied|violates row-level/i.test(msg)) return 'No tienes permiso para esta acción';
  if (/Invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos';
  if (/Email not confirmed/i.test(msg)) return 'Confirma tu correo antes de entrar (revisa tu bandeja)';
  if (/User already registered/i.test(msg)) return 'Ese correo ya tiene cuenta';
  if (/Password should be/i.test(msg)) return 'La contraseña debe tener al menos 6 caracteres';
  return msg;
}

function unwrap({ data, error }) {
  if (error) throw new Error(translate(error));
  return data;
}

export async function createSupabaseAdapter(config) {
  const { createClient } = await import(SUPABASE_CDN);
  const sb = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const redirectTo = `${location.origin}${location.pathname}`;

  async function loadProfile(user) {
    if (!user) return null;
    const profile = unwrap(await sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
    return { user: { id: user.id, email: user.email }, profile };
  }

  function applyFilters(qb, q = {}) {
    for (const [k, v] of Object.entries(q.eq || {})) qb = v === null ? qb.is(k, null) : qb.eq(k, v);
    for (const [k, v] of Object.entries(q.in || {})) qb = qb.in(k, v);
    return qb;
  }

  return {
    mode: 'supabase',

    async currentSession() {
      const { data } = await sb.auth.getSession();
      return data.session ? loadProfile(data.session.user) : null;
    },

    onAuthChange(cb) {
      sb.auth.onAuthStateChange((_event, session) => {
        // Diferido: llamar a Supabase dentro del callback puede bloquear el cliente.
        setTimeout(async () => {
          try { cb(session ? await loadProfile(session.user) : null); } catch (e) { console.error(e); }
        }, 0);
      });
    },

    async signIn(email, password) {
      const data = unwrap(await sb.auth.signInWithPassword({ email, password }));
      return loadProfile(data.user);
    },

    async signUp(email, password, fullName) {
      const data = unwrap(await sb.auth.signUp({
        email, password, options: { data: { full_name: fullName }, emailRedirectTo: redirectTo },
      }));
      // Si el proyecto exige confirmar correo, no hay sesión todavía.
      return data.session ? loadProfile(data.user) : { pendingConfirmation: true };
    },

    async signInWithGoogle() {
      unwrap(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } }));
    },

    async signOut() { unwrap(await sb.auth.signOut()); },

    async list(table, q = {}) {
      for (const v of Object.values(q.in || {})) if (!v.length) return [];
      let qb = applyFilters(sb.from(table).select('*'), q);
      if (q.order) qb = qb.order(q.order[0], { ascending: q.order[1] !== false });
      if (q.limit) qb = qb.limit(q.limit);
      return unwrap(await qb);
    },

    async get(table, id) {
      return unwrap(await sb.from(table).select('*').eq('id', id).maybeSingle());
    },

    async insert(table, rows) {
      const many = Array.isArray(rows);
      if (many && !rows.length) return [];
      const data = unwrap(await sb.from(table).insert(many ? rows : [rows]).select());
      return many ? data : data[0];
    },

    async update(table, id, patch) {
      const data = unwrap(await sb.from(table).update(patch).eq('id', id).select());
      if (!data.length) throw new Error('No tienes permiso para esta acción');
      return data[0];
    },

    /**
     * Actualiza solo si la fila sigue como se espera (control de concurrencia).
     * `expect` = { 'clock->>rev': '3' }. Devuelve la fila, o null si otro la cambió antes.
     */
    async updateIf(table, id, patch, expect) {
      let qb = sb.from(table).update(patch).eq('id', id);
      for (const [k, v] of Object.entries(expect || {})) qb = v == null ? qb.is(k, null) : qb.eq(k, String(v));
      const data = unwrap(await qb.select());
      return data[0] || null;
    },

    async remove(table, id) {
      unwrap(await sb.from(table).delete().eq('id', id));
    },

    async removeWhere(table, eq) {
      unwrap(await applyFilters(sb.from(table).delete(), { eq }));
    },

    async rpc(name, args = {}) {
      return unwrap(await sb.rpc(name, args));
    },

    /**
     * Tiempo real (Supabase Realtime). Llama cb({ type, row }) con cada cambio de la tabla.
     * `filter` = { column, value } opcional. Respeta las reglas RLS de lectura.
     * Devuelve una función para cancelar la suscripción.
     */
    subscribe(table, filter, cb) {
      const opts = { event: '*', schema: 'public', table };
      if (filter) opts.filter = `${filter.column}=eq.${filter.value}`;
      const name = `rt-${table}-${filter ? filter.value : 'all'}-${Math.random().toString(36).slice(2, 8)}`;
      const ch = sb.channel(name)
        .on('postgres_changes', opts, (p) => {
          const row = p.new && Object.keys(p.new).length ? p.new : p.old;
          try { cb({ type: p.eventType, row }); } catch (e) { console.error(e); }
        })
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },

    /** Sube una imagen ya reducida a la carpeta de la cuenta y devuelve su dirección pública. */
    async uploadImage(blob) {
      const { data } = await sb.auth.getUser();
      if (!data.user) throw new Error('Necesitas iniciar sesión');
      const ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[blob.type];
      const path = `${data.user.id}/${crypto.randomUUID()}.${ext}`;
      unwrap(await sb.storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' }));
      return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
    },

    /** Diferencia (ms) entre la hora del servidor y la del dispositivo. */
    async serverOffset() {
      const t0 = Date.now();
      const iso = unwrap(await sb.rpc('server_now'));
      const t1 = Date.now();
      return Date.parse(iso) - (t0 + t1) / 2;
    },
  };
}
