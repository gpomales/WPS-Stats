import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { toPng } from 'html-to-image'
import { supabase } from '../../lib/supabase'
import { POSITIONS, type Game, type Player, type Team } from '../../lib/types'
import type { LocalEvent } from '../../mesa/db'
import { SHOOTOUT } from '../../mesa/actions'
import { LEAGUE, PHOTOS } from '../../public/brand'
// Fuentes servidas desde la app misma para que queden dentro del PNG
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import '@fontsource/space-grotesk/latin-700.css'
import './instagram.css'

// =====================================================================
// Plantillas de Instagram: PNG transparente (1080×1350) con los datos
// del juego. La persona de redes pone su foto debajo.
// =====================================================================

interface Line {
  player_id: string
  team_id: string
  cap_number: number
  goles: number
  tiros: number
  asistencias: number
  robos: number
  bloqueos: number
  perdidas: number
  expulsiones_cometidas: number
  expulsiones_provocadas: number
  penales_provocados: number
  atajadas: number
  goles_recibidos: number
}
type Row = Line & { player: Player }

const isGoalie = (r: Line) => r.atajadas + r.goles_recibidos > 0
const savePct = (r: Line) => (r.atajadas + r.goles_recibidos ? Math.round((100 * r.atajadas) / (r.atajadas + r.goles_recibidos)) : 0)

// Puntos para sugerir al jugador del partido (Gerardo puede escoger otro)
const impact = (r: Line) =>
  3 * r.goles + 2 * r.asistencias + 1.5 * (r.robos + r.bloqueos + r.expulsiones_provocadas + r.penales_provocados)
  + r.atajadas - 0.5 * r.perdidas - r.expulsiones_cometidas

// Las stats que vale la pena enseñar de un jugador, en orden de importancia
function highlights(r: Line): { big: string; short: string; label: string }[] {
  const all: { v: number; big: string; short: string; label: string }[] = []
  if (isGoalie(r)) {
    all.push({ v: r.atajadas, big: String(r.atajadas), short: `${r.atajadas} atajadas`, label: 'Atajadas' })
    all.push({ v: 1, big: `${savePct(r)}%`, short: `${savePct(r)}%`, label: '% atajadas' })
  }
  all.push(
    { v: r.goles, big: String(r.goles), short: `${r.goles} G`, label: 'Goles' },
    { v: r.asistencias, big: String(r.asistencias), short: `${r.asistencias} A`, label: 'Asist.' },
    { v: r.robos, big: String(r.robos), short: `${r.robos} rob`, label: 'Robos' },
    { v: r.expulsiones_provocadas, big: String(r.expulsiones_provocadas), short: `${r.expulsiones_provocadas} exp. prov.`, label: 'Exp. prov.' },
    { v: r.bloqueos, big: String(r.bloqueos), short: `${r.bloqueos} blq`, label: 'Bloqueos' },
    { v: r.penales_provocados, big: String(r.penales_provocados), short: `${r.penales_provocados} pen. prov.`, label: 'Pen. prov.' },
  )
  const shown = all.filter((x) => x.v > 0)
  return shown.length ? shown : all.slice(0, 1)
}

const dateLine = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '') : ''

// Escala la plantilla de 1080 px al ancho de la tarjeta
function Scaled({ children, photo }: { children: ReactNode; photo: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.3)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1080))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className={`ig-frame ${photo ? '' : 'checker'}`} style={photo ? { backgroundImage: `url(${photo})` } : undefined}>
      <div className="ig-scale" style={{ transform: `scale(${scale})` }}>{children}</div>
    </div>
  )
}

function Badge({ team, chip }: { team: Team; chip?: boolean }) {
  const bg = { background: team.primary_color || '#0b4f8a' }
  if (chip) return <span className="chip" style={bg}>{team.short_name}</span>
  return <div className="badge" style={bg}>{team.logo_url ? <img src={team.logo_url} alt="" crossOrigin="anonymous" /> : team.short_name}</div>
}

export default function Instagram() {
  const { id } = useParams()
  const [game, setGame] = useState<Game | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [events, setEvents] = useState<LocalEvent[]>([])
  const [phrase, setPhrase] = useState<string>(LEAGUE.tagline)
  const [photo, setPhoto] = useState<string>(PHOTOS.juego)
  const [mvp, setMvp] = useState('')
  const [picks, setPicks] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const refs = { resultado: useRef<HTMLDivElement>(null), jugador: useRef<HTMLDivElement>(null), destacados: useRef<HTMLDivElement>(null) }

  useEffect(() => {
    void (async () => {
      const { data: g } = await supabase.from('games').select('*').eq('id', id!).single<Game>()
      if (!g) return
      setGame(g)
      const [{ data: t }, { data: gp }, { data: st }, { data: ev }] = await Promise.all([
        supabase.from('teams').select('*').in('id', [g.home_team_id, g.away_team_id]),
        supabase.from('game_players').select('player_id, player:players(*)').eq('game_id', id!),
        supabase.from('player_game_stats').select('*').eq('game_id', id!),
        supabase.from('events').select('*').eq('game_id', id!).eq('type', 'gol').is('deleted_at', null),
      ])
      const players = new Map(((gp ?? []) as unknown as { player_id: string; player: Player }[]).map((x) => [x.player_id, x.player]))
      const list = ((st ?? []) as Line[]).filter((r) => players.has(r.player_id)).map((r) => ({ ...r, player: players.get(r.player_id)! }))
      setTeams((t ?? []) as Team[])
      setRows(list)
      setEvents((ev ?? []) as LocalEvent[])
    })()
  }, [id])

  const home = teams.find((t) => t.id === game?.home_team_id)
  const away = teams.find((t) => t.id === game?.away_team_id)

  // Sugerencias: el de más impacto (con ventaja para el ganador) y los 2 mejores de cada equipo
  const goals = (tid: string, shootout = false) =>
    events.filter((e) => e.team_id === tid && (shootout ? e.period >= SHOOTOUT : e.period < SHOOTOUT)).length
  const ranked = (tid: string) => rows.filter((r) => r.team_id === tid).sort((a, b) => impact(b) - impact(a))
  useEffect(() => {
    if (!home || !away || !rows.length) return
    const hs = goals(home.id) + goals(home.id, true) / 100
    const as = goals(away.id) + goals(away.id, true) / 100
    const winner = hs === as ? null : hs > as ? home.id : away.id
    const best = [...rows].sort((a, b) => impact(b) + (b.team_id === winner ? 2 : 0) - impact(a) - (a.team_id === winner ? 2 : 0))[0]
    setMvp((m) => m || best.player_id)
    setPicks((p) => (Object.keys(p).length ? p : {
      [home.id]: ranked(home.id).slice(0, 2).map((r) => r.player_id),
      [away.id]: ranked(away.id).slice(0, 2).map((r) => r.player_id),
    }))
  }, [home?.id, away?.id, rows, events])

  if (!game || !home || !away) return <p>Cargando…</p>

  const hg = goals(home.id)
  const ag = goals(away.id)
  const hp = goals(home.id, true)
  const ap = goals(away.id, true)
  const shootout = hp + ap > 0
  const homeWon = hg > ag || (hg === ag && hp > ap)
  const quarters = [1, 2, 3, 4].map((q) => [
    events.filter((e) => e.team_id === home.id && e.period === q).length,
    events.filter((e) => e.team_id === away.id && e.period === q).length,
  ])
  const meta = [
    [game.round && `Jornada ${game.round}`, game.game_number && `Juego #${game.game_number}`].filter(Boolean).join(' · '),
    [dateLine(game.scheduled_at), game.pool].filter(Boolean).join(' · '),
  ]
  const teamOf = (tid: string) => (tid === home.id ? home : away)
  const byId = (pid: string) => rows.find((r) => r.player_id === pid)
  const star = byId(mvp)
  const lastSize = (s: string) => (s.length <= 7 ? 118 : s.length <= 10 ? 100 : s.length <= 13 ? 82 : 68)
  const scoreLine = `${home.short_name} ${hg} – ${ag} ${away.short_name}${shootout ? ` (pen. ${hp}–${ap})` : ''}`

  const Top = ({ lines }: { lines: string[] }) => (
    <div className="top">
      <img src={LEAGUE.escudo} alt="" />
      <div className="meta">{lines.filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}</div>
    </div>
  )
  const Foot = () => (
    <>
      <div className="bar" />
      <div className="foot"><span>{LEAGUE.fullName}</span><span>{phrase}</span></div>
    </>
  )

  async function download(kind: keyof typeof refs) {
    const node = refs[kind].current
    if (!node) return
    setBusy(kind)
    try {
      await document.fonts.ready
      const opts = { width: 1080, height: 1350, pixelRatio: 1, cacheBust: true }
      // La primera pasada a veces deja fuera las imágenes (logo); la segunda sale completa.
      await toPng(node, opts)
      const url = await toPng(node, opts)
      const a = document.createElement('a')
      a.href = url
      a.download = `wps-${kind}-${home!.short_name}-${away!.short_name}${game!.round ? `-j${game!.round}` : ''}.png`.toLowerCase()
      a.click()
    } catch (e) {
      alert(`No se pudo generar la imagen: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  const playerOption = (r: Row) => (
    <option key={r.player_id} value={r.player_id}>
      #{r.cap_number} {r.player.first_name} {r.player.last_name} · {highlights(r).slice(0, 3).map((h) => h.short).join(', ')}
    </option>
  )

  const card = (kind: keyof typeof refs, title: string, extra: ReactNode, body: ReactNode, cls = '') => (
    <div className="ig-card">
      <h3>{title}</h3>
      {extra}
      <Scaled photo={photo}>
        <div ref={refs[kind]} className={`ig ${cls}`}><div className="shade" />{body}</div>
      </Scaled>
      <button onClick={() => download(kind)} disabled={busy !== null}>{busy === kind ? 'Generando…' : '⬇ Descargar PNG'}</button>
    </div>
  )

  return (
    <div className="ig-page">
      <p className="row between">
        <Link to={`/admin/juegos/${game.id}`}>← Revisar juego</Link>
        <Link to="/admin/juegos">Juegos</Link>
      </p>
      <h1>Instagram · {home.short_name} vs {away.short_name}</h1>
      <p className="muted">
        Cada imagen se descarga como PNG transparente de 1080×1350 (feed 4:5). La foto de atrás es solo para ver cómo queda:
        en Canva o Instagram pon tu foto y este PNG encima.
        {game.status !== 'validado' && ' Ojo: este juego todavía no está validado.'}
      </p>
      <div className="card ig-controls">
        <label>Frase del pie
          <select value={phrase} onChange={(e) => setPhrase(e.target.value)}>
            <option value={LEAGUE.tagline}>{LEAGUE.tagline}</option>
            <option value={LEAGUE.campaign}>{LEAGUE.campaign}</option>
          </select>
        </label>
        <label>Foto de prueba (no se descarga)
          <select value={photo} onChange={(e) => setPhoto(e.target.value)}>
            <option value="">Sin foto (ver transparencia)</option>
            {Object.entries(PHOTOS).map(([k, v]) => <option key={k} value={v}>{v.split('/').pop()}</option>)}
          </select>
        </label>
      </div>

      <div className="ig-cards">
        {card('resultado', '1. Resultado final', <p className="muted">Marcador y goles por cuarto.</p>, (
          <>
            <Top lines={meta} />
            <div className="bottom">
              <div className="big"><em>Final</em></div>
              <div className="score">
                <div className={`side ${homeWon ? '' : 'lose'}`}><Badge team={home} /><b>{home.name}</b></div>
                <div className="nums">{hg}<i>–</i>{ag}</div>
                <div className={`side ${homeWon ? 'lose' : ''}`}><Badge team={away} /><b>{away.name}</b></div>
              </div>
              {shootout && <div className="pens">Penales {hp}–{ap}</div>}
              <div className="q">{quarters.map(([a, b], i) => <span key={i}><small>C{i + 1}</small>{a}–{b}</span>)}</div>
              <Foot />
            </div>
          </>
        ))}

        {card('jugador', '2. Jugador del partido', (
          <div className="row">
            <select value={mvp} onChange={(e) => setMvp(e.target.value)}>
              {[home, away].map((t) => <optgroup key={t.id} label={t.name}>{ranked(t.id).map(playerOption)}</optgroup>)}
            </select>
          </div>
        ), star ? (
          <>
            <Top lines={[scoreLine, meta[0]]} />
            <div className="bottom">
              <div className="capnum">{star.cap_number}</div>
              <div className="kick">Jugador del partido</div>
              <div className="name">
                <span className="f">{star.player.first_name}</span>
                <span className="l" style={{ fontSize: lastSize(star.player.last_name) }}>{star.player.last_name}</span>
              </div>
              <div className="team">
                <Badge team={teamOf(star.team_id)} chip /> {teamOf(star.team_id).name}
                {star.player.position && ` · ${POSITIONS.find((p) => p.value === star.player.position)?.label.split(' (')[0]}`}
              </div>
              <div className="stats">
                {highlights(star).slice(0, 4).map((h) => <div key={h.label}><b>{h.big}</b><span>{h.label}</span></div>)}
              </div>
              <Foot />
            </div>
          </>
        ) : <p style={{ padding: 60, fontSize: 40 }}>Este juego no tiene jugadas todavía.</p>)}

        {card('destacados', '3. Destacados (2 por equipo)', (
          <div className="stack">
            {[home, away].map((t) => (
              <div key={t.id} className="row">
                {[0, 1].map((i) => (
                  <select key={i} value={picks[t.id]?.[i] ?? ''} onChange={(e) => {
                    const next = [...(picks[t.id] ?? [])]
                    next[i] = e.target.value
                    setPicks({ ...picks, [t.id]: next })
                  }}>
                    <option value="">—</option>
                    {ranked(t.id).map(playerOption)}
                  </select>
                ))}
              </div>
            ))}
          </div>
        ), (
          <>
            <Top lines={meta} />
            <div className="bottom">
              <div className="ttl">Destacados</div>
              <div className="sub">Los mejores de cada equipo</div>
              <div className="cols">
                {[home, away].map((t) => (
                  <div key={t.id} className="col">
                    <h3><Badge team={t} chip />{t.name.split(' ')[0]}<span className="s">{t.id === home.id ? hg : ag}</span></h3>
                    {(picks[t.id] ?? []).map((pid) => byId(pid)).filter((r): r is Row => !!r).map((r) => (
                      <div key={r.player_id} className="p">
                        <div className="n">{r.cap_number}</div>
                        <b>{r.player.first_name[0]}. {r.player.last_name}</b>
                        <span>{highlights(r).slice(0, 3).map((h) => h.short).join(' · ')}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <Foot />
            </div>
          </>
        ), 'tall-shade')}
      </div>
    </div>
  )
}
