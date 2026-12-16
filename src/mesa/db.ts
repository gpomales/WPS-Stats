import { openDB, type DBSchema } from 'idb'
import type { Game, Player, Team } from '../lib/types'

// =====================================================================
// Base de datos LOCAL del dispositivo de la mesa (IndexedDB).
//
// Todo lo que la mesa necesita durante un juego se guarda aquí:
//  - `games`:  una copia del juego, sus equipos y jugadores, para poder
//              abrir la mesa aunque no haya internet.
//  - `events`: cada jugada marcada. `synced = false` significa que todavía
//              no llegó a Supabase; el sincronizador la enviará sola.
// =====================================================================

export type EventType =
  | 'gol'
  | 'tiro_fallado'
  | 'expulsion'
  | 'penal'
  | 'robo'
  | 'perdida'
  | 'sprint'
  | 'tiempo_muerto'
  | 'tarjeta'
  | 'cambio'
  | 'inicio_cuarto'
  | 'fin_cuarto'

export interface LocalEvent {
  id: string // generado aquí (crypto.randomUUID), el servidor lo respeta
  game_id: string
  period: number
  clock_seconds: number | null // no usamos reloj de juego: siempre null
  type: EventType
  team_id: string | null
  player_id: string | null
  other_player_id: string | null
  details: Record<string, unknown>
  device_id: string
  recorded_at: string // hora real del dispositivo (ISO)
  deleted_at: string | null
  synced: boolean // ¿ya está en Supabase?
}

export interface GamePlayer {
  team_id: string
  player_id: string
  cap_number: number
  is_starter: boolean
  player: Player
}

export interface CachedGame {
  id: string
  game: Game
  home: Team
  away: Team
  players: GamePlayer[]
  cached_at: string
}

interface MesaDB extends DBSchema {
  games: { key: string; value: CachedGame }
  events: {
    key: string
    value: LocalEvent
    indexes: { by_game: string; by_synced: number }
  }
}

export const db = openDB<MesaDB>('wps-mesa', 1, {
  upgrade(database) {
    database.createObjectStore('games', { keyPath: 'id' })
    const events = database.createObjectStore('events', { keyPath: 'id' })
    events.createIndex('by_game', 'game_id')
    // IndexedDB no indexa booleanos, así que guardamos 0/1 en el índice.
    events.createIndex('by_synced', 'synced_flag' as never)
  },
})

// Identificador de ESTE dispositivo (para saber qué oficial marcó qué).
export function deviceId(): string {
  let id = localStorage.getItem('wps-device-id')
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem('wps-device-id', id)
  }
  return id
}

export async function saveEvent(event: LocalEvent) {
  const d = await db
  await d.put('events', { ...event, synced_flag: event.synced ? 1 : 0 } as LocalEvent)
}

export async function gameEvents(gameId: string): Promise<LocalEvent[]> {
  const d = await db
  const all = await d.getAllFromIndex('events', 'by_game', gameId)
  return all.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
}

export async function pendingEvents(): Promise<LocalEvent[]> {
  const d = await db
  return d.getAllFromIndex('events', 'by_synced', 0 as never)
}
