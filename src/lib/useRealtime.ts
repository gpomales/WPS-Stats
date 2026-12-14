import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

// Escucha cambios en tiempo real (insertar, editar, borrar) en las tablas
// indicadas y llama `onChange` cada vez. Supabase envía el aviso por
// WebSocket, así que la página se actualiza sin refrescar.
// Solo funciona con tablas que están en la publicación `supabase_realtime`
// (hoy: games y events).
export function useRealtime(tables: string[], onChange: () => void) {
  const callback = useRef(onChange)
  callback.current = onChange
  const key = tables.join(',')

  useEffect(() => {
    let channel = supabase.channel(`cambios-${key}`)
    for (const table of key.split(',')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () =>
        callback.current(),
      )
    }
    channel.subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [key])
}
