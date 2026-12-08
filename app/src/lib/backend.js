// Elige el backend: Supabase si está configurado en .env, si no, modo demo.
import { createSupabaseBackend } from './backend-supabase.js';
import { createDemoBackend } from './backend-demo.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const backend = url && key ? createSupabaseBackend(url, key) : createDemoBackend();
