import { createClient } from '@supabase/supabase-js'

// Estos dos valores vienen del panel de Supabase (Project Settings > API).
// La "anon key" es pública: solo permite lo que las reglas RLS dejan
// (leer todo, y escribir solo si el usuario es parte del personal).
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && anonKey)

export const supabase = createClient(
  url ?? 'http://localhost:54321',
  anonKey ?? 'falta-configurar',
)
