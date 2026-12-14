import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

// Carga todas las filas de una tabla, ordenadas. `reload` vuelve a pedirlas.
export function useTable<T>(table: string, orderBy: string, ascending = true) {
  const [rows, setRows] = useState<T[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from(table).select('*').order(orderBy, { ascending })
    setError(error?.message ?? null)
    setRows((data ?? []) as T[])
    setLoading(false)
  }, [table, orderBy, ascending])

  useEffect(() => {
    void reload()
  }, [reload])

  return { rows, error, loading, reload }
}
