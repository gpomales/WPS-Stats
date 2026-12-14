import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../../lib/supabase'
import { useTable } from '../../lib/useTable'
import TeamInfoForm from './TeamInfoForm'
import { playerName, type Player, type Roster, type Season, type Team } from '../../lib/types'

export default function TeamDetail() {
  const { id } = useParams()
  const teams = useTable<Team>('teams', 'name')
  const seasons = useTable<Season>('seasons', 'name', false)
  const players = useTable<Player>('players', 'last_name')
  const [seasonId, setSeasonId] = useState<string>('')
  const [rosters, setRosters] = useState<Roster[]>([]) // toda la temporada, todos los equipos
  const [playerId, setPlayerId] = useState('')
  const [cap, setCap] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  const team = teams.rows.find((t) => t.id === id)

  // Por defecto, la temporada activa
  useEffect(() => {
    if (!seasonId && seasons.rows.length) {
      setSeasonId((seasons.rows.find((s) => s.is_active) ?? seasons.rows[0]).id)
    }
  }, [seasons.rows, seasonId])

  const loadRosters = useCallback(async () => {
    if (!seasonId) return
    const { data } = await supabase.from('rosters').select('*').eq('season_id', seasonId)
    setRosters((data ?? []) as Roster[])
  }, [seasonId])

  useEffect(() => {
    void loadRosters()
  }, [loadRosters])

  const active = rosters.filter((r) => r.team_id === id && !r.left_on)
  const former = rosters.filter((r) => r.team_id === id && r.left_on)
  const player = (pid: string) => players.rows.find((p) => p.id === pid)
  const currentTeamOf = useMemo(() => {
    const map = new Map<string, string>()
    rosters.filter((r) => !r.left_on).forEach((r) => map.set(r.player_id, r.team_id))
    return map
  }, [rosters])

  async function addPlayer(e: FormEvent) {
    e.preventDefault()
    const otherTeam = currentTeamOf.get(playerId)
    const capNumber = cap ? Number(cap) : null
    // Si ya está en otro equipo esta temporada, es un CAMBIO DE EQUIPO:
    // se cierra su roster anterior y sus estadísticas lo siguen.
    const { error } = otherTeam
      ? await supabase.rpc('transfer_player', {
          p_player_id: playerId,
          p_season_id: seasonId,
          p_new_team_id: id,
          p_cap_number: capNumber,
        })
      : await supabase
          .from('rosters')
          .insert({ season_id: seasonId, team_id: id, player_id: playerId, cap_number: capNumber })
    if (error) return setMessage(`Error: ${error.message}`)
    setMessage(otherTeam ? 'Cambio de equipo registrado ✔' : 'Jugador añadido ✔')
    setPlayerId('')
    setCap('')
    loadRosters()
  }

  async function release(rosterId: string) {
    if (!confirm('¿Dar de baja a este jugador del equipo? Sus estadísticas se conservan.')) return
    await supabase.from('rosters').update({ left_on: new Date().toISOString().slice(0, 10) }).eq('id', rosterId)
    loadRosters()
  }

  async function updateCap(rosterId: string, value: string) {
    await supabase.from('rosters').update({ cap_number: value ? Number(value) : null }).eq('id', rosterId)
    loadRosters()
  }

  if (!team) return <p>Cargando…</p>

  const available = players.rows.filter((p) => currentTeamOf.get(p.id) !== id)

  return (
    <>
      <p><Link to="/admin/equipos">← Equipos</Link></p>
      <h1 style={{ borderLeft: `8px solid ${team.primary_color ?? '#999'}`, paddingLeft: 12 }}>
        {team.name} {team.town && <span className="muted">· {team.town}</span>}
      </h1>

      <details className="edit-team">
        <summary>Editar datos del equipo</summary>
        <TeamInfoForm key={team.id} team={team} onSaved={teams.reload} />
      </details>

      <label className="inline">
        Temporada{' '}
        <select value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
          {seasons.rows.map((s) => (
            <option key={s.id} value={s.id}>{s.name}{s.is_active ? ' (activa)' : ''}</option>
          ))}
        </select>
      </label>
      {seasons.rows.length === 0 && (
        <p className="error">Primero crea una temporada en <Link to="/admin/temporadas">Temporadas</Link>.</p>
      )}

      <h2>Roster ({active.length})</h2>
      <table>
        <thead><tr><th>Gorro</th><th>Jugador</th><th>Desde</th><th></th></tr></thead>
        <tbody>
          {[...active].sort((a, b) => (a.cap_number ?? 99) - (b.cap_number ?? 99)).map((r) => (
            <tr key={r.id}>
              <td>
                <input
                  className="cap"
                  type="number"
                  defaultValue={r.cap_number ?? ''}
                  onBlur={(e) => updateCap(r.id, e.target.value)}
                />
              </td>
              <td>{player(r.player_id) ? playerName(player(r.player_id)!) : '…'}</td>
              <td>{r.joined_on}</td>
              <td><button className="link" onClick={() => release(r.id)}>Dar de baja</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {seasonId && (
        <form onSubmit={addPlayer} className="row card">
          <select value={playerId} onChange={(e) => setPlayerId(e.target.value)} required>
            <option value="">Añadir jugador…</option>
            {available.map((p) => {
              const other = currentTeamOf.get(p.id)
              const otherName = teams.rows.find((t) => t.id === other)?.short_name
              return (
                <option key={p.id} value={p.id}>
                  {playerName(p)}{otherName ? ` (hoy en ${otherName}: cambio de equipo)` : ''}
                </option>
              )
            })}
          </select>
          <input className="cap" type="number" placeholder="Gorro" value={cap} onChange={(e) => setCap(e.target.value)} min={1} max={99} />
          <button type="submit">Añadir</button>
          {message && <span>{message}</span>}
        </form>
      )}

      {former.length > 0 && (
        <>
          <h2>Ex jugadores esta temporada</h2>
          <ul>
            {former.map((r) => (
              <li key={r.id}>
                {player(r.player_id) ? playerName(player(r.player_id)!) : '…'} · {r.joined_on} a {r.left_on}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
