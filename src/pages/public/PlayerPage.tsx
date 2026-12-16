import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../../lib/supabase'
import { POSITIONS, formatHeight, playerName, type Game, type Player, type Roster, type Season, type Team } from '../../lib/types'
import { activeSeason, perGame, rows, useLoad, type PlayerGameStats, type PlayerSeasonStats, type Score } from '../../public/data'

export default function PlayerPage() {
  const { id } = useParams()
  const [copied, setCopied] = useState(false)
  const data = useLoad(async () => {
    const season = await activeSeason()
    const [player, teams, rosters, seasonStats, gameStats] = await Promise.all([
      supabase.from('players').select('*').eq('id', id!).single<Player>().then((r) => r.data),
      rows<Team>(supabase.from('teams').select('*')),
      rows<Roster>(supabase.from('rosters').select('*').eq('player_id', id!).order('joined_on', { ascending: false })),
      rows<PlayerSeasonStats>(supabase.from('player_season_stats').select('*').eq('player_id', id!)),
      rows<PlayerGameStats>(supabase.from('player_game_stats').select('*').eq('player_id', id!)),
    ])
    const gameIds = gameStats.map((g) => g.game_id)
    const [games, scores, seasons] = await Promise.all([
      gameIds.length ? rows<Game>(supabase.from('games').select('*').in('id', gameIds).order('scheduled_at')) : Promise.resolve([] as Game[]),
      gameIds.length ? rows<Score>(supabase.from('game_scores').select('*').in('game_id', gameIds)) : Promise.resolve([] as Score[]),
      rows<Season>(supabase.from('seasons').select('*')),
    ])
    return { season, player, teams, rosters, seasonStats, gameStats, games, scores, seasons }
  }, [id])

  if (!data) return <p>Cargando…</p>
  const { season, player, teams, rosters, seasonStats, gameStats, games, scores, seasons } = data
  if (!player) return <p>No encontramos este jugador. <Link to="/jugadores">Ver jugadores</Link></p>

  const team = (tid: string | undefined) => teams.find((t) => t.id === tid)
  const current = rosters.find((r) => !r.left_on && r.season_id === season?.id) ?? rosters[0]
  const myTeam = team(current?.team_id)
  const s = seasonStats.find((x) => x.season_id === season?.id)
  const isGk = player.position === 'portero'
  const pos = POSITIONS.find((p) => p.value === player.position)?.label

  const big: [string, string | number][] = isGk
    ? [['Atajadas', s?.atajadas ?? 0], ['% de atajadas', s?.pct_atajadas != null ? `${Math.round(s.pct_atajadas)}%` : '—'], ['Goles recibidos', s?.goles_recibidos ?? 0], ['Juegos', s?.juegos ?? 0]]
    : [['Goles', s?.goles ?? 0], ['Asistencias', s?.asistencias ?? 0], ['% de tiro', s?.pct_tiro != null ? `${Math.round(s.pct_tiro)}%` : '—'], ['Expulsiones provocadas', s?.expulsiones_provocadas ?? 0]]

  const n = s?.juegos ?? 0
  const lines: [string, string | number, string][] = s
    ? [
        ['Goles (tiros)', `${s.goles} (${s.tiros})`, perGame(s.goles, n)],
        ['Goles en 6 vs 5', s.goles_superioridad, perGame(s.goles_superioridad, n)],
        ['Goles de contraataque', s.goles_contraataque, perGame(s.goles_contraataque, n)],
        ['Goles de penal', s.goles_penal, perGame(s.goles_penal, n)],
        ['Asistencias', s.asistencias, perGame(s.asistencias, n)],
        ['Robos', s.robos, perGame(s.robos, n)],
        ['Bloqueos', s.bloqueos, perGame(s.bloqueos, n)],
        ['Pérdidas', s.perdidas, perGame(s.perdidas, n)],
        ['Expulsiones provocadas', s.expulsiones_provocadas, perGame(s.expulsiones_provocadas, n)],
        ['Expulsiones cometidas', s.expulsiones_cometidas, perGame(s.expulsiones_cometidas, n)],
        ['Penales provocados', s.penales_provocados, perGame(s.penales_provocados, n)],
        ['Sprints ganados', `${s.sprints_ganados} de ${s.sprints_disputados}`, '—'],
        ...(isGk || s.atajadas ? [['Atajadas', s.atajadas, perGame(s.atajadas, n)] as [string, number, string]] : []),
      ]
    : []

  const share = async () => {
    await navigator.clipboard?.writeText(window.location.href)
    setCopied(true)
  }

  return (
    <>
      <section className="pub-hero pub-player">
        {player.photo_url ? (
          <img className="pub-photo" src={player.photo_url} alt={playerName(player)} />
        ) : (
          <div className="pub-photo" aria-hidden="true">{player.first_name[0]}{player.last_name[0]}</div>
        )}
        <div className="info">
          {myTeam && <Link to={`/equipo/${myTeam.id}`} className="team">{current?.cap_number ? `#${current.cap_number} · ` : ''}{myTeam.name}</Link>}
          <h1>{player.first_name} {player.last_name}</h1>
          <div className="facts">
            {pos && <span>Posición: <b>{pos}</b></span>}
            {player.height_in && <span>Estatura: <b>{formatHeight(player.height_in)}</b></span>}
            {player.country && <span>País: <b>{player.country}</b></span>}
            {player.is_import && <span>Refuerzo</span>}
            {player.instagram && <a href={`https://instagram.com/${player.instagram.replace('@', '')}`} style={{ color: '#8fd3f2' }}>@{player.instagram.replace('@', '')}</a>}
          </div>
          <div className="pub-big">{big.map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>
        </div>
      </section>

      {player.bio && <p className="pub-card" style={{ margin: 0 }}>{player.bio}</p>}

      <div className="pub-row">
        <section className="pub-sec side" aria-labelledby="temp">
          <h2 id="temp">{season?.name ?? 'Temporada'}</h2>
          {s ? (
            <div className="pub-wrap">
              <table className="pub-table">
                <thead><tr><th className="l">Estadística</th><th>Total</th><th>Por juego</th></tr></thead>
                <tbody>{lines.map(([k, v, pg]) => <tr key={k}><th className="l">{k}</th><td>{v}</td><td>{pg}</td></tr>)}</tbody>
              </table>
            </div>
          ) : (
            <p className="pub-muted">Todavía no tiene juegos esta temporada.</p>
          )}
        </section>

        <section className="pub-sec wide" aria-labelledby="jxj">
          <h2 id="jxj">Juego por juego</h2>
          {games.length === 0 ? (
            <p className="pub-muted">Todavía no hay juegos.</p>
          ) : (
            <div className="pub-wrap">
              <table className="pub-table">
                <thead><tr><th className="l">Juego</th><th className="l">Equipo</th><th>G</th><th>T</th><th>Asist</th><th>Rob</th><th>Bloq</th><th>Pérd</th><th>Exp</th>{isGk && <th>Ataj</th>}</tr></thead>
                <tbody>
                  {[...games].reverse().map((g) => {
                    const st = gameStats.find((x) => x.game_id === g.id)!
                    const mine = st.team_id
                    const rival = team(mine === g.home_team_id ? g.away_team_id : g.home_team_id)
                    const sc = scores.find((x) => x.game_id === g.id)
                    const [f, c] = mine === g.home_team_id ? [sc?.home_score, sc?.away_score] : [sc?.away_score, sc?.home_score]
                    return (
                      <tr key={g.id}>
                        <th className="l"><Link to={`/juego/${g.id}`}>vs {rival?.short_name} · {f ?? 0}–{c ?? 0}</Link></th>
                        <td className="l">{team(mine)?.short_name}</td>
                        <td className="b">{st.goles}</td><td>{st.tiros}</td><td>{st.asistencias}</td><td>{st.robos}</td>
                        <td>{st.bloqueos}</td><td>{st.perdidas}</td><td>{st.expulsiones_cometidas}</td>{isGk && <td>{st.atajadas}</td>}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {seasons.length > 1 && seasonStats.length > 1 && (
            <p className="pub-muted">Temporadas anteriores: {seasonStats.filter((x) => x.season_id !== season?.id).map((x) => `${seasons.find((y) => y.id === x.season_id)?.name}: ${x.goles} goles en ${x.juegos} juegos`).join(' · ')}</p>
          )}
          <div className="pub-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 20px' }}>
            <span style={{ flex: '1 1 240px' }}><b>Compartir perfil</b><br /><span className="pub-muted">Enlace propio para redes sociales y prensa.</span></span>
            <button className="pub-btn" style={{ border: 0, cursor: 'pointer', font: 'inherit', fontWeight: 600 }} onClick={share}>{copied ? 'Enlace copiado ✓' : 'Copiar enlace'}</button>
          </div>
        </section>
      </div>
    </>
  )
}
