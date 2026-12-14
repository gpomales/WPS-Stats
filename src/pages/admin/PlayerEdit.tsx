import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../../lib/supabase'
import { POSITIONS, type Player, type Roster, type Season, type Team } from '../../lib/types'

type RosterRow = Roster & { teams: Pick<Team, 'name'>; seasons: Pick<Season, 'name'> }

export default function PlayerEdit() {
  const { id } = useParams()
  const [player, setPlayer] = useState<Player | null>(null)
  const [history, setHistory] = useState<RosterRow[]>([])
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('players').select('*').eq('id', id!).single().then(({ data }) => setPlayer(data))
    supabase
      .from('rosters')
      .select('*, teams(name), seasons(name)')
      .eq('player_id', id!)
      .order('joined_on', { ascending: false })
      .then(({ data }) => setHistory((data ?? []) as RosterRow[]))
  }, [id])

  if (!player) return <p>Cargando…</p>

  const set = <K extends keyof Player>(key: K, value: Player[K]) =>
    setPlayer({ ...player, [key]: value })
  const text = (key: keyof Player) => ({
    value: (player[key] as string | null) ?? '',
    onChange: (e: { target: { value: string } }) => set(key, (e.target.value || null) as never),
  })

  async function save(e: FormEvent) {
    e.preventDefault()
    const { id: _id, ...fields } = player!
    const { error } = await supabase.from('players').update(fields).eq('id', _id)
    setMessage(error ? `Error: ${error.message}` : 'Guardado ✔')
  }

  return (
    <>
      <p>
        <Link to="/admin/jugadores">← Jugadores</Link>
      </p>
      <h1>
        {player.first_name} {player.last_name}
      </h1>

      <form onSubmit={save} className="grid">
        <label>Nombre<input {...text('first_name')} required /></label>
        <label>Apellido<input {...text('last_name')} required /></label>
        <label>Apodo<input {...text('nickname')} /></label>
        <label>Fecha de nacimiento<input type="date" {...text('birth_date')} /></label>
        <label>País (código, ej. PR)<input {...text('country')} maxLength={3} /></label>
        <label>
          Posición
          <select {...text('position')}>
            <option value="">—</option>
            {POSITIONS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </label>
        <label>
          Mano
          <select {...text('hand')}>
            <option value="">—</option>
            <option value="derecha">Derecha</option>
            <option value="izquierda">Izquierda</option>
          </select>
        </label>
        <div className="height">
          <span>Estatura</span>
          <div className="row">
            <input
              type="number"
              min={4}
              max={7}
              placeholder="pies"
              value={player.height_in ? Math.floor(player.height_in / 12) : ''}
              onChange={(e) => {
                const ft = Number(e.target.value) || 0
                const inch = (player.height_in ?? 0) % 12
                set('height_in', ft ? ft * 12 + inch : null)
              }}
            />
            <span>pies</span>
            <input
              type="number"
              min={0}
              max={11}
              placeholder="pulg."
              value={player.height_in ? player.height_in % 12 : ''}
              onChange={(e) => {
                const ft = Math.floor((player.height_in ?? 0) / 12)
                const inch = Math.min(11, Math.max(0, Number(e.target.value) || 0))
                set('height_in', ft ? ft * 12 + inch : null)
              }}
            />
            <span>pulg.</span>
          </div>
        </div>
        <label>Foto (URL)<input {...text('photo_url')} /></label>
        <label>Instagram<input {...text('instagram')} /></label>
        <label className="check">
          <input type="checkbox" checked={player.is_import} onChange={(e) => set('is_import', e.target.checked)} />
          Refuerzo extranjero
        </label>
        <label className="full">Bio<textarea rows={4} {...text('bio')} /></label>
        <div className="full row">
          <button type="submit">Guardar</button>
          {message && <span>{message}</span>}
        </div>
      </form>

      <h2>Historial de equipos</h2>
      {history.length === 0 && <p className="muted">No está en ningún roster todavía. Añádelo desde Equipos.</p>}
      <ul>
        {history.map((r) => (
          <li key={r.id}>
            {r.seasons?.name} · {r.teams?.name} · gorro #{r.cap_number ?? '—'} · desde {r.joined_on}
            {r.left_on ? ` hasta ${r.left_on}` : ' (actual)'}
          </li>
        ))}
      </ul>
    </>
  )
}
