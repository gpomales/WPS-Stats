import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { deviceId, gameEvents, saveEvent, type CachedGame, type EventType, type GamePlayer, type LocalEvent } from '../../mesa/db'
import { loadGame, setGameStatus, watchGameEvents } from '../../mesa/gameData'
import { flush } from '../../mesa/sync'
import { useSyncStatus } from '../../mesa/useSyncStatus'
import { ACTIONS, ROLES, actionFor, describe, missingDetails, type ActionDef, type Role } from '../../mesa/actions'
import '../../mesa/mesa.css'

const PERIODS = [1, 2, 3, 4, 5]
const periodLabel = (p: number) => (p <= 4 ? `${p}` : 'TE')

export default function MesaGame() {
  const { id: gameId } = useParams()
  const sync = useSyncStatus()
  const [data, setData] = useState<CachedGame | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [events, setEvents] = useState<LocalEvent[]>([])
  const [role, setRole] = useState<Role>(() => (localStorage.getItem('mesa-role') as Role) || 'todo')
  const [period, setPeriod] = useState<number>(() => Number(localStorage.getItem(`mesa-period-${gameId}`)) || 1)
  const [action, setAction] = useState<ActionDef | 'tiempo_muerto' | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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

  // Recargar la lista cuando el sincronizador termina un envío
  useEffect(() => {
    void refresh()
  }, [sync.pending, refresh])

  useEffect(() => localStorage.setItem('mesa-role', role), [role])
  useEffect(() => localStorage.setItem(`mesa-period-${gameId}`, String(period)), [period, gameId])

  const live = useMemo(() => events.filter((e) => !e.deleted_at), [events])
  const editing = live.find((e) => e.id === editingId) ?? null

  if (!loaded) return <p className="mesa-msg">Cargando juego…</p>
  if (!data)
    return (
      <p className="mesa-msg">
        Este juego no está guardado en este dispositivo y no hay internet. Ábrelo una vez con señal antes del juego.{' '}
        <Link to="/mesa">Volver</Link>
      </p>
    )

  const { home, away, players } = data
  const teamPlayers = (teamId: string) => players.filter((p) => p.team_id === teamId)
  const opponentOf = (teamId: string) => (teamId === home.id ? away.id : home.id)
  const goalieOf = (teamId: string) => {
    const gks = teamPlayers(teamId).filter((p) => p.player.position === 'portero')
    return (gks.find((p) => p.is_starter) ?? gks[0])?.player_id ?? null
  }
  const score = (teamId: string) => live.filter((e) => e.type === 'gol' && e.team_id === teamId).length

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
      period,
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

  async function pickPlayer(gp: GamePlayer) {
    if (!action || action === 'tiempo_muerto') return
    const e = newEvent(action.type, {
      team_id: gp.team_id,
      player_id: gp.player_id,
      // En un gol, el portero que lo recibe se pone solo
      other_player_id: action.type === 'gol' ? goalieOf(opponentOf(gp.team_id)) : null,
    })
    await store(e)
    setAction(null)
    setEditingId(e.id)
  }

  async function timeout(teamId: string) {
    await store(newEvent('tiempo_muerto', { team_id: teamId }))
    setAction(null)
    setNotice('Tiempo muerto registrado')
  }

  async function update(patch: Partial<LocalEvent>) {
    if (!editing) return
    const details: Record<string, unknown> = { ...editing.details, ...(patch.details ?? {}) }
    for (const k of Object.keys(details)) if (details[k] == null) delete details[k] // quitar valores borrados
    await store({ ...editing, ...patch, details })
  }

  async function remove(e: LocalEvent) {
    await store({ ...e, deleted_at: new Date().toISOString() })
    setConfirmDelete(null)
    if (editingId === e.id) setEditingId(null)
  }

  async function undoLast() {
    const mine = live.filter((e) => e.device_id === deviceId())
    const last = mine[mine.length - 1]
    if (last) {
      await remove(last)
      setNotice(`Deshecho: ${describe(last, players)}`)
    }
  }

  async function changePeriod(p: number) {
    if (p === period) return
    setPeriod(p)
    await store({ ...newEvent('inicio_cuarto', {}), period: p })
  }

  async function changeStatus(status: 'en_vivo' | 'final') {
    try {
      await setGameStatus(data!.id, status)
      setData({ ...data!, game: { ...data!.game, status } })
    } catch {
      setNotice('Sin señal: no se pudo cambiar el estado del juego. Inténtalo luego.')
    }
  }

  // ---- Piezas de la pantalla ---------------------------------------------
  const capGrid = (teamId: string, onPick: (gp: GamePlayer) => void, selected?: string | null, exclude?: string | null) => (
    <div className={`caps ${teamId === home.id ? 'caps-home' : 'caps-away'}`}>
      {teamPlayers(teamId)
        .filter((gp) => gp.player_id !== exclude)
        .map((gp) => (
          <button
            key={gp.player_id}
            className={`cap ${selected === gp.player_id ? 'selected' : ''}`}
            onClick={() => onPick(gp)}
          >
            <b>{gp.cap_number}</b>
            <small>{gp.player.last_name}</small>
          </button>
        ))}
    </div>
  )

  const actions = ACTIONS.filter((a) => a.roles.includes(role))
  const syncBadge = !sync.online ? (
    <span className="badge off">Sin señal · {sync.pending} por enviar</span>
  ) : sync.pending > 0 ? (
    <span className="badge pending">Enviando {sync.pending}…</span>
  ) : (
    <span className="badge ok">Sincronizado</span>
  )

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
        </div>
        <div className="periods">
          Cuarto
          {PERIODS.map((p) => (
            <button key={p} className={p === period ? 'on' : ''} onClick={() => changePeriod(p)}>
              {periodLabel(p)}
            </button>
          ))}
        </div>
        {syncBadge}
        {data.game.status === 'programado' && <button onClick={() => changeStatus('en_vivo')}>Iniciar juego</button>}
        {data.game.status === 'en_vivo' && <button className="secondary" onClick={() => changeStatus('final')}>Finalizar</button>}
      </header>

      <div className="mesa-body">
        <section className="mesa-main">
          <div className="roles">
            {ROLES.map((r) => (
              <button key={r.value} className={role === r.value ? 'on' : ''} onClick={() => setRole(r.value)}>
                {r.label}
              </button>
            ))}
          </div>

          <div className="actions">
            {actions.map((a) => (
              <button
                key={a.type}
                className={`action ${action !== 'tiempo_muerto' && action?.type === a.type ? 'on' : ''}`}
                style={{ background: a.color }}
                onClick={() => {
                  setEditingId(null)
                  setAction(a)
                }}
              >
                {a.label}
              </button>
            ))}
            <button className="action" style={{ background: '#37474f' }} onClick={() => { setEditingId(null); setAction('tiempo_muerto') }}>
              Tiempo muerto
            </button>
            <button className="action undo" onClick={undoLast}>↶ Deshacer</button>
          </div>

          {notice && <p className="notice" onClick={() => setNotice(null)}>{notice}</p>}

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
              <div className="two-teams">
                <div><h4>{home.name} (blanco)</h4>{capGrid(home.id, pickPlayer)}</div>
                <div><h4>{away.name} (oscuro)</h4>{capGrid(away.id, pickPlayer)}</div>
              </div>
              <button className="link" onClick={() => setAction(null)}>Cancelar</button>
            </div>
          )}

          {editing && <DetailPanel
            event={editing}
            players={players}
            capGrid={capGrid}
            opponentOf={opponentOf}
            goalieOf={goalieOf}
            onChange={update}
            onClose={() => setEditingId(null)}
          />}
        </section>

        <aside className="mesa-log">
          <h3>Jugadas ({live.filter((e) => e.type !== 'inicio_cuarto').length})</h3>
          <ul>
            {[...live].reverse().map((e) => {
              const missing = missingDetails(e)
              const team = e.team_id === home.id ? 'home' : e.team_id === away.id ? 'away' : ''
              return (
                <li key={e.id} className={`${team} ${editingId === e.id ? 'editing' : ''}`}>
                  <button className="log-item" onClick={() => { setAction(null); setEditingId(e.id) }} disabled={!actionFor(e.type)}>
                    <small>
                      C{periodLabel(e.period)} · {new Date(e.recorded_at).toLocaleTimeString('es-PR', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
                      {!e.synced && ' · ⏳'}
                    </small>
                    <span>{describe(e, players)}</span>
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
  players: GamePlayer[]
  capGrid: (teamId: string, onPick: (gp: GamePlayer) => void, selected?: string | null, exclude?: string | null) => React.ReactNode
  opponentOf: (teamId: string) => string
  goalieOf: (teamId: string) => string | null
  onChange: (patch: Partial<LocalEvent>) => void
  onClose: () => void
}) {
  const { event: e, players, capGrid, opponentOf, goalieOf, onChange, onClose } = props
  const a = actionFor(e.type)
  if (!a || !e.team_id) return null
  const opp = opponentOf(e.team_id)
  const blocked = e.type === 'tiro_fallado' && e.details.result === 'bloqueado'
  const otherPrompt = blocked ? '¿Quién lo bloqueó?' : a.otherPrompt

  return (
    <div className="panel detail">
      <div className="row between">
        <h3>{describe(e, players)}</h3>
        <button onClick={onClose}>Listo</button>
      </div>
      <p className="muted">Todo es opcional. Puedes completarlo ahora o después tocando la jugada en la lista.</p>

      {a.options && (
        <div className="chips">
          <span>{a.options.label}:</span>
          {a.options.values.map((v) => (
            <button
              key={v.value}
              className={e.details[a.options!.key] === v.value ? 'on' : ''}
              onClick={() => {
                const patch: Partial<LocalEvent> = { details: { [a.options!.key]: v.value } }
                // Tiro atajado: el "otro lado" es el portero contrario
                if (e.type === 'tiro_fallado') {
                  patch.other_player_id = v.value === 'atajado' ? goalieOf(opp) : null
                }
                onChange(patch)
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      {a.assist && (
        <>
          <h4>Asistencia (compañero)</h4>
          {capGrid(e.team_id, (gp) => onChange({ details: { assist_player_id: gp.player_id } }), e.details.assist_player_id as string, e.player_id)}
          {Boolean(e.details.assist_player_id) && (
            <button className="link" onClick={() => onChange({ details: { assist_player_id: null } })}>Sin asistencia</button>
          )}
        </>
      )}

      {otherPrompt && (e.type !== 'tiro_fallado' || blocked) && (
        <>
          <h4>{otherPrompt}</h4>
          {capGrid(opp, (gp) => onChange({ other_player_id: gp.player_id }), e.other_player_id)}
        </>
      )}
    </div>
  )
}
