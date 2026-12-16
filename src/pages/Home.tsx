import { Link } from 'react-router'
import { useTable } from '../lib/useTable'
import { useRealtime } from '../lib/useRealtime'
import type { Game, Team } from '../lib/types'
import { STATUS_LABELS } from '../lib/types'

interface Score {
  game_id: string
  home_score: number
  away_score: number
  // Ronda de penales (null si la base de datos aún no tiene la migración)
  home_shootout?: number | null
  away_shootout?: number | null
}

// Página pública provisional: lista de juegos con marcador.
// En la fase 3 se convierte en el marcador en vivo y el box score.
export default function Home() {
  const games = useTable<Game>('games', 'scheduled_at', false)
  const teams = useTable<Team>('teams', 'name')
  const scores = useTable<Score>('game_scores', 'game_id')

  // Cuando la mesa cambia un juego o registra una jugada, recargamos.
  useRealtime(['games', 'events'], () => {
    void games.reload()
    void scores.reload()
  })

  const team = (id: string) => teams.rows.find((t) => t.id === id)
  const score = (id: string) => scores.rows.find((s) => s.game_id === id)

  return (
    <main className="container">
      <header className="row between">
        <h1>Liga WPS · Resultados</h1>
        <Link to="/admin">Administración</Link>
      </header>
      {games.rows.length === 0 && <p className="muted">Todavía no hay juegos.</p>}
      <ul className="games">
        {games.rows.map((g) => {
          const s = score(g.id)
          return (
            <li key={g.id}>
              <Link to={`/juego/${g.id}`} className="game-link">
              <span className="muted">
                {g.game_number ? `Juego #${g.game_number}` : 'Juego'} ·{' '}
                {g.status === 'en_vivo' ? <span className="live">● EN VIVO</span> : STATUS_LABELS[g.status]}
              </span>
              <span className="matchup">
                {team(g.home_team_id)?.name} <b>{s?.home_score ?? 0}</b> – <b>{s?.away_score ?? 0}</b>{' '}
                {team(g.away_team_id)?.name}
              </span>
              {(s?.home_shootout || s?.away_shootout) ? (
                <span className="muted">Penales {s.home_shootout ?? 0}–{s.away_shootout ?? 0}</span>
              ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </main>
  )
}
