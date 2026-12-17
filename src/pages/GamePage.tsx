import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { STATUS_LABELS, type Game, type Team } from '../lib/types'
import type { GamePlayer, LocalEvent } from '../mesa/db'
import { SHOOTOUT, applyCapChanges, describe, formatClock, goalsOf, periodName, periodShort, shootoutGoalsOf, thePeriod } from '../mesa/actions'
import StatsBox from './mesa/StatsBox'
import '../mesa/mesa.css'

// Página pública de un juego: marcador, jugada por jugada y box score,
// todo en tiempo real a medida que la mesa marca jugadas.
export default function GamePage() {
  const { id } = useParams()
  const [game, setGame] = useState<Game | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [roster, setRoster] = useState<GamePlayer[]>([])
  const [events, setEvents] = useState<LocalEvent[]>([])

  const loadEvents = useCallback(async () => {
    const { data } = await supabase
      .from('events')
      .select('*')
      .eq('game_id', id!)
      .is('deleted_at', null)
      .order('recorded_at')
    setEvents((data ?? []) as LocalEvent[])
  }, [id])

  const loadGame = useCallback(async () => {
    const { data } = await supabase.from('games').select('*').eq('id', id!).single<Game>()
    setGame(data)
  }, [id])

  useEffect(() => {
    void (async () => {
      await loadGame()
      const { data: g } = await supabase.from('games').select('home_team_id, away_team_id').eq('id', id!).single()
      if (g) {
        const { data: t } = await supabase.from('teams').select('*').in('id', [g.home_team_id, g.away_team_id])
        setTeams((t ?? []) as Team[])
      }
      const { data: gp } = await supabase
        .from('game_players')
        .select('team_id, player_id, cap_number, is_starter, player:players(*)')
        .eq('game_id', id!)
      setRoster(((gp ?? []) as unknown as GamePlayer[]).sort((a, b) => a.cap_number - b.cap_number))
      await loadEvents()
    })()

    // Tiempo real: cada jugada nueva, editada o borrada llega aquí sola
    const channel = supabase
      .channel(`juego-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `game_id=eq.${id}` }, () => void loadEvents())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `id=eq.${id}` }, () => void loadGame())
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id, loadEvents, loadGame])

  const players = applyCapChanges(roster, events)
  const home = teams.find((t) => t.id === game?.home_team_id)
  const away = teams.find((t) => t.id === game?.away_team_id)
  if (!game || !home || !away) return <p>Cargando…</p>

  const teamName = (tid: string | null) => (tid === home.id ? home.short_name : tid === away.id ? away.short_name : '')
  const score = (tid: string) => goalsOf(events, tid)
  const pen = (tid: string) => shootoutGoalsOf(events, tid)

  const starts = events.filter((e) => e.type === 'inicio_cuarto')
  const period = starts.length ? Math.max(...starts.map((e) => e.period)) : 0
  const inPlay = period > 0 && !events.some((e) => e.type === 'fin_cuarto' && e.period === period)
  const shootout = period >= SHOOTOUT
  const penWinner = shootout && pen(home.id) !== pen(away.id) ? (pen(home.id) > pen(away.id) ? home : away) : null
  const state =
    game.status === 'final' || game.status === 'validado'
      ? penWinner ? `Final · ganó ${penWinner.name} en penales` : 'Final'
      : period === 0
        ? STATUS_LABELS[game.status]
        : inPlay
          ? `En vivo · ${shootout ? 'Ronda de penales' : periodName(period)}`
          : `Terminó ${thePeriod(period)}`

  // Jugada por jugada: lo más reciente arriba, sin los cambios internos de la mesa
  const plays = events.filter((e) => e.type !== 'cambio' || typeof e.details.gorro === 'number').reverse()

  return (
    <div className="game-page">
      <p style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Link to="/">← Resultados</Link>
        <Link to={`/juego/${game.id}/planilla`}>Ver planilla oficial (PDF)</Link>
      </p>

      <section className="game-score">
        <div className="side"><span className="team home">{home.short_name}</span><small>{home.name}</small></div>
        <div className="nums"><b>{score(home.id)}</b><span>–</span><b>{score(away.id)}</b></div>
        <div className="side"><span className="team away">{away.short_name}</span><small>{away.name}</small></div>
        {shootout && <p className="game-pen">Penales {pen(home.id)} – {pen(away.id)}</p>}
        <p className={`game-state ${inPlay ? 'live' : ''}`}>{inPlay && '● '}{state}</p>
        {game.status === 'validado' && <p className="game-badge ok">✔ Stats oficiales · revisadas contra la planilla</p>}
        {game.status === 'final' && <p className="game-badge">Stats en revisión</p>}
      </section>

      <div className="game-grid">
        <section className="panel">
          <h2>Jugada por jugada</h2>
          {plays.length === 0 && <p className="muted">El juego aún no ha comenzado.</p>}
          <ul className="pbp">
            {plays.map((e) => {
              const side = e.team_id === home.id ? 'home' : e.team_id === away.id ? 'away' : 'system'
              return (
                <li key={e.id} className={`${side} ${e.type === 'gol' ? 'goal' : ''}`}>
                  <small>
                    {periodShort(e.period)}
                    {formatClock(e.clock_seconds) ? ` · ${formatClock(e.clock_seconds)}` : ''}
                  </small>
                  <span>{describe(e, players, teamName)}</span>
                </li>
              )
            })}
          </ul>
        </section>
        <StatsBox events={events} players={players} home={home} away={away} />
      </div>
    </div>
  )
}
