import { Link, useParams } from 'react-router'
import { supabase } from '../../lib/supabase'
import { POSITIONS, type Game, type Player, type Roster, type Team } from '../../lib/types'
import {
  activeSeason, pct, perGame, played, rows, standings, useLoad,
  type PlayerGameStats, type Score, type TeamGameStats,
} from '../../public/data'
import { TeamLogo } from '../../public/Layout'
import { GameRow } from './PublicHome'

export default function TeamPage() {
  const { id } = useParams()
  const data = useLoad(async () => {
    const season = await activeSeason()
    const sid = season?.id ?? ''
    const [teams, games, scores, tstats, rosters, pstats] = await Promise.all([
      rows<Team>(supabase.from('teams').select('*')),
      rows<Game>(supabase.from('games').select('*').eq('season_id', sid).order('scheduled_at')),
      rows<Score>(supabase.from('game_scores').select('*')),
      rows<TeamGameStats>(supabase.from('team_game_stats').select('*').eq('season_id', sid).eq('team_id', id!)),
      rows<Roster & { players: Player }>(supabase.from('rosters').select('*, players(*)').eq('season_id', sid).eq('team_id', id!).is('left_on', null)),
      rows<PlayerGameStats & { season_id: string }>(supabase.from('player_game_stats').select('*').eq('season_id', sid).eq('team_id', id!)),
    ])
    return { season, teams, games, scores, tstats, rosters, pstats }
  }, [id])

  if (!data) return <p>Cargando…</p>
  const { season, teams, games, scores, tstats, rosters, pstats } = data
  const team = teams.find((t) => t.id === id)
  if (!team) return <p>No encontramos este equipo. <Link to="/equipos">Ver equipos</Link></p>

  const table = standings(teams, games, scores)
  const pos = table.findIndex((r) => r.team.id === id)
  const me = table[pos]
  const done = tstats.filter(played)
  const sum = (k: keyof TeamGameStats) => done.reduce((a, s) => a + (s[k] as number), 0)
  const n = done.length
  const myGames = games.filter((g) => g.home_team_id === id || g.away_team_id === id)

  // Totales del roster en la temporada, desde las estadísticas por juego
  const byPlayer = (pid: string) => {
    const mine = pstats.filter((s) => s.player_id === pid)
    const t = (k: keyof PlayerGameStats) => mine.reduce((a, s) => a + (s[k] as number), 0)
    return { jj: mine.length, g: t('goles'), a: t('asistencias'), r: t('robos'), b: t('bloqueos'), at: t('atajadas'), p: t('perdidas'), e: t('expulsiones_cometidas') }
  }
  const roster = [...rosters].sort((a, b) => (a.cap_number ?? 99) - (b.cap_number ?? 99))

  return (
    <>
      <section className="pub-hero pub-team-hero" style={{ background: team.primary_color ?? undefined }}>
        <TeamLogo team={team} size="lg" />
        <div className="name">
          <h1>{team.name}</h1>
          <span style={{ color: '#d5e1ec' }}>{[team.town, team.home_pool, season?.name].filter(Boolean).join(' · ')}</span>
        </div>
        {me && (
          <div className="rec">
            <div><b>{me.g}–{me.p}</b><span>Récord</span></div>
            <div><b>{pos + 1}.º</b><span>Posición</span></div>
          </div>
        )}
      </section>

      <section className="pub-sec" aria-labelledby="eqs">
        <h2 id="eqs">El equipo en números</h2>
        {n === 0 ? (
          <p className="pub-muted">Los números aparecen cuando termine su primer juego.</p>
        ) : (
          <div className="pub-stat-grid">
            <div className="pub-card pub-stat featured"><span className="k">6 vs 5</span><span className="v">{sum('goles_superioridad')}/{sum('superioridades')}</span><span className="pub-muted">{pct(sum('goles_superioridad'), sum('superioridades'))} de superioridades convertidas</span></div>
            <div className="pub-card pub-stat"><span className="k">Goles por juego</span><span className="v">{perGame(sum('goles'), n)}</span><span className="pub-muted">Recibe {perGame(sum('goles_recibidos'), n)}</span></div>
            <div className="pub-card pub-stat"><span className="k">Defensa en 5 vs 6</span><span className="v">{sum('inferioridades') - sum('goles_recibidos_inferioridad')}/{sum('inferioridades')}</span><span className="pub-muted">Inferioridades sin recibir gol</span></div>
            <div className="pub-card pub-stat"><span className="k">Sprints ganados</span><span className="v">{sum('sprints_ganados')}/{sum('sprints')}</span><span className="pub-muted">{pct(sum('sprints_ganados'), sum('sprints'))}</span></div>
          </div>
        )}
      </section>

      <section className="pub-sec" aria-labelledby="ros">
        <h2 id="ros">Roster y estadísticas</h2>
        <div className="pub-wrap">
          <table className="pub-table">
            <thead><tr><th>#</th><th className="l">Jugador</th><th className="l">Posición</th><th>JJ</th><th>G</th><th>Asist</th><th>Rob</th><th>Bloq</th><th>Pérd</th><th>Exp</th></tr></thead>
            <tbody>
              {roster.map((r) => {
                const s = byPlayer(r.player_id)
                const gk = r.players.position === 'portero'
                return (
                  <tr key={r.id}>
                    <td>{r.cap_number ?? ''}</td>
                    <th className="l"><Link to={`/jugador/${r.player_id}`}>{r.players.first_name} {r.players.last_name}</Link></th>
                    <td className="l">{POSITIONS.find((p) => p.value === r.players.position)?.label ?? ''}</td>
                    <td>{s.jj}</td><td className="b">{s.g}</td><td>{s.a}</td><td>{s.r}</td>
                    <td>{gk ? `${s.at} ataj.` : s.b}</td><td>{s.p}</td><td>{s.e}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {myGames.length > 0 && (
        <section className="pub-sec" aria-labelledby="cal">
          <h2 id="cal">Juegos</h2>
          <div className="pub-card pub-games">
            {myGames.map((g) => (
              <GameRow key={g.id} game={g} home={teams.find((t) => t.id === g.home_team_id)} away={teams.find((t) => t.id === g.away_team_id)} score={scores.find((s) => s.game_id === g.id)} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}
