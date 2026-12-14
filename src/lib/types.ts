// Tipos que reflejan las tablas de supabase/migrations.

export type PlayerPosition = 'portero' | 'boya' | 'defensa_boya' | 'ala' | 'punto' | 'utilidad'
export type Hand = 'derecha' | 'izquierda'
export type GameStatus = 'programado' | 'en_vivo' | 'final' | 'validado'

export interface Season {
  id: string
  name: string
  starts_on: string | null
  ends_on: string | null
  is_active: boolean
}

export interface Team {
  id: string
  name: string
  short_name: string
  logo_url: string | null
  primary_color: string | null
  secondary_color: string | null
  home_pool: string | null
}

export interface Player {
  id: string
  first_name: string
  last_name: string
  nickname: string | null
  birth_date: string | null
  country: string | null
  position: PlayerPosition | null
  hand: Hand | null
  height_cm: number | null
  photo_url: string | null
  bio: string | null
  instagram: string | null
  is_import: boolean
}

export interface Roster {
  id: string
  season_id: string
  team_id: string
  player_id: string
  cap_number: number | null
  joined_on: string
  left_on: string | null
}

export interface Game {
  id: string
  season_id: string
  game_number: number | null
  round: number | null
  scheduled_at: string | null
  pool: string | null
  home_team_id: string
  away_team_id: string
  status: GameStatus
  notes: string | null
}

export const POSITIONS: { value: PlayerPosition; label: string }[] = [
  { value: 'portero', label: 'Portero' },
  { value: 'boya', label: 'Boya (centro)' },
  { value: 'defensa_boya', label: 'Defensa de boya' },
  { value: 'ala', label: 'Ala' },
  { value: 'punto', label: 'Punto' },
  { value: 'utilidad', label: 'Utilidad' },
]

export const STATUS_LABELS: Record<GameStatus, string> = {
  programado: 'Programado',
  en_vivo: 'En vivo',
  final: 'Final',
  validado: 'Validado',
}

export const playerName = (p: Pick<Player, 'first_name' | 'last_name'>) =>
  `${p.first_name} ${p.last_name}`
