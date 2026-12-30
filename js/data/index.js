// Punto único de acceso a datos. Elige el adaptador según config.js.
// Todos los adaptadores cumplen la misma interfaz:
//
//   mode                                 'supabase' | 'local'
//   currentSession()                     → { user, profile } | null
//   onAuthChange(cb)
//   signIn(email, password) / signUp(email, password, fullName) / signInWithGoogle() / signOut()
//   list(table, { eq, in, order: [col, asc], limit })   → filas
//   get(table, id)                       → fila | null
//   insert(table, fila | filas)          → fila | filas
//   update(table, id, cambios)           → fila
//   updateIf(table, id, cambios, espera) → fila | null si otro la cambió antes (concurrencia)
//   remove(table, id)
//   removeWhere(table, eq)
//   rpc(nombre, args)
//   subscribe(tabla, { column, value } | null, cb({ type, row })) → cancelar()   (tiempo real)
//   uploadImage(blob)                    → dirección de la imagen
//   serverOffset()                       → ms de diferencia con la hora del servidor
//
// Los módulos no usan `db` directamente: usan repo.js.

import { config } from '../config.js';

let adapter = null;

export function resolveMode() {
  if (config.dataMode === 'local') return 'local';
  if (config.dataMode === 'supabase') return 'supabase';
  return config.supabaseUrl && config.supabaseAnonKey ? 'supabase' : 'local';
}

export async function initData() {
  const mode = resolveMode();
  if (mode === 'supabase') {
    const { createSupabaseAdapter } = await import('./supabase-adapter.js');
    adapter = await createSupabaseAdapter(config);
  } else {
    const { createLocalAdapter } = await import('./local-adapter.js');
    adapter = await createLocalAdapter();
  }
  return adapter;
}

export function db() {
  if (!adapter) throw new Error('La capa de datos no está inicializada');
  return adapter;
}
