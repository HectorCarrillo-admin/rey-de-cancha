// Configuración de la app. Es el único archivo que hay que editar para conectar Supabase.
//
// La clave "publishable" (antes "anon key") de Supabase es pública por diseño (va en el navegador).
// La seguridad la ponen las políticas RLS de supabase/schema.sql.
// NUNCA pongas aquí la clave "secret" ni la "service_role".

export const config = {
  appName: 'Rey de Cancha',

  // 'auto'     → usa Supabase si hay URL y clave; si no, modo demo.
  // 'supabase' → obliga Supabase.
  // 'local'    → modo demo: datos de prueba guardados en este navegador (localStorage).
  dataMode: 'auto',

  supabaseUrl: 'https://dpdttnmnweuawriotvsg.supabase.co',
  supabaseAnonKey: 'sb_publishable_cAOifkcbk_iKz8Mrgt7QAQ_GwzuP7DJ', // clave «publishable» (pública)

  // Muestra el botón "Entrar con Google" (requiere activar el proveedor en Supabase).
  googleLogin: false,
};
