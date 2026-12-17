import { Link } from 'react-router'
import { supabase } from '../../lib/supabase'
import { playerName, type Game, type Team } from '../../lib/types'
import type { LocalEvent, GamePlayer } from '../../mesa/db'
import { describe, periodName, SHOOTOUT } from '../../mesa/actions'
import {
  activeSeason, dateLabel, played, rows, standings, useLoad, winner,
  type PlayerSeasonStats, type Score, type TeamGameStats,
} from '../../public/data'
import { PageBanner, TeamLogo } from '../../public/Layout'
import { LEAGUE, PHOTOS } from '../../public/brand'
import { playersWithTeams } from './shared'

export default function PublicHome() {
  const data = useLoad(async () => {
    const season = await activeSeason()
    const sid = season?.id ?? ''
    const [games, scores, stats, pw] = await Promise.all([
      rows<Game>(supabase.from('games').select('*').eq('season_id', sid).order('scheduled_at')),
      rows<Score>(supabase.from('game_scores').select('*')),
      rows<PlayerSeasonStats>(supabase.from('player_season_stats').select('*').eq('season_id', sid)),
      playersWithTeams(season?.id),
    ])
    // Juego en vivo: última jugada y 6 vs 5
    const live = games.find((g) => g.status === 'en_vivo') ?? null
    let liveInfo: { events: LocalEvent[]; roster: GamePlayer[]; teamStats: TeamGameStats[] } | null = null
    if (live) {
      const [events, roster, teamStats] = await Promise.all([
        rows<LocalEvent>(supabase.from('events').select('*').eq('game_id', live.id).is('deleted_at', null).order('recorded_at')),
        rows<GamePlayer>(supabase.from('game_players').select('team_id, player_id, cap_number, is_starter, player:players(*)').eq('game_id', live.id)),
        rows<TeamGameStats>(supabase.from('team_game_stats').select('*').eq('game_id', live.id)),
      ])
      liveInfo = { events, roster, teamStats }
    }
    return { season, games, scores, stats, live, liveInfo, ...pw }
  }, [])

  if (!data) return <p>Cargando…</p>
  const { season, games, scores, stats, live, liveInfo, teams, players, teamOf } = data
  const team = (id: string) => teams.find((t) => t.id === id)
  const score = (id: string) => scores.find((s) => s.game_id === id)
  const table = standings(teams, games, scores)

  // Resultados recientes primero, luego los próximos
  const done = games.filter(played).reverse()
  const next = games.filter((g) => g.status === 'programado')
  const list = [...done.slice(0, 6), ...next.slice(0, 6)]

  const leader = (key: keyof PlayerSeasonStats, label: string, fmt = (n: number) => String(n), min = 0) => {
    const best = stats
      .filter((s) => (s[key] as number | null) != null && (key !== 'pct_atajadas' || s.atajadas + s.goles_recibidos >= min))
      .sort((a, b) => (b[key] as number) - (a[key] as number))[0]
    if (!best || !(best[key] as number)) return null
    const p = players.find((x) => x.id === best.player_id)
    const t = teamOf(best.player_id)
    return (
      <Link key={key} to={`/jugador/${best.player_id}`} className="pub-card pub-stat">
        <span className="k">{label}</span>
        <span className="v">{fmt(best[key] as number)}</span>
        <span className="who">{p ? playerName(p) : '?'}</span>
        <span className="pub-muted">{t.cap ? `#${t.cap} · ` : ''}{t.team?.name ?? ''}</span>
      </Link>
    )
  }
  const leaders = [
    leader('goles', 'Goles'),
    leader('asistencias', 'Asistencias'),
    leader('pct_atajadas', '% de atajadas', (n) => `${Math.round(n)}%`, 10),
    leader('expulsiones_provocadas', 'Expulsiones provocadas'),
  ].filter(Boolean)

  return (
    <>
      <PageBanner photo={PHOTOS.inicio} size="home">
        <img className="logo" src={LEAGUE.logoBlanco} alt={LEAGUE.fullName} />
        <div>
          <span className="tag">{season?.name ?? LEAGUE.fullName}</span>
          <h1>{LEAGUE.tagline}</h1>
          <p>Resultados, estadísticas y jugada por jugada en vivo.</p>
        </div>
      </PageBanner>

      {live && liveInfo && <LiveGame game={live} home={team(live.home_team_id)} away={team(live.away_team_id)} score={score(live.id)} {...liveInfo} />}

      <div className="pub-row">
        <section className="pub-sec wide" aria-labelledby="res">
          <div className="pub-sec-head">
            <h2 id="res">Resultados y calendario</h2>
            <span className="pub-muted">{season?.name}</span>
          </div>
          {list.length === 0 ? (
            <p className="pub-muted">Todavía no hay juegos.</p>
          ) : (
            <div className="pub-card pub-games">
              {list.map((g) => <GameRow key={g.id} game={g} home={team(g.home_team_id)} away={team(g.away_team_id)} score={score(g.id)} />)}
            </div>
          )}
        </section>

        <aside className="pub-sec side" aria-labelledby="pos">
          <h2 id="pos">Posiciones</h2>
          <div className="pub-wrap">
            <table className="pub-table">
              <thead><tr><th className="l">Equipo</th><th>JJ</th><th>G</th><th>P</th><th>DG</th></tr></thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.team.id}>
                    <th className="l"><Link to={`/equipo/${r.team.id}`}>{r.team.name}</Link></th>
                    <td>{r.jj}</td><td className="b">{r.g}</td><td>{r.p}</td>
                    <td>{r.gf - r.gc > 0 ? '+' : ''}{r.gf - r.gc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </aside>
      </div>

      {leaders.length > 0 && (
        <section className="pub-sec" aria-labelledby="lid">
          <div className="pub-sec-head"><h2 id="lid">Líderes de la temporada</h2><Link to="/lideres">Ver todos</Link></div>
          <div className="pub-stat-grid">{leaders}</div>
        </section>
      )}
    </>
  )
}

function LiveGame({ game, home, away, score, events, roster, teamStats }: {
  game: Game; home?: Team; away?: Team; score?: Score
  events: LocalEvent[]; roster: GamePlayer[]; teamStats: TeamGameStats[]
}) {
  const period = Math.max(0, ...events.filter((e) => e.type === 'inicio_cuarto').map((e) => e.period))
  const last = [...events].reverse().find((e) => !['cambio', 'inicio_cuarto', 'fin_cuarto'].includes(e.type))
  const short = (id: string | null) => (id === home?.id ? home?.short_name : id === away?.id ? away?.short_name : '') ?? ''
  const sup = (t?: Team) => {
    const s = teamStats.find((x) => x.team_id === t?.id)
    return s ? `${t?.short_name} ${s.goles_superioridad}/${s.superioridades}` : ''
  }
  return (
    <section className="pub-hero" aria-label="Juego en vivo">
      <div className="meta">
        <span className="live">● EN VIVO{period ? ` · ${period >= SHOOTOUT ? 'Ronda de penales' : periodName(period)}` : ''}</span>
        <span>{[game.round && `Jornada ${game.round}`, game.pool, game.game_number && `Juego #${game.game_number}`].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="pub-score">
        <Link to={`/equipo/${home?.id}`} className="pub-team-badge"><TeamLogo team={home} />{home?.name}</Link>
        <div className="nums">{score?.home_score ?? 0} <span>–</span> {score?.away_score ?? 0}</div>
        <Link to={`/equipo/${away?.id}`} className="pub-team-badge"><TeamLogo team={away} />{away?.name}</Link>
      </div>
      <div className="extra">
        {last && <span>Última jugada: <b>{describe(last, roster, short)}</b></span>}
        <span>6 vs 5: {sup(home)} · {sup(away)}</span>
      </div>
      <Link to={`/juego/${game.id}`} className="pub-btn">Ver jugada por jugada y box score</Link>
    </section>
  )
}

export function GameRow({ game: g, home, away, score: s }: { game: Game; home?: Team; away?: Team; score?: Score }) {
  const w = winner(g, s)
  const name = (t?: Team) => (w && w === t?.id ? <b>{t?.name}</b> : t?.name)
  const pens = s && (s.home_shootout || s.away_shootout) ? ` (penales ${s.home_shootout ?? 0}–${s.away_shootout ?? 0})` : ''
  return (
    <div className="pub-game">
      <span className="when">{dateLabel(g.scheduled_at)}</span>
      {g.status === 'programado' ? (
        <span className="match">{home?.name} vs {away?.name}</span>
      ) : (
        <span className="match">
          {name(home)} {s?.home_score ?? 0} – {s?.away_score ?? 0} {name(away)}
          {pens && <span className="pub-muted">{pens}</span>}
        </span>
      )}
      {g.status === 'programado' ? (
        <span className="pub-muted">Programado</span>
      ) : (
        <Link to={`/juego/${g.id}`}>{g.status === 'en_vivo' ? <span className="live">● EN VIVO</span> : 'Box score'}</Link>
      )}
    </div>
  )
}
