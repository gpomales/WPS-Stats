import { supabase } from '../lib/supabase'
import type { Game, Team } from '../lib/types'
import { db, saveEvent, type CachedGame, type GamePlayer, type LocalEvent } from './db'

// =====================================================================
// Descarga un juego (equipos, jugadores vestidos y jugadas ya marcadas)
// y lo guarda en el dispositivo. Si no hay internet, usa la copia local.
// =====================================================================

export async function loadGame(gameId: string): Promise<CachedGame | null> {
  const d = await db
  const cached = await d.get('games', gameId)
  if (!navigator.onLine) return cached ?? null

  try {
    const { data: game, error } = await supabase.from('games').select('*').eq('id', gameId).single<Game>()
    if (error) throw error
    const [{ data: teams }, { data: players }] = await Promise.all([
      supabase.from('teams').select('*').in('id', [game.home_team_id, game.away_team_id]),
      supabase.from('game_players').select('team_id, player_id, cap_number, is_starter, player:players(*)').eq('game_id', gameId),
    ])
    const home = (teams as Team[]).find((t) => t.id === game.home_team_id)!
    const away = (teams as Team[]).find((t) => t.id === game.away_team_id)!
    const fresh: CachedGame = {
      id: gameId,
      game,
      home,
      away,
      players: ((players ?? []) as unknown as GamePlayer[]).sort((a, b) => a.cap_number - b.cap_number),
      cached_at: new Date().toISOString(),
    }
    await d.put('games', fresh)
    await pullEvents(gameId)
    return fresh
  } catch {
    return cached ?? null // si falla la red a mitad, usamos lo guardado
  }
}

// Trae las jugadas que marcó el OTRO oficial (u otro dispositivo) y las
// mezcla con las locales. Nunca pisa una jugada local que no se ha enviado.
export async function pullEvents(gameId: string) {
  const { data, error } = await supabase.from('events').select('*').eq('game_id', gameId)
  if (error || !data) return
  for (const row of data) await mergeRemote(row as LocalEvent)
}

export async function mergeRemote(row: Omit<LocalEvent, 'synced'>) {
  const d = await db
  const local = await d.get('events', row.id)
  if (local && !local.synced) return
  await saveEvent({
    id: row.id,
    game_id: row.game_id,
    period: row.period,
    clock_seconds: row.clock_seconds,
    type: row.type,
    team_id: row.team_id,
    player_id: row.player_id,
    other_player_id: row.other_player_id,
    details: row.details ?? {},
    device_id: row.device_id,
    recorded_at: row.recorded_at,
    deleted_at: row.deleted_at,
    synced: true,
  })
}

// Escucha en tiempo real las jugadas nuevas de este juego.
export function watchGameEvents(gameId: string, onChange: () => void) {
  const channel = supabase
    .channel(`mesa-${gameId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `game_id=eq.${gameId}` }, async (payload) => {
      if (payload.new && 'id' in payload.new) await mergeRemote(payload.new as LocalEvent)
      onChange()
    })
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}

export async function setGameStatus(gameId: string, status: Game['status']) {
  const { error } = await supabase.from('games').update({ status }).eq('id', gameId)
  if (error) throw error
  const d = await db
  const cached = await d.get('games', gameId)
  if (cached) await d.put('games', { ...cached, game: { ...cached.game, status } })
}
