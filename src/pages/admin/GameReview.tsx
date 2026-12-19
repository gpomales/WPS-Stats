import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import { STATUS_LABELS, type Game, type Team } from '../../lib/types'
import type { EventType, GamePlayer, LocalEvent } from '../../mesa/db'
import {
  ACTIONS, SHOOTOUT, actionFor, applyCapChanges, describe, formatClock, goalsOf, isShootout,
  missingDetails, periodShort, shootoutGoalsOf,
} from '../../mesa/actions'
import StatsBox from '../mesa/StatsBox'
import '../../mesa/mesa.css'

// Tipos que se pueden corregir o añadir a mano desde aquí
const EDITABLE: { value: EventType; label: string }[] = [
  ...ACTIONS.map((a) => ({ value: a.type, label: a.label })),
  { value: 'tiempo_muerto', label: 'Tiempo pedido' },
]
const isEditable = (e: LocalEvent) => EDITABLE.some((x) => x.value === e.type) && !(e.type === 'perdida' && !e.player_id && e.team_id)

// Lo que se edita de una jugada
interface Draft {
  id: string | null // null = jugada nueva
  period: number
  clock: string // "m:ss" o vacío
  type: EventType
  team_id: string
  player_id: string
  other_player_id: string
  option: string
  assist: string
}

const toSeconds = (s: string) => {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})$/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

// Revisar un juego terminado contra la planilla en papel, corregirlo y validarlo.
export default function GameReview() {
  const { id } = useParams()
  const { session } = useSession()
  const [game, setGame] = useState<Game | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [roster, setRoster] = useState<GamePlayer[]>([])
  const [all, setAll] = useState<LocalEvent[]>([])
  const [showDeleted, setShowDeleted] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const loadEvents = useCallback(async () => {
    const { data } = await supabase.from('events').select('*').eq('game_id', id!).order('recorded_at')
    setAll((data ?? []) as LocalEvent[])
  }, [id])

  const loadGame = useCallback(async () => {
    const { data } = await supabase.from('games').select('*').eq('id', id!).single<Game>()
    setGame(data)
    return data
  }, [id])

  useEffect(() => {
    void (async () => {
      const g = await loadGame()
      if (!g) return
      const [{ data: t }, { data: gp }] = await Promise.all([
        supabase.from('teams').select('*').in('id', [g.home_team_id, g.away_team_id]),
        supabase.from('game_players').select('team_id, player_id, cap_number, is_starter, player:players(*)').eq('game_id', id!),
      ])
      setTeams((t ?? []) as Team[])
      setRoster(((gp ?? []) as unknown as GamePlayer[]).sort((a, b) => a.cap_number - b.cap_number))
      await loadEvents()
    })()
    const channel = supabase
      .channel(`revisar-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `game_id=eq.${id}` }, () => void loadEvents())
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id, loadEvents, loadGame])

  const home = teams.find((t) => t.id === game?.home_team_id)
  const away = teams.find((t) => t.id === game?.away_team_id)
  if (!game || !home || !away) return <p>Cargando…</p>

  const live = all.filter((e) => !e.deleted_at)
  const players = applyCapChanges(roster, live)
  const teamName = (tid: string | null) => (tid === home.id ? home.short_name : tid === away.id ? away.short_name : '')
  const of = (tid: string) => players.filter((p) => p.team_id === tid)
  const rivalOf = (tid: string) => (tid === home.id ? away.id : home.id)
  const incomplete = live.filter((e) => missingDetails(e).length > 0)
  const shootout = live.some(isShootout)

  // Orden de revisión: por cuarto y luego por hora en que se marcó
  const rows = (showDeleted ? all : live)
    .filter((e) => e.type !== 'cambio' || typeof e.details.gorro === 'number')
    .sort((a, b) => a.period - b.period || a.recorded_at.localeCompare(b.recorded_at))

  // Faltas personales: el 3.º = fuera del juego. Avisamos si alguien tiene más.
  const fouls = new Map<string, number>()
  for (const e of live) {
    if ((e.type === 'expulsion' || e.type === 'penal') && e.player_id && !isShootout(e)) fouls.set(e.player_id, (fouls.get(e.player_id) ?? 0) + 1)
  }
  const tooMany = players.filter((p) => (fouls.get(p.player_id) ?? 0) > 3)

  function edit(e: LocalEvent) {
    const a = actionFor(e.type)
    setDraft({
      id: e.id,
      period: e.period,
      clock: formatClock(e.clock_seconds) ?? '',
      type: e.type,
      team_id: e.team_id ?? home!.id,
      player_id: e.player_id ?? '',
      other_player_id: e.other_player_id ?? '',
      option: a?.options ? String(e.details[a.options.key] ?? '') : '',
      assist: String(e.details.assist_player_id ?? ''),
    })
  }

  function addNew() {
    const last = live.filter((e) => e.type === 'inicio_cuarto').map((e) => e.period)
    setDraft({
      id: null, period: last.length ? Math.max(...last) : 1, clock: '', type: 'gol', team_id: home!.id,
      player_id: '', other_player_id: '', option: '', assist: '',
    })
  }

  async function save() {
    if (!draft) return
    const a = actionFor(draft.type)
    const existing = all.find((e) => e.id === draft.id)
    const details: Record<string, unknown> = { ...existing?.details }
    if (a?.options) {
      if (draft.option) details[a.options.key] = draft.option
      else delete details[a.options.key]
    }
    if (draft.type === 'gol' && draft.assist) details.assist_player_id = draft.assist
    else delete details.assist_player_id
    if (draft.clock && toSeconds(draft.clock) == null) return setMessage('El tiempo va como minutos:segundos, ej. 5:32')

    const row = {
      period: draft.period,
      clock_seconds: draft.clock ? toSeconds(draft.clock) : null,
      type: draft.type,
      team_id: draft.team_id,
      player_id: draft.type === 'tiempo_muerto' ? null : draft.player_id || null,
      other_player_id: a?.otherPrompt || draft.type === 'tiro_fallado' ? draft.other_player_id || null : null,
      details,
    }
    let error
    if (existing) {
      ;({ error } = await supabase.from('events').update(row).eq('id', existing.id))
    } else {
      // Jugada nueva: va al final del cuarto escogido
      const inPeriod = live.filter((e) => e.period === draft.period && e.type !== 'fin_cuarto')
      const after = inPeriod.length ? new Date(inPeriod[inPeriod.length - 1].recorded_at).getTime() + 1000 : Date.now()
      ;({ error } = await supabase.from('events').insert({
        ...row, id: crypto.randomUUID(), game_id: game!.id, device_id: 'admin', recorded_at: new Date(after).toISOString(),
      }))
    }
    if (error) return setMessage(`Error: ${error.message}`)
    setMessage(existing ? 'Jugada corregida ✔' : 'Jugada añadida ✔')
    setDraft(null)
    void loadEvents()
  }

  async function setDeleted(e: LocalEvent, deleted: boolean) {
    const { error } = await supabase.from('events').update({ deleted_at: deleted ? new Date().toISOString() : null }).eq('id', e.id)
    setMessage(error ? `Error: ${error.message}` : deleted ? 'Jugada borrada ✔ (puedes restaurarla)' : 'Jugada restaurada ✔')
    void loadEvents()
  }

  async function validate(ok: boolean) {
    if (ok && incomplete.length && !confirm(`Hay ${incomplete.length} jugada(s) incompleta(s). ¿Validar de todas formas?`)) return
    const { error } = await supabase.from('games').update(
      ok
        ? { status: 'validado', validated_at: new Date().toISOString(), validated_by: session?.user.id ?? null }
        : { status: 'final', validated_at: null, validated_by: null },
    ).eq('id', game!.id)
    setMessage(error ? `Error: ${error.message}` : ok ? 'Juego validado ✔. La web pública lo muestra como "Stats oficiales".' : 'Validación quitada.')
    void loadGame()
  }

  const a = draft ? actionFor(draft.type) : undefined
  const playerOptions = (tid: string) => of(tid).map((p) => (
    <option key={p.player_id} value={p.player_id}>#{p.cap_number} {p.player.first_name} {p.player.last_name}</option>
  ))

  const editor = draft && (
    <div className="card review-editor">
      <h3>{draft.id ? 'Corregir jugada' : 'Añadir jugada'}</h3>
      <div className="grid">
        <label>Período
          <select value={draft.period} onChange={(e) => setDraft({ ...draft, period: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((p) => <option key={p} value={p}>Cuarto {p}</option>)}
            <option value={SHOOTOUT}>Ronda de penales</option>
          </select>
        </label>
        <label>Tiempo (opcional)<input value={draft.clock} placeholder="5:32" onChange={(e) => setDraft({ ...draft, clock: e.target.value })} /></label>
        <label>Jugada
          <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as EventType, option: '', other_player_id: '' })}>
            {EDITABLE.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label>Equipo
          <select value={draft.team_id} onChange={(e) => setDraft({ ...draft, team_id: e.target.value, player_id: '', other_player_id: '', assist: '' })}>
            <option value={home.id}>{home.name} (blanco)</option>
            <option value={away.id}>{away.name} (oscuro)</option>
          </select>
        </label>
        {draft.type !== 'tiempo_muerto' && (
          <label>{a?.playerPrompt ?? 'Jugador'}
            <select value={draft.player_id} onChange={(e) => setDraft({ ...draft, player_id: e.target.value })}>
              <option value="">—</option>
              {playerOptions(draft.team_id)}
            </select>
          </label>
        )}
        {a?.options && (
          <label>{a.options.label}
            <select value={draft.option} onChange={(e) => setDraft({ ...draft, option: e.target.value })}>
              <option value="">—</option>
              {a.options.values.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </label>
        )}
        {draft.type === 'gol' && (
          <label>Asistencia
            <select value={draft.assist} onChange={(e) => setDraft({ ...draft, assist: e.target.value })}>
              <option value="">—</option>
              {playerOptions(draft.team_id)}
            </select>
          </label>
        )}
        {(a?.otherPrompt || draft.type === 'tiro_fallado') && (
          <label>{a?.otherPrompt ?? (draft.option === 'bloqueado' ? '¿Quién bloqueó?' : 'Portero (opcional)')}
            <select value={draft.other_player_id} onChange={(e) => setDraft({ ...draft, other_player_id: e.target.value })}>
              <option value="">—</option>
              {playerOptions(rivalOf(draft.team_id))}
            </select>
          </label>
        )}
      </div>
      <div className="row">
        <button onClick={save}>Guardar</button>
        <button className="link" onClick={() => setDraft(null)}>Cancelar</button>
      </div>
    </div>
  )

  return (
    <>
      <p className="row between">
        <Link to="/admin/juegos">← Juegos</Link>
        <span className="row">
          <Link to={`/admin/juegos/${game.id}/instagram`}>Imágenes para Instagram</Link>
          <a href={`/juego/${game.id}/planilla`} target="_blank" rel="noreferrer">Planilla (PDF)</a>
          <a href={`/juego/${game.id}`} target="_blank" rel="noreferrer">Página pública</a>
        </span>
      </p>
      <h1>Revisar juego{game.game_number ? ` #${game.game_number}` : ''}</h1>
      <div className="card review-head">
        <div className="matchup">
          {home.name} <b>{goalsOf(live, home.id)} – {goalsOf(live, away.id)}</b> {away.name}
          {shootout && <span className="muted"> (penales {shootoutGoalsOf(live, home.id)}–{shootoutGoalsOf(live, away.id)})</span>}
        </div>
        <div className="row">
          <span className={`tag ${game.status === 'validado' ? 'ok' : ''}`}>{STATUS_LABELS[game.status]}</span>
          {game.validated_at && <span className="muted">el {new Date(game.validated_at).toLocaleString('es-PR')}</span>}
        </div>
        <ol className="muted review-steps">
          <li>Compara con la planilla en papel: goles, expulsiones, penales y tiempos pedidos por jugador y por cuarto.</li>
          <li>Corrige, borra o añade jugadas abajo. Todo se refleja al momento en la web pública.</li>
          <li>Cuando cuadre, marca el juego como validado.</li>
        </ol>
        <div className="row">
          {game.status === 'validado' ? (
            <button className="secondary" onClick={() => validate(false)}>Quitar validación</button>
          ) : (
            <button onClick={() => validate(true)} disabled={game.status === 'programado'}>✔ Marcar como validado</button>
          )}
          {game.status === 'en_vivo' && <span className="muted">El juego sigue en vivo; valídalo cuando la mesa lo termine.</span>}
          {message && <span>{message}</span>}
        </div>
      </div>

      {(incomplete.length > 0 || tooMany.length > 0) && (
        <div className="card review-warn">
          {incomplete.length > 0 && <p>⚠ {incomplete.length} jugada(s) incompleta(s): están marcadas abajo.</p>}
          {tooMany.map((p) => (
            <p key={p.player_id}>⚠ #{p.cap_number} {p.player.last_name} tiene {fouls.get(p.player_id)} faltas personales (el máximo es 3).</p>
          ))}
        </div>
      )}

      <div className="review-grid">
        <section>
          <div className="row between">
            <h2>Jugadas ({live.length})</h2>
            <span className="row">
              <label className="check"><input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> Ver borradas</label>
              <button onClick={addNew}>+ Añadir jugada</button>
            </span>
          </div>
          {draft && !draft.id && editor}
          <table className="review-table">
            <thead><tr><th>Per.</th><th>Tiempo</th><th>Eq.</th><th>Jugada</th><th></th></tr></thead>
            <tbody>
              {rows.map((e) => {
                const missing = e.deleted_at ? [] : missingDetails(e)
                return [
                  <tr key={e.id} className={e.deleted_at ? 'deleted' : missing.length ? 'incomplete' : ''}>
                    <td>{periodShort(e.period)}</td>
                    <td>{formatClock(e.clock_seconds) ?? ''}</td>
                    <td>{teamName(e.team_id)}</td>
                    <td>
                      {describe(e, players, teamName)}
                      {missing.length > 0 && <small className="warn"> · falta: {missing.join(', ')}</small>}
                    </td>
                    <td className="actions"><span>
                      {e.deleted_at ? (
                        <button className="link" onClick={() => setDeleted(e, false)}>Restaurar</button>
                      ) : (
                        <>
                          {isEditable(e) && <button className="link" onClick={() => edit(e)}>Editar</button>}
                          <button className="link" onClick={() => setDeleted(e, true)}>Borrar</button>
                        </>
                      )}
                    </span></td>
                  </tr>,
                  draft?.id === e.id && <tr key={`${e.id}-edit`}><td colSpan={5}>{editor}</td></tr>,
                ]
              })}
            </tbody>
          </table>
        </section>
        <aside>
          <StatsBox events={live} players={players} home={home} away={away} />
        </aside>
      </div>
    </>
  )
}
