import { useState } from 'react'
import type { GamePlayer, LocalEvent } from '../../mesa/db'
import type { Team } from '../../lib/types'
import { isShootout } from '../../mesa/actions'

// Caja de estadísticas en vivo para que la mesa compare con la planilla oficial.
export default function StatsBox({ events: allEvents, players, home, away }: {
  events: LocalEvent[] // solo jugadas vigentes (sin borradas)
  players: GamePlayer[]
  home: Team
  away: Team
}) {
  const [tab, setTab] = useState<'jugadores' | 'equipos'>('jugadores')

  // La ronda de penales no suma a las estadísticas del juego
  const events = allEvents.filter((e) => !isShootout(e))
  const tanda = allEvents.filter(isShootout)
  const count = (fn: (e: LocalEvent) => boolean) => events.filter(fn).length
  const byPlayer = (id: string) => ({
    // Faltas personales: expulsiones + penales (3 = fuera del juego)
    faltas: count((e) => (e.type === 'expulsion' || e.type === 'penal') && e.player_id === id),
    goles: count((e) => e.type === 'gol' && e.player_id === id),
    asist: count((e) => e.type === 'gol' && e.details.assist_player_id === id),
    // Bloqueos de jugador + tiros atajados por el portero
    bloq: count((e) => e.type === 'tiro_fallado' && e.other_player_id === id && (e.details.result === 'bloqueado' || e.details.result === 'atajado')),
    robos: count((e) => e.type === 'robo' && e.player_id === id),
    perd: count((e) => (e.type === 'perdida' && e.player_id === id) || (e.type === 'robo' && e.other_player_id === id)),
  })
  const byTeam = (t: Team) => {
    const mine = (e: LocalEvent) => e.team_id === t.id
    const rival = (e: LocalEvent) => e.team_id !== null && e.team_id !== t.id
    return [
      ['Goles', count((e) => e.type === 'gol' && mine(e))],
      ['Tiros', count((e) => (e.type === 'gol' || e.type === 'tiro_fallado') && mine(e))],
      ['Expulsiones', count((e) => e.type === 'expulsion' && mine(e))],
      ['Penales cometidos', count((e) => e.type === 'penal' && mine(e))],
      // Superioridades (6 vs 5): goles en superioridad / expulsiones que provocó el equipo
      ['6 vs 5 (goles/superioridades)', `${count((e) => e.type === 'gol' && mine(e) && e.details.situation === 'superioridad')}/${count((e) => e.type === 'expulsion' && rival(e))}`],
      ['Robos', count((e) => e.type === 'robo' && mine(e))],
      // Tiros del rival que este equipo bloqueó o atajó
      ['Bloqueos', count((e) => e.type === 'tiro_fallado' && rival(e) && e.details.result === 'bloqueado')],
      ['Atajadas', count((e) => e.type === 'tiro_fallado' && rival(e) && e.details.result === 'atajado')],
      ['Pérdidas', count((e) => (e.type === 'perdida' && mine(e)) || (e.type === 'robo' && rival(e)))],
      ['Sprints ganados', count((e) => e.type === 'sprint' && mine(e))],
      ['Tiempos pedidos', count((e) => e.type === 'tiempo_muerto' && mine(e))],
      ...(tanda.length
        ? [['Ronda de penales (goles/tiros)', `${tanda.filter((e) => e.type === 'gol' && mine(e)).length}/${tanda.filter((e) => (e.type === 'gol' || e.type === 'tiro_fallado') && mine(e)).length}`]]
        : []),
    ] as [string, number | string][]
  }

  const fouls = (n: number) => (
    <span className="fouls" title={`${n} faltas personales`}>
      {[0, 1, 2].map((i) => <i key={i} className={i < n ? 'on' : ''} />)}
    </span>
  )

  const playerTable = (t: Team) => (
    <div>
      <h4>{t.name}</h4>
      <table className="stats">
        <thead>
          <tr><th>#</th><th>Jugador</th><th title="Faltas personales (expulsiones y penales)">Faltas</th><th>G</th><th>Asist</th><th title="Bloqueos y atajadas">Bloq</th><th>Robos</th><th>Pérd</th></tr>
        </thead>
        <tbody>
          {players.filter((p) => p.team_id === t.id).map((p) => {
            const s = byPlayer(p.player_id)
            return (
              <tr key={p.player_id} className={s.faltas >= 3 ? 'out' : ''}>
                <td>{p.cap_number}</td>
                <td>{p.player.last_name}{s.faltas >= 3 && <small> · fuera</small>}</td>
                <td>{fouls(s.faltas)}</td>
                <td>{s.goles}</td><td>{s.asist}</td><td>{s.bloq}</td><td>{s.robos}</td><td>{s.perd}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  const h = byTeam(home)
  const a = byTeam(away)

  return (
    <section className="statsbox">
      <div className="tabs">
        <button className={tab === 'jugadores' ? 'on' : ''} onClick={() => setTab('jugadores')}>Por jugador</button>
        <button className={tab === 'equipos' ? 'on' : ''} onClick={() => setTab('equipos')}>Por equipo</button>
      </div>
      <div className="statsbox-scroll">
        {tab === 'jugadores' ? (
          <div className="two-teams">{playerTable(home)}{playerTable(away)}</div>
        ) : (
          <table className="stats">
            <thead><tr><th></th><th>{home.short_name}</th><th>{away.short_name}</th></tr></thead>
            <tbody>
              {h.map(([label, v], i) => (
                <tr key={label}><td>{label}</td><td>{v}</td><td>{a[i][1]}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
