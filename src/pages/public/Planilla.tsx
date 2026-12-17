import { Link, useParams } from 'react-router'
import { supabase } from '../../lib/supabase'
import type { Game, Team } from '../../lib/types'
import type { GamePlayer, LocalEvent } from '../../mesa/db'
import { SHOOTOUT, applyCapChanges, formatClock } from '../../mesa/actions'
import { rows, useLoad } from '../../public/data'
import { LEAGUE } from '../../public/brand'
import './planilla.css'

// Planilla oficial del juego, lista para imprimir o guardar como PDF.
// Lleva lo que lleva la planilla en papel: goles por cuarto, faltas
// personales, expulsiones, penales, tiempos pedidos y tarjetas.
const CODES: Record<string, string> = { gol: 'G', expulsion: 'E', penal: 'P', tiempo_muerto: 'TO' }
const CARD: Record<string, string> = { amarilla: 'YC', roja: 'RC', mala_conducta: 'E-MS', brutalidad: 'E-BR' }

export default function Planilla() {
  const { id } = useParams()
  const data = useLoad(async () => {
    const game = await supabase.from('games').select('*').eq('id', id!).single<Game>().then((r) => r.data)
    if (!game) return { game: null, teams: [] as Team[], roster: [] as GamePlayer[], events: [] as LocalEvent[] }
    const [teams, roster, events] = await Promise.all([
      rows<Team>(supabase.from('teams').select('*').in('id', [game.home_team_id, game.away_team_id])),
      rows<GamePlayer>(supabase.from('game_players').select('team_id, player_id, cap_number, is_starter, player:players(*)').eq('game_id', id!)),
      rows<LocalEvent>(supabase.from('events').select('*').eq('game_id', id!).is('deleted_at', null).order('recorded_at')),
    ])
    return { game, teams, roster, events }
  }, [id])

  if (!data) return <p className="pl-msg">Cargando…</p>
  const { game, teams, roster, events } = data
  if (!game) return <p className="pl-msg">No encontramos este juego. <Link to="/">Volver</Link></p>
  const home = teams.find((t) => t.id === game.home_team_id)!
  const away = teams.find((t) => t.id === game.away_team_id)!
  const players = applyCapChanges(roster, events)
  const cap = (pid: string | null) => players.find((p) => p.player_id === pid)?.cap_number ?? '–'
  const side = (tid: string | null) => (tid === home.id ? 'BLANCO' : tid === away.id ? 'OSCURO' : '')

  // Hoja cronológica con marcador acumulado (la ronda de penales aparte)
  let h = 0
  let a = 0
  const log = events
    .filter((e) => CODES[e.type] || e.type === 'tarjeta')
    .map((e) => {
      const pso = e.period >= SHOOTOUT
      if (e.type === 'gol' && !pso) {
        if (e.team_id === home.id) h++
        else a++
      }
      return {
        id: e.id,
        per: pso ? 'PSO' : `C${e.period}`,
        time: formatClock(e.clock_seconds) ?? '–',
        cap: e.type === 'tiempo_muerto' ? '–' : cap(e.player_id),
        team: side(e.team_id),
        code: e.type === 'tarjeta' ? (CARD[String(e.details.card)] ?? 'C') : CODES[e.type],
        score: pso ? '' : `${h}:${a}`,
      }
    })

  const goalsBy = (tid: string, pid: string | null, p: number) =>
    events.filter((e) => e.type === 'gol' && e.team_id === tid && (pid === null || e.player_id === pid) && (p === SHOOTOUT ? e.period >= SHOOTOUT : e.period === p)).length
  const fouls = (pid: string) => events.filter((e) => (e.type === 'expulsion' || e.type === 'penal') && e.player_id === pid).length
  const timeouts = (tid: string) => events.filter((e) => e.type === 'tiempo_muerto' && e.team_id === tid).length
  const total = (tid: string) => [1, 2, 3, 4].reduce((s, p) => s + goalsBy(tid, null, p), 0)
  const hadPso = events.some((e) => e.period >= SHOOTOUT)

  const date = game.scheduled_at ? new Date(game.scheduled_at) : null

  const teamBox = (t: Team, label: string) => (
    <section className="pl-team">
      <h2>{label}</h2>
      <p className="pl-tname"><span>Equipo:</span> {t.name}</p>
      <div className="pl-lines"><span>Dirigente:</span><span>Asistente:</span></div>
      <table>
        <thead>
          <tr><th>#</th><th className="l">Jugador</th><th>Faltas</th><th>C1</th><th>C2</th><th>C3</th><th>C4</th><th>PSO</th></tr>
        </thead>
        <tbody>
          {players.filter((p) => p.team_id === t.id).map((p) => {
            const f = fouls(p.player_id)
            return (
              <tr key={p.player_id} className={f >= 3 ? 'out' : ''}>
                <td>{p.cap_number}</td>
                <td className="l">{p.player.first_name} {p.player.last_name}</td>
                <td>{f}</td>
                {[1, 2, 3, 4, SHOOTOUT].map((q) => <td key={q}>{goalsBy(t.id, p.player_id, q)}</td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )

  return (
    <div className="pl">
      <div className="pl-tools">
        <Link to={`/juego/${game.id}`}>← Volver al juego</Link>
        <button onClick={() => window.print()}>Imprimir o guardar PDF</button>
        <span>En la ventana de imprimir escoge "Guardar como PDF" y orientación horizontal.</span>
      </div>

      <div className="pl-page">
        <header className="pl-head">
          <img src={LEAGUE.logoBlanco} alt={LEAGUE.fullName} />
          <div><b>Juego</b>{home.name} vs {away.name}<b>Juego #</b>{game.game_number ?? '—'}</div>
          <div><b>Fecha</b>{date ? date.toLocaleDateString('es-PR') : '—'}<b>Hora</b>{date ? date.toLocaleTimeString('es-PR', { hour: 'numeric', minute: '2-digit' }) : '—'}</div>
          <div><b>Piscina</b>{game.pool ?? '—'}<b>Jornada</b>{game.round ?? '—'}</div>
          <div><b>Árbitros</b><span className="blank" /><b>Secretarios</b><span className="blank" /></div>
        </header>

        <div className="pl-body">
          {teamBox(home, 'EQUIPO BLANCO')}
          <section className="pl-log">
            <h2>PLANILLA DE JUEGO</h2>
            <div className="pl-log-heads">
              {[0, 1].map((i) => (
                <div key={i} className="pl-log-head"><span>Cuarto</span><span>Tiempo</span><span>#</span><span>Equipo</span><span>Jugada</span><span>Marc.</span></div>
              ))}
            </div>
            <div className="pl-log-rows">
              {log.map((r) => (
                <div key={r.id} className={`pl-row ${r.code === 'G' ? 'goal' : ''}`}>
                  <span>{r.per}</span><span>{r.time}</span><span>{r.cap}</span><span>{r.team}</span><span>{r.code}</span><span>{r.score}</span>
                </div>
              ))}
              {log.length === 0 && <p className="pl-empty">Sin jugadas registradas.</p>}
            </div>
          </section>
          {teamBox(away, 'EQUIPO OSCURO')}
        </div>

        <footer className="pl-foot">
          <table className="pl-result">
            <thead><tr><th className="l">Resultado</th><th>C1</th><th>C2</th><th>C3</th><th>C4</th>{hadPso && <th>PSO</th>}<th>Total</th><th>TO</th></tr></thead>
            <tbody>
              {[home, away].map((t) => (
                <tr key={t.id}>
                  <td className="l">{t.name}</td>
                  {[1, 2, 3, 4].map((q) => <td key={q}>{goalsBy(t.id, null, q)}</td>)}
                  {hadPso && <td>{goalsBy(t.id, null, SHOOTOUT)}</td>}
                  <td className="b">{total(t.id)}</td>
                  <td>{timeouts(t.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pl-sign"><b>Firmas de los delegados</b><div><span>Delegado 1</span><span>Delegado 2</span></div></div>
          <div className="pl-sign"><b>Firmas de los árbitros</b><div><span>Árbitro 1</span><span>Árbitro 2</span></div></div>
        </footer>
        <p className="pl-abbr"><b>Abreviaturas:</b> G gol · E expulsión · P penal · TO tiempo pedido · YC tarjeta amarilla · RC tarjeta roja · E-MS expulsión por mala conducta · E-BR expulsión por brutalidad · PSO ronda de penales. Faltas = expulsiones + penales (3 = fuera del juego).</p>
      </div>
    </div>
  )
}
