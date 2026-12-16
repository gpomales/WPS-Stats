import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { deviceId, gameEvents, saveEvent, type CachedGame, type EventType, type GamePlayer, type LocalEvent } from '../../mesa/db'
import { loadGame, watchGameEvents } from '../../mesa/gameData'
import { flush, queueGameStatus } from '../../mesa/sync'
import { useSyncStatus } from '../../mesa/useSyncStatus'
import {
  ACTIONS, ROLES, SHOOTOUT, applyCapChanges, TIMED, actionFor, describe, formatClock, goalsOf, missingDetails, periodName, periodShort,
  shootoutGoalsOf, thePeriod,
  type ActionDef, type Role,
} from '../../mesa/actions'
import { POSITIONS } from '../../lib/types'
import StatsBox from './StatsBox'
import '../../mesa/mesa.css'

type Pending = ActionDef | 'tiempo_muerto' | null

export default function MesaGame() {
  const { id: gameId } = useParams()
  const sync = useSyncStatus()
  const [data, setData] = useState<CachedGame | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [events, setEvents] = useState<LocalEvent[]>([])
  const [role, setRole] = useState<Role>(() => (localStorage.getItem('mesa-role') as Role) || 'todo')
  const [tab, setTab] = useState<'marcar' | 'roster'>('marcar')
  const [action, setAction] = useState<Pending>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [shooter, setShooter] = useState<GamePlayer | null>(null)
  const [capEdit, setCapEdit] = useState<{ playerId: string; value: string } | null>(null)

  const refresh = useCallback(async () => {
    if (gameId) setEvents(await gameEvents(gameId))
  }, [gameId])

  useEffect(() => {
    if (!gameId) return
    loadGame(gameId).then((g) => {
      setData(g)
      setLoaded(true)
      void refresh()
    })
    return watchGameEvents(gameId, () => void refresh())
  }, [gameId, refresh])

  useEffect(() => {
    void refresh()
  }, [sync.pending, refresh])

  useEffect(() => localStorage.setItem('mesa-role', role), [role])

  const live = useMemo(() => events.filter((e) => !e.deleted_at), [events])
  const editing = live.find((e) => e.id === editingId) ?? null

  // ---- Estado del juego, calculado de las jugadas --------------------------
  const starts = live.filter((e) => e.type === 'inicio_cuarto')
  const started = starts.length > 0
  const period = started ? Math.max(...starts.map((e) => e.period)) : 0
  const inPlay = started && !live.some((e) => e.type === 'fin_cuarto' && e.period === period)
  const finished = data?.game.status === 'final' || data?.game.status === 'validado'

  // Portero activo = el último "cambio de portero" de cada equipo
  const goalieOf = (teamId: string): string | null =>
    [...live].reverse().find((e) => e.type === 'cambio' && e.details.portero && e.team_id === teamId)?.player_id ?? null

  if (!loaded) return <p className="mesa-msg">Cargando juego…</p>
  if (!data)
    return (
      <p className="mesa-msg">
        Este juego no está guardado en este dispositivo y no hay internet. Ábrelo una vez con señal antes del juego.{' '}
        <Link to="/mesa">Volver</Link>
      </p>
    )

  const { home, away } = data
  // Roster con los gorros actuales (aplicando los cambios de gorro del juego)
  const players = applyCapChanges(data.players, live)
  const teamName = (id: string | null) => (id === home.id ? home.short_name : id === away.id ? away.short_name : '')
  const teamPlayers = (teamId: string) => players.filter((p) => p.team_id === teamId)
  const opponentOf = (teamId: string) => (teamId === home.id ? away.id : home.id)
  const score = (teamId: string) => goalsOf(live, teamId)
  const penScore = (teamId: string) => shootoutGoalsOf(live, teamId)
  const shootout = period >= SHOOTOUT
  const tied = score(home.id) === score(away.id)
  const goaliesReady = Boolean(goalieOf(home.id) && goalieOf(away.id))

  // ---- Guardar jugadas -------------------------------------------------
  async function store(e: LocalEvent) {
    await saveEvent({ ...e, synced: false })
    await refresh()
    void flush()
  }

  function newEvent(type: EventType, fields: Partial<LocalEvent>): LocalEvent {
    return {
      id: crypto.randomUUID(),
      game_id: data!.id,
      period: Math.max(period, 1),
      clock_seconds: null,
      type,
      team_id: null,
      player_id: null,
      other_player_id: null,
      details: {},
      device_id: deviceId(),
      recorded_at: new Date().toISOString(),
      deleted_at: null,
      synced: false,
      ...fields,
    }
  }

  function chooseAction(a: Pending) {
    setEditingId(null)
    if (!inPlay && a !== 'tiempo_muerto') {
      setNotice(started ? (period >= 4 ? 'Terminó el tiempo regular.' : `Comienza el ${periodName(period + 1)} para marcar jugadas.`) : 'Primero aprieta "Comenzar juego".')
      return
    }
    if (a === 'tiempo_muerto' && !started) {
      setNotice('Primero aprieta "Comenzar juego".')
      return
    }
    setNotice(null)
    setAction(a)
  }

  async function pickPlayer(gp: GamePlayer) {
    if (!action || action === 'tiempo_muerto') return
    const opp = opponentOf(gp.team_id)
    const e = newEvent(action.type, {
      team_id: gp.team_id,
      player_id: gp.player_id,
      // En un gol, el portero activo contrario lo recibe
      other_player_id: action.type === 'gol' ? goalieOf(opp) : null,
    })
    await store(e)
    setAction(null)
    setEditingId(e.id)
  }

  // Pérdida por posesión (30 s): es del EQUIPO, no de un jugador
  async function shotClock(teamId: string) {
    await store(newEvent('perdida', { team_id: teamId, details: { kind: 'posesion' } }))
    setAction(null)
    setNotice(`Pérdida por posesión (30 s) de ${teamName(teamId)}`)
  }

  async function timeout(teamId: string) {
    const e = newEvent('tiempo_muerto', { team_id: teamId })
    await store(e)
    setAction(null)
    setEditingId(e.id) // para poner el minuto si se quiere
  }

  async function update(patch: Partial<LocalEvent>) {
    if (!editing) return
    const details: Record<string, unknown> = { ...editing.details, ...patch.details }
    for (const k of Object.keys(details)) if (details[k] == null) delete details[k]
    await store({ ...editing, ...patch, details })
  }

  async function remove(e: LocalEvent) {
    await store({ ...e, deleted_at: new Date().toISOString() })
    setConfirmDelete(null)
    if (editingId === e.id) setEditingId(null)
  }

  async function undoLast() {
    const mine = live.filter((e) => e.device_id === deviceId() && (actionFor(e.type) || e.type === 'tiempo_muerto'))
    const last = mine[mine.length - 1]
    if (last) {
      await remove(last)
      setNotice(`Deshecho: ${describe(last, players, teamName)}`)
    }
  }

  // Cambio de gorro. Si el número ya lo tiene un compañero, se intercambian.
  async function changeCap(gp: GamePlayer, value: string) {
    const n = Number(value)
    if (!Number.isInteger(n) || n < 1 || n > 99) {
      setNotice('Escribe un número de gorro válido (1 a 99).')
      return
    }
    if (n !== gp.cap_number) {
      const other = players.find((p) => p.team_id === gp.team_id && p.cap_number === n && p.player_id !== gp.player_id)
      await store(newEvent('cambio', { team_id: gp.team_id, player_id: gp.player_id, details: { gorro: n, antes: gp.cap_number } }))
      if (other) {
        await store(newEvent('cambio', { team_id: other.team_id, player_id: other.player_id, details: { gorro: gp.cap_number, antes: n } }))
      }
      setNotice(
        `${gp.player.last_name} ahora es el #${n}` +
          (other ? ` y ${other.player.last_name} pasa al #${gp.cap_number}.` : '.'),
      )
    }
    setCapEdit(null)
  }

  async function setGoalie(gp: GamePlayer) {
    await store(newEvent('cambio', {
      team_id: gp.team_id,
      player_id: gp.player_id,
      other_player_id: goalieOf(gp.team_id),
      details: { portero: true },
    }))
    setNotice(`Portero activo de ${teamName(gp.team_id)}: #${gp.cap_number} ${gp.player.last_name}`)
  }

  // ---- Cuartos -----------------------------------------------------------
  async function startPeriod(p: number) {
    if (p === 1) {
      if (!goaliesReady) {
        setTab('roster')
        setNotice('Escoge el portero activo de cada equipo antes de comenzar.')
        return
      }
      queueGameStatus(data!.id, 'en_vivo')
      setData({ ...data!, game: { ...data!.game, status: 'en_vivo' } })
    }
    await store(newEvent('inicio_cuarto', { period: p }))
    setTab('marcar')
    setEditingId(null)
    if (p === SHOOTOUT) {
      setAction(null)
      setNotice('Ronda de penales: toca el gorro del que tira y luego el resultado.')
      return
    }
    setNotice(`Comenzó el ${periodName(p)}. ¿Quién ganó el sprint?`)
    setAction(actionFor('sprint')!) // cada cuarto empieza con sprint
  }

  async function endPeriod() {
    await store(newEvent('fin_cuarto', { period }))
    setAction(null)
    setEditingId(null)
    setNotice(`Terminó ${thePeriod(period)}.`)
  }

  // ---- Ronda de penales ---------------------------------------------------
  async function shootoutShot(result: 'gol' | 'atajado' | 'afuera' | 'poste') {
    if (!shooter) return
    const goalie = goalieOf(opponentOf(shooter.team_id))
    const e = result === 'gol'
      ? newEvent('gol', { team_id: shooter.team_id, player_id: shooter.player_id, other_player_id: goalie })
      : newEvent('tiro_fallado', {
          team_id: shooter.team_id, player_id: shooter.player_id,
          other_player_id: result === 'atajado' ? goalie : null, details: { result },
        })
    await store(e)
    setShooter(null)
  }

  async function endShootout() {
    if (penScore(home.id) === penScore(away.id)) {
      setNotice('La ronda de penales está empatada. Sigan tirando hasta que haya ganador.')
      return
    }
    await store(newEvent('fin_cuarto', { period: SHOOTOUT }))
    finishGame()
  }

  function finishGame() {
    queueGameStatus(data!.id, 'final')
    setData({ ...data!, game: { ...data!.game, status: 'final' } })
    setNotice('Juego finalizado.')
  }

  // ---- Piezas de la pantalla ---------------------------------------------
  const capGrid = (teamId: string, onPick: (gp: GamePlayer) => void, selected?: string | null, exclude?: string | null) => (
    <div className={`caps ${teamId === home.id ? 'caps-home' : 'caps-away'}`}>
      {teamPlayers(teamId)
        .filter((gp) => gp.player_id !== exclude)
        .map((gp) => (
          <button key={gp.player_id} className={`cap ${selected === gp.player_id ? 'selected' : ''}`} onClick={() => onPick(gp)}>
            <b>{gp.cap_number}</b>
            <small>{gp.player.last_name}</small>
          </button>
        ))}
    </div>
  )

  const periodControls = finished ? (
    <span className="state">Final</span>
  ) : !started ? (
    <button className="go" onClick={() => startPeriod(1)}>Comenzar juego</button>
  ) : inPlay && shootout ? (
    <>
      <span className="state">Ronda de penales</span>
      <button className="stop" onClick={endShootout}>Terminar penales y finalizar</button>
    </>
  ) : inPlay ? (
    <>
      <span className="state">En juego · {periodName(period)}</span>
      <button className="stop" onClick={endPeriod}>Terminar {periodName(period)}</button>
    </>
  ) : (
    <>
      <span className="state">Terminó {thePeriod(period)}</span>
      {period < 4 && <button className="go" onClick={() => startPeriod(period + 1)}>Comenzar {periodName(period + 1)}</button>}
      {period === 4 && tied && <button className="go" onClick={() => startPeriod(SHOOTOUT)}>Empate: comenzar ronda de penales</button>}
      {period === 4 && !tied && <button className="stop" onClick={finishGame}>Finalizar juego</button>}
      {shootout && <button className="stop" onClick={endShootout}>Finalizar juego</button>}
    </>
  )

  const syncBadge = !sync.online ? (
    <span className="badge off">Sin señal · {sync.pending} por enviar</span>
  ) : sync.pending > 0 ? (
    <span className="badge pending">Enviando {sync.pending}…</span>
  ) : (
    <span className="badge ok">Sincronizado</span>
  )

  const actions = ACTIONS.filter((a) => a.roles.includes(role))
  const locked = !inPlay

  return (
    <div className="mesa">
      <header className="mesa-top">
        <Link to="/mesa" className="back">←</Link>
        <div className="scoreboard">
          <span className="team home">{home.short_name}</span>
          <b>{score(home.id)}</b>
          <span>–</span>
          <b>{score(away.id)}</b>
          <span className="team away">{away.short_name}</span>
          {shootout && <small className="pen">Penales {penScore(home.id)}–{penScore(away.id)}</small>}
        </div>
        <div className="periods">{periodControls}</div>
        {syncBadge}
      </header>

      <div className="mesa-body">
        <section className="mesa-main">
          <div className="tabs">
            <button className={tab === 'marcar' ? 'on' : ''} onClick={() => setTab('marcar')}>Marcar jugadas</button>
            <button className={tab === 'roster' ? 'on' : ''} onClick={() => setTab('roster')}>
              Roster y porteros {!goaliesReady && '⚠️'}
            </button>
          </div>

          {notice && <p className="notice" onClick={() => setNotice(null)}>{notice}</p>}

          {tab === 'roster' && (
            <div className="two-teams">
              {[home, away].map((t) => (
                <div key={t.id} className="panel">
                  <h3>{t.name} ({t.id === home.id ? 'blanco' : 'oscuro'})</h3>
                  <ul className="roster">
                    {teamPlayers(t.id).map((gp) => {
                      const active = goalieOf(t.id) === gp.player_id
                      const isGk = gp.player.position === 'portero'
                      return (
                        <li key={gp.player_id} className={active ? 'active' : ''}>
                          <b>#{gp.cap_number}</b> {gp.player.first_name} {gp.player.last_name}
                          <small className="muted"> {POSITIONS.find((x) => x.value === gp.player.position)?.label ?? ''}</small>
                          {capEdit?.playerId === gp.player_id ? (
                            <span className="cap-edit">
                              Nuevo #
                              <input
                                type="number" inputMode="numeric" min={1} max={99} autoFocus
                                value={capEdit.value}
                                onChange={(ev) => setCapEdit({ playerId: gp.player_id, value: ev.target.value })}
                                onKeyDown={(ev) => ev.key === 'Enter' && void changeCap(gp, capEdit.value)}
                              />
                              <button onClick={() => changeCap(gp, capEdit.value)}>Guardar</button>
                              <button className="link" onClick={() => setCapEdit(null)}>Cancelar</button>
                            </span>
                          ) : (
                            <button className="link" onClick={() => setCapEdit({ playerId: gp.player_id, value: '' })}>Cambiar gorro</button>
                          )}
                          {active ? (
                            <span className="tag">Portero activo</span>
                          ) : (
                            <button className={isGk ? '' : 'secondary'} onClick={() => setGoalie(gp)}>Poner de portero</button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {tab === 'marcar' && shootout && !finished && (
            <div className="panel shootout">
              <h3>Ronda de penales · {home.short_name} {penScore(home.id)} – {penScore(away.id)} {away.short_name}</h3>
              <p className="muted">1. Toca el gorro del que tira. 2. Toca el resultado. Estos goles no suman a las estadísticas del juego.</p>
              <div className="two-teams">
                <div><h4>{home.name} (blanco)</h4>{capGrid(home.id, setShooter, shooter?.player_id)}</div>
                <div><h4>{away.name} (oscuro)</h4>{capGrid(away.id, setShooter, shooter?.player_id)}</div>
              </div>
              <div className="row">
                <button className="go" disabled={!shooter} onClick={() => shootoutShot('gol')}>Gol</button>
                <button className="stop" disabled={!shooter} onClick={() => shootoutShot('atajado')}>Atajado</button>
                <button className="secondary" disabled={!shooter} onClick={() => shootoutShot('afuera')}>Afuera</button>
                <button className="secondary" disabled={!shooter} onClick={() => shootoutShot('poste')}>Poste</button>
                <button className="action undo" onClick={undoLast}>↶ Deshacer</button>
              </div>
            </div>
          )}

          {tab === 'marcar' && !shootout && (
            <>
              <div className="roles">
                {ROLES.map((r) => (
                  <button key={r.value} className={role === r.value ? 'on' : ''} onClick={() => setRole(r.value)}>{r.label}</button>
                ))}
              </div>

              <div className={`actions ${locked ? 'locked' : ''}`}>
                {actions.map((a) => (
                  <button
                    key={a.type}
                    className={`action ${action !== 'tiempo_muerto' && action?.type === a.type ? 'on' : ''}`}
                    style={{ background: a.color }}
                    onClick={() => chooseAction(a)}
                  >
                    {a.label}
                  </button>
                ))}
                <button className="action" style={{ background: '#37474f' }} onClick={() => chooseAction('tiempo_muerto')}>
                  Tiempo pedido
                </button>
                <button className="action undo" onClick={undoLast}>↶ Deshacer</button>
              </div>

              {action === 'tiempo_muerto' && (
                <div className="panel">
                  <h3>¿Qué equipo pidió tiempo?</h3>
                  <div className="row">
                    <button className="big" onClick={() => timeout(home.id)}>{home.name}</button>
                    <button className="big" onClick={() => timeout(away.id)}>{away.name}</button>
                    <button className="link" onClick={() => setAction(null)}>Cancelar</button>
                  </div>
                </div>
              )}

              {action && action !== 'tiempo_muerto' && (
                <div className="panel">
                  <h3>{action.label}: {action.playerPrompt}</h3>
                  {action.type === 'perdida' && (
                    <div className="chips shotclock">
                      <span>Posesión (30 s), sin jugador:</span>
                      <button onClick={() => shotClock(home.id)}>{home.short_name} (blanco)</button>
                      <button onClick={() => shotClock(away.id)}>{away.short_name} (oscuro)</button>
                    </div>
                  )}
                  <div className="two-teams">
                    <div><h4>{home.name} (blanco)</h4>{capGrid(home.id, pickPlayer)}</div>
                    <div><h4>{away.name} (oscuro)</h4>{capGrid(away.id, pickPlayer)}</div>
                  </div>
                  <button className="link" onClick={() => setAction(null)}>Cancelar</button>
                </div>
              )}

              {editing && (
                <DetailPanel
                  event={editing}
                  label={describe(editing, players, teamName)}
                  capGrid={capGrid}
                  opponentOf={opponentOf}
                  goalieOf={goalieOf}
                  onChange={update}
                  onClose={() => setEditingId(null)}
                />
              )}
            </>
          )}

          <StatsBox events={live} players={players} home={home} away={away} />
        </section>

        <aside className="mesa-log">
          <h3>Jugadas ({live.filter((e) => actionFor(e.type) || e.type === 'tiempo_muerto').length})</h3>
          <ul>
            {[...live].reverse().map((e) => {
              const missing = missingDetails(e)
              const team = e.team_id === home.id ? 'home' : e.team_id === away.id ? 'away' : 'system'
              const editable = (Boolean(actionFor(e.type)) || e.type === 'tiempo_muerto') && e.period < SHOOTOUT
              return (
                <li key={e.id} className={`${team} ${editingId === e.id ? 'editing' : ''}`}>
                  <button className="log-item" onClick={() => { setAction(null); setTab('marcar'); setEditingId(e.id) }} disabled={!editable}>
                    <small>
                      {periodShort(e.period)} ·{' '}
                      {formatClock(e.clock_seconds) ??
                        new Date(e.recorded_at).toLocaleTimeString('es-PR', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
                      {!e.synced && ' · ⏳'}
                    </small>
                    <span>{describe(e, players, teamName)}</span>
                    {missing.length > 0 && <em className="incomplete">Falta: {missing.join(', ')}</em>}
                  </button>
                  {confirmDelete === e.id ? (
                    <span className="confirm">
                      ¿Borrar? <button onClick={() => remove(e)}>Sí</button>
                      <button className="link" onClick={() => setConfirmDelete(null)}>No</button>
                    </span>
                  ) : (
                    <button className="del" title="Borrar" onClick={() => setConfirmDelete(e.id)}>✕</button>
                  )}
                </li>
              )
            })}
          </ul>
        </aside>
      </div>
    </div>
  )
}

// Panel para completar los detalles de una jugada (todo opcional).
function DetailPanel(props: {
  event: LocalEvent
  label: string
  capGrid: (teamId: string, onPick: (gp: GamePlayer) => void, selected?: string | null, exclude?: string | null) => React.ReactNode
  opponentOf: (teamId: string) => string
  goalieOf: (teamId: string) => string | null
  onChange: (patch: Partial<LocalEvent>) => void
  onClose: () => void
}) {
  const { event: e, label, capGrid, opponentOf, goalieOf, onChange, onClose } = props
  if (!e.team_id) return null
  const a = actionFor(e.type)
  const opp = opponentOf(e.team_id)
  const blocked = e.type === 'tiro_fallado' && e.details.result === 'bloqueado'
  const otherPrompt = blocked ? '¿Quién lo bloqueó?' : a?.otherPrompt
  const minutes = e.clock_seconds == null ? '' : Math.floor(e.clock_seconds / 60)
  const seconds = e.clock_seconds == null ? '' : e.clock_seconds % 60

  const setClock = (m: string, s: string) => {
    if (m === '' && s === '') return onChange({ clock_seconds: null })
    const mm = Math.min(9, Math.max(0, Number(m) || 0))
    const ss = Math.min(59, Math.max(0, Number(s) || 0))
    onChange({ clock_seconds: mm * 60 + ss })
  }

  return (
    <div className="panel detail">
      <div className="row between">
        <h3>{label}</h3>
        <button onClick={onClose}>Listo</button>
      </div>
      <p className="muted">Todo es opcional. Puedes completarlo ahora o después tocando la jugada en la lista.</p>

      {TIMED.includes(e.type) && (
        <div className="clock">
          <span>Reloj del juego:</span>
          <input type="number" inputMode="numeric" min={0} max={9} placeholder="min" value={minutes}
            onChange={(ev) => setClock(ev.target.value, String(seconds))} />
          <span>:</span>
          <input type="number" inputMode="numeric" min={0} max={59} placeholder="seg" value={seconds}
            onChange={(ev) => setClock(String(minutes), ev.target.value)} />
        </div>
      )}

      {a?.options && e.player_id && (
        <div className="chips">
          <span>{a.options.label}:</span>
          {a.options.values.map((v) => (
            <button
              key={v.value}
              className={e.details[a.options!.key] === v.value ? 'on' : ''}
              onClick={() => {
                const patch: Partial<LocalEvent> = { details: { [a.options!.key]: v.value } }
                // Tiro atajado: se le acredita al portero activo contrario
                if (e.type === 'tiro_fallado') patch.other_player_id = v.value === 'atajado' ? goalieOf(opp) : null
                onChange(patch)
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      {a?.assist && e.player_id && (
        <>
          <h4>Asistencia (compañero)</h4>
          {capGrid(e.team_id, (gp) => onChange({ details: { assist_player_id: gp.player_id } }), e.details.assist_player_id as string, e.player_id)}
          {Boolean(e.details.assist_player_id) && (
            <button className="link" onClick={() => onChange({ details: { assist_player_id: null } })}>Sin asistencia</button>
          )}
        </>
      )}

      {otherPrompt && e.player_id && (e.type !== 'tiro_fallado' || blocked) && (
        <>
          <h4>{otherPrompt}</h4>
          {capGrid(opp, (gp) => onChange({ other_player_id: gp.player_id }), e.other_player_id)}
        </>
      )}
    </div>
  )
}
