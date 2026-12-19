import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { supabase } from '../../lib/supabase'
import { useTable } from '../../lib/useTable'
import { STATUS_LABELS, type Game, type GameStatus, type Season, type Team } from '../../lib/types'

export default function Games() {
  const games = useTable<Game>('games', 'scheduled_at', false)
  const teams = useTable<Team>('teams', 'name')
  const seasons = useTable<Season>('seasons', 'name', false)

  const [seasonId, setSeasonId] = useState('')
  const [home, setHome] = useState('')
  const [away, setAway] = useState('')
  const [number, setNumber] = useState('')
  const [round, setRound] = useState('')
  const [when, setWhen] = useState('')
  const [pool, setPool] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!seasonId && seasons.rows.length) {
      setSeasonId((seasons.rows.find((s) => s.is_active) ?? seasons.rows[0]).id)
    }
  }, [seasons.rows, seasonId])

  const teamName = (id: string) => teams.rows.find((t) => t.id === id)?.name ?? '…'

  async function create(e: FormEvent) {
    e.preventDefault()
    if (home === away) return setMessage('Escoge dos equipos distintos')
    // Al insertar, la base de datos precarga los rosters de ambos equipos
    // (trigger preload_game_players).
    const { error } = await supabase.from('games').insert({
      season_id: seasonId,
      home_team_id: home,
      away_team_id: away,
      game_number: number ? Number(number) : null,
      round: round ? Number(round) : null,
      scheduled_at: when ? new Date(when).toISOString() : null,
      pool: pool || null,
    })
    if (error) return setMessage(`Error: ${error.message}`)
    setMessage('Juego creado ✔ (rosters precargados)')
    setNumber('')
    games.reload()
  }

  async function setStatus(id: string, status: GameStatus) {
    await supabase.from('games').update({ status }).eq('id', id)
    games.reload()
  }

  return (
    <>
      <h1>Juegos</h1>
      <form onSubmit={create} className="grid card">
        <label>
          Temporada
          <select value={seasonId} onChange={(e) => setSeasonId(e.target.value)} required>
            {seasons.rows.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Juego #<input type="number" value={number} onChange={(e) => setNumber(e.target.value)} /></label>
        <label>
          Local (gorro blanco)
          <select value={home} onChange={(e) => setHome(e.target.value)} required>
            <option value="">—</option>
            {teams.rows.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>
          Visitante (gorro oscuro)
          <select value={away} onChange={(e) => setAway(e.target.value)} required>
            <option value="">—</option>
            {teams.rows.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>Jornada<input type="number" value={round} onChange={(e) => setRound(e.target.value)} /></label>
        <label>Fecha y hora<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <label className="full">Piscina<input value={pool} onChange={(e) => setPool(e.target.value)} /></label>
        <div className="full row">
          <button type="submit">Crear juego</button>
          {message && <span>{message}</span>}
        </div>
      </form>

      <table>
        <thead><tr><th>#</th><th>Jornada</th><th>Fecha</th><th>Juego</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {games.rows.map((g) => (
            <tr key={g.id}>
              <td>{g.game_number ?? '—'}</td>
              <td>{g.round ?? '—'}</td>
              <td>{g.scheduled_at ? new Date(g.scheduled_at).toLocaleString('es-PR') : '—'}</td>
              <td>{teamName(g.home_team_id)} vs {teamName(g.away_team_id)}</td>
              <td>
                <select value={g.status} onChange={(e) => setStatus(g.id, e.target.value as GameStatus)}>
                  {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </td>
              <td>
                {g.status !== 'programado' && (
                  <span className="row">
                    <Link to={`/admin/juegos/${g.id}`}>{g.status === 'validado' ? 'Ver revisión' : 'Revisar y validar'}</Link>
                    <Link to={`/admin/juegos/${g.id}/instagram`}>Instagram</Link>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
