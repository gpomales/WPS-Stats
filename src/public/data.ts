import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import type { Game, Season, Team } from '../lib/types'

// Carga datos con una función async y los recarga cuando la mesa
// cambia un juego o marca una jugada (tiempo real).
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const fn = useRef(load)
  fn.current = load
  const reload = useCallback(async () => setData(await fn.current()), deps)
  useEffect(() => {
    void reload()
  }, [reload])
  useRealtime(['games', 'events'], () => void reload())
  return data
}

export async function rows<T>(q: PromiseLike<{ data: unknown }>): Promise<T[]> {
  const { data } = await q
  return (data ?? []) as T[]
}

export async function activeSeason(): Promise<Season | null> {
  const s = await rows<Season>(supabase.from('seasons').select('*').order('starts_on', { ascending: false }))
  return s.find((x) => x.is_active) ?? s[0] ?? null
}

export interface Score {
  game_id: string
  home_score: number
  away_score: number
  home_shootout?: number | null
  away_shootout?: number | null
}

// Estadísticas de jugador (vista player_season_stats)
export interface PlayerSeasonStats {
  season_id: string
  player_id: string
  juegos: number
  goles: number
  tiros: number
  pct_tiro: number | null
  asistencias: number
  goles_igualdad: number
  goles_superioridad: number
  goles_contraataque: number
  goles_penal: number
  expulsiones_provocadas: number
  penales_provocados: number
  robos: number
  bloqueos: number
  expulsiones_cometidas: number
  penales_cometidos: number
  perdidas: number
  sprints_ganados: number
  sprints_disputados: number
  atajadas: number
  goles_recibidos: number
  pct_atajadas: number | null
  tarjetas: number
}

export interface PlayerGameStats {
  game_id: string
  team_id: string
  player_id: string
  cap_number: number
  goles: number
  tiros: number
  asistencias: number
  robos: number
  bloqueos: number
  perdidas: number
  expulsiones_cometidas: number
  expulsiones_provocadas: number
  atajadas: number
}

// Estadísticas de equipo por juego (vista team_game_stats)
export interface TeamGameStats {
  game_id: string
  season_id: string
  status: Game['status']
  team_id: string
  rival_id: string
  goles: number
  goles_recibidos: number
  tiros: number
  goles_superioridad: number
  superioridades: number
  goles_recibidos_inferioridad: number
  inferioridades: number
  robos: number
  bloqueos: number
  atajadas: number
  perdidas: number
  sprints_ganados: number
  sprints: number
}

export const played = (g: Pick<Game, 'status'>) => g.status === 'final' || g.status === 'validado'

// Ganador del juego (con la ronda de penales si hubo empate)
export function winner(g: Game, s: Score | undefined): string | null {
  if (!s || !played(g)) return null
  if (s.home_score !== s.away_score) return s.home_score > s.away_score ? g.home_team_id : g.away_team_id
  const h = s.home_shootout ?? 0
  const a = s.away_shootout ?? 0
  return h === a ? null : h > a ? g.home_team_id : g.away_team_id
}

export interface Standing {
  team: Team
  jj: number
  g: number
  p: number
  gf: number
  gc: number
}

export function standings(teams: Team[], games: Game[], scores: Score[]): Standing[] {
  const table = new Map(teams.map((t) => [t.id, { team: t, jj: 0, g: 0, p: 0, gf: 0, gc: 0 }]))
  for (const g of games.filter(played)) {
    const s = scores.find((x) => x.game_id === g.id)
    if (!s) continue
    const w = winner(g, s)
    for (const [id, gf, gc] of [
      [g.home_team_id, s.home_score, s.away_score],
      [g.away_team_id, s.away_score, s.home_score],
    ] as const) {
      const r = table.get(id)
      if (!r) continue
      r.jj++
      r.gf += gf
      r.gc += gc
      if (w === id) r.g++
      else if (w) r.p++
    }
  }
  return [...table.values()]
    .filter((r) => r.jj > 0 || games.some((g) => g.home_team_id === r.team.id || g.away_team_id === r.team.id))
    .sort((a, b) => b.g - a.g || b.gf - b.gc - (a.gf - a.gc) || a.team.name.localeCompare(b.team.name))
}

export const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '—')
export const perGame = (n: number, games: number) => (games ? (n / games).toFixed(1) : '—')

export const dateLabel = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-PR', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : 'Fecha por confirmar'
