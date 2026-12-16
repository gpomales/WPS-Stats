import { supabase } from '../lib/supabase'
import { db, pendingEvents, saveEvent, type LocalEvent } from './db'

// =====================================================================
// Sincronizador: envía a Supabase las jugadas que aún no han llegado.
//
// - Usa `upsert` por id: si una jugada se reenvía (porque se cayó la señal
//   a mitad del envío) o se editó después, el servidor la actualiza en vez
//   de duplicarla.
// - Corre cada pocos segundos, al volver la conexión y después de marcar
//   una jugada. Si falla, simplemente lo intenta en la próxima vuelta.
// =====================================================================

export interface SyncStatus {
  pending: number
  online: boolean
  lastError: string | null
  lastSyncAt: string | null
}

let status: SyncStatus = {
  pending: 0,
  online: navigator.onLine,
  lastError: null,
  lastSyncAt: null,
}
const listeners = new Set<(s: SyncStatus) => void>()
let running = false

function emit(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch }
  listeners.forEach((l) => l(status))
}

export function subscribeSync(listener: (s: SyncStatus) => void) {
  listeners.add(listener)
  listener(status)
  return () => listeners.delete(listener)
}

// Convierte la jugada local en la fila que espera la tabla `events`.
function toRow(e: LocalEvent) {
  return {
    id: e.id,
    game_id: e.game_id,
    period: e.period,
    clock_seconds: e.clock_seconds,
    type: e.type,
    team_id: e.team_id,
    player_id: e.player_id,
    other_player_id: e.other_player_id,
    details: e.details,
    device_id: e.device_id,
    recorded_at: e.recorded_at,
    deleted_at: e.deleted_at,
  }
}

// Cambios de estado del juego (en_vivo / final) pendientes de enviar.
const STATUS_KEY = 'wps-pending-status'
export function queueGameStatus(gameId: string, status: string) {
  const pending = JSON.parse(localStorage.getItem(STATUS_KEY) ?? '{}') as Record<string, string>
  pending[gameId] = status
  localStorage.setItem(STATUS_KEY, JSON.stringify(pending))
  void flush()
}

async function flushStatuses() {
  const pending = JSON.parse(localStorage.getItem(STATUS_KEY) ?? '{}') as Record<string, string>
  for (const [gameId, status] of Object.entries(pending)) {
    const { error } = await supabase.from('games').update({ status }).eq('id', gameId)
    if (error) throw error
    delete pending[gameId]
    localStorage.setItem(STATUS_KEY, JSON.stringify(pending))
  }
}

export async function flush() {
  if (running) return
  running = true
  try {
    if (navigator.onLine) await flushStatuses()
    const pending = await pendingEvents()
    emit({ pending: pending.length })
    if (pending.length === 0 || !navigator.onLine) return

    // Enviamos en orden, en grupos de 50.
    pending.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
    for (let i = 0; i < pending.length; i += 50) {
      const batch = pending.slice(i, i + 50)
      const { error } = await supabase.from('events').upsert(batch.map(toRow), { onConflict: 'id' })
      if (error) throw error
      // Solo se marcan como enviadas si la versión local no cambió mientras tanto.
      const d = await db
      for (const sent of batch) {
        const current = await d.get('events', sent.id)
        if (current && JSON.stringify(toRow(current)) === JSON.stringify(toRow(sent))) {
          await saveEvent({ ...current, synced: true })
        }
      }
    }
    emit({ pending: (await pendingEvents()).length, lastError: null, lastSyncAt: new Date().toISOString() })
  } catch (err) {
    emit({ lastError: err instanceof Error ? err.message : String(err) })
  } finally {
    running = false
  }
}

let started = false
export function startSync() {
  if (started) return
  started = true
  window.addEventListener('online', () => {
    emit({ online: true })
    void flush()
  })
  window.addEventListener('offline', () => emit({ online: false }))
  setInterval(() => void flush(), 5000)
  void flush()
}
