/**
 * Configuración de conexión a Supabase.
 *
 * Para compartir tu app en GitHub Pages / Netlify / Vercel:
 * Rellena SUPABASE_URL y SUPABASE_ANON_KEY con los datos de tu proyecto
 * (Project Settings -> API en Supabase).
 *
 * NOTA DE SEGURIDAD:
 * La clave "anon" (public) es segura para el navegador gracias a las políticas
 * Row Level Security (RLS) definidas en supabase_schema.sql.
 * NUNCA pegues aquí la clave "service_role".
 */
window.APP_CONFIG = {
  SUPABASE_URL: "https://hbunbycvskifhtwiutpv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_nn4NAOY9Ua02v5kNMvmK8Q_JepnZkpG",
  CURRENCY_SYMBOL: "€",
  LOCALE: "es-ES"
};
