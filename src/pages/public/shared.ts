import { supabase } from '../../lib/supabase'
import type { Player, Roster, Team } from '../../lib/types'
import { rows } from '../../public/data'

// Jugadores con su equipo actual en la temporada (último roster activo)
export async function playersWithTeams(seasonId: string | undefined) {
  const [players, teams, rosters] = await Promise.all([
    rows<Player>(supabase.from('players').select('*').order('last_name')),
    rows<Team>(supabase.from('teams').select('*').order('name')),
    seasonId ? rows<Roster>(supabase.from('rosters').select('*').eq('season_id', seasonId)) : Promise.resolve([] as Roster[]),
  ])
  const current = (playerId: string) => {
    const mine = rosters.filter((r) => r.player_id === playerId)
    return mine.find((r) => !r.left_on) ?? mine.sort((a, b) => b.joined_on.localeCompare(a.joined_on))[0]
  }
  const teamOf = (playerId: string) => {
    const r = current(playerId)
    return r ? { team: teams.find((t) => t.id === r.team_id), cap: r.cap_number } : { team: undefined, cap: null }
  }
  return { players, teams, rosters, teamOf }
}
