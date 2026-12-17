import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useSession } from './useSession'

export type StaffRole = 'admin' | 'oficial'

// Sesión + rol del usuario dentro del personal de la liga.
// role = null: entró, pero nadie lo ha invitado (no tiene permisos).
export function useStaff() {
  const { session, loading: sessionLoading } = useSession()
  const [role, setRole] = useState<StaffRole | null>(null)
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void (async () => {
      // Si tenía una invitación pendiente, la acepta ahora.
      const key = `wps-rol-${userId}`
      let found: StaffRole | null
      try {
        await supabase.rpc('claim_staff_invite')
        const { data, error } = await supabase.from('staff').select('role').eq('user_id', userId).maybeSingle<{ role: StaffRole }>()
        if (error) throw error
        found = data?.role ?? null
        if (found) localStorage.setItem(key, found)
        else localStorage.removeItem(key)
      } catch {
        // Sin internet (ej. la mesa en la piscina): usamos el último rol conocido.
        found = localStorage.getItem(key) as StaffRole | null
      }
      if (cancelled) return
      setRole(found)
      setCheckedFor(userId)
    })()
    return () => {
      cancelled = true
    }
  }, [userId])

  const loading = sessionLoading || (!!userId && checkedFor !== userId)
  return { session, loading, role: userId ? role : null }
}
