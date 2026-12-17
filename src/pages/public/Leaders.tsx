import { Link } from 'react-router'
import { supabase } from '../../lib/supabase'
import { playerName } from '../../lib/types'
import { activeSeason, pct, played, rows, useLoad, type PlayerSeasonStats, type TeamGameStats } from '../../public/data'
import { playersWithTeams } from './shared'
import { PageBanner } from '../../public/Layout'
import { PHOTOS } from '../../public/brand'

const TOP = 5

export default function Leaders() {
  const data = useLoad(async () => {
    const season = await activeSeason()
    const sid = season?.id ?? ''
    const [stats, tstats, pw] = await Promise.all([
      rows<PlayerSeasonStats>(supabase.from('player_season_stats').select('*').eq('season_id', sid)),
      rows<TeamGameStats>(supabase.from('team_game_stats').select('*').eq('season_id', sid)),
      playersWithTeams(season?.id),
    ])
    return { season, stats, tstats, ...pw }
  }, [])
  if (!data) return <p>Cargando…</p>
  const { season, stats, tstats, players, teams, teamOf } = data

  const board = (title: string, col: string, value: (s: PlayerSeasonStats) => number | null, fmt = (n: number) => String(n), filter = (_s: PlayerSeasonStats) => true) => {
    const top = stats
      .filter((s) => filter(s) && (value(s) ?? 0) > 0)
      .sort((a, b) => (value(b) ?? 0) - (value(a) ?? 0))
      .slice(0, TOP)
    return (
      <section key={title} className="pub-sec">
        <h2>{title}</h2>
        {top.length === 0 ? <p className="pub-muted">Sin datos todavía.</p> : (
          <div className="pub-wrap">
            <table className="pub-table">
              <thead><tr><th>#</th><th className="l">Jugador</th><th>{col}</th></tr></thead>
              <tbody>
                {top.map((s, i) => {
                  const p = players.find((x) => x.id === s.player_id)
                  return (
                    <tr key={s.player_id}>
                      <td>{i + 1}</td>
                      <th className="l"><Link to={`/jugador/${s.player_id}`}>{p ? playerName(p) : '?'}</Link> <span className="pub-muted">{teamOf(s.player_id).team?.short_name}</span></th>
                      <td className="b">{fmt(value(s) ?? 0)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    )
  }

  // 6 vs 5 por equipo (juegos terminados)
  const sup = teams
    .map((t) => {
      const mine = tstats.filter((s) => s.team_id === t.id && played(s))
      return { t, g: mine.reduce((a, s) => a + s.goles_superioridad, 0), n: mine.reduce((a, s) => a + s.superioridades, 0) }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.g / b.n - a.g / a.n)

  return (
    <>
      <PageBanner photo={PHOTOS.lideres} title="Líderes de la liga" sub={season?.name} />
      <div className="pub-leaders">
        {board('Goles', 'Goles', (s) => s.goles)}
        {board('Asistencias', 'Asist', (s) => s.asistencias)}
        {board('Porteros · % de atajadas', '%', (s) => s.pct_atajadas, (n) => `${Math.round(n)}%`, (s) => s.atajadas + s.goles_recibidos >= 10)}
        {board('Robos', 'Robos', (s) => s.robos)}
        {board('Expulsiones provocadas', 'Prov.', (s) => s.expulsiones_provocadas)}
        {board('Bloqueos', 'Bloq', (s) => s.bloqueos)}
        <section className="pub-sec">
          <h2>Equipos · 6 vs 5</h2>
          {sup.length === 0 ? <p className="pub-muted">Sin datos todavía.</p> : (
            <div className="pub-wrap">
              <table className="pub-table">
                <thead><tr><th>#</th><th className="l">Equipo</th><th>Convertidas</th></tr></thead>
                <tbody>
                  {sup.map((x, i) => (
                    <tr key={x.t.id}><td>{i + 1}</td><th className="l"><Link to={`/equipo/${x.t.id}`}>{x.t.name}</Link></th><td className="b">{x.g}/{x.n} · {pct(x.g, x.n)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      <p className="pub-muted">El % de atajadas cuenta porteros con al menos 10 tiros recibidos.</p>
    </>
  )
}
