import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../../lib/supabase'
import { STATUS_LABELS, type Game, type Team } from '../../lib/types'
import { db, type CachedGame } from '../../mesa/db'
import { loadGame } from '../../mesa/gameData'
import { useSyncStatus } from '../../mesa/useSyncStatus'
import '../../mesa/mesa.css'

interface Row {
  game: Game
  home: string
  away: string
  saved: boolean
}

// Lista de juegos para la mesa. Los juegos "guardados en este dispositivo"
// se pueden abrir sin internet.
export default function MesaHome() {
  const sync = useSyncStatus()
  const [rows, setRows] = useState<Row[]>([])
  const [message, setMessage] = useState<string | null>(null)

  async function load() {
    const d = await db
    const cached = await d.getAll('games')
    const savedIds = new Set(cached.map((c) => c.id))
    const fromCache = (c: CachedGame): Row => ({ game: c.game, home: c.home.name, away: c.away.name, saved: true })

    if (!navigator.onLine) return setRows(cached.map(fromCache))

    const { data: games } = await supabase
      .from('games')
      .select('*')
      .in('status', ['programado', 'en_vivo'])
      .order('scheduled_at', { ascending: true })
    const { data: teams } = await supabase.from('teams').select('id, name')
    const name = (id: string) => (teams as Pick<Team, 'id' | 'name'>[] | null)?.find((t) => t.id === id)?.name ?? '…'
    const online: Row[] = ((games ?? []) as Game[]).map((g) => ({
      game: g,
      home: name(g.home_team_id),
      away: name(g.away_team_id),
      saved: savedIds.has(g.id),
    }))
    // Juegos guardados que ya terminaron (por si quedaron jugadas por revisar)
    const extra = cached.filter((c) => !online.some((r) => r.game.id === c.id)).map(fromCache)
    setRows([...online, ...extra])
  }

  useEffect(() => {
    void load()
  }, [])

  async function save(gameId: string) {
    const g = await loadGame(gameId)
    setMessage(g ? 'Juego guardado en este dispositivo ✔. Ya lo puedes abrir sin internet.' : 'No se pudo guardar. ¿Hay internet?')
    void load()
  }

  return (
    <main className="container">
      <header className="row between">
        <h1>Mesa · Juegos</h1>
        <span className={`badge ${sync.online ? (sync.pending ? 'pending' : 'ok') : 'off'}`}>
          {sync.online ? (sync.pending ? `Enviando ${sync.pending}…` : 'Conectado') : `Sin señal · ${sync.pending} por enviar`}
        </span>
      </header>
      <p className="muted">
        Antes de ir a la piscina, aprieta <b>Guardar en este dispositivo</b> en los juegos del día, con internet. Así la mesa
        funciona aunque se caiga la señal.
      </p>
      {message && <p className="notice">{message}</p>}
      {rows.length === 0 && <p className="muted">No hay juegos programados.</p>}
      <ul className="games">
        {rows.map((r) => (
          <li key={r.game.id}>
            <span className="muted">
              {r.game.game_number ? `Juego #${r.game.game_number}` : 'Juego'} · {STATUS_LABELS[r.game.status]}
              {r.game.scheduled_at && ` · ${new Date(r.game.scheduled_at).toLocaleString('es-PR', { dateStyle: 'medium', timeStyle: 'short' })}`}
            </span>
            <span className="matchup">{r.home} vs {r.away}</span>
            <div className="row">
              <Link className="button" to={`/mesa/${r.game.id}`}>Abrir mesa</Link>
              {r.saved ? (
                <span className="tag">Guardado en este dispositivo</span>
              ) : (
                <button className="secondary" onClick={() => save(r.game.id)}>Guardar en este dispositivo</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p><Link to="/admin">Ir a administración</Link></p>
    </main>
  )
}
