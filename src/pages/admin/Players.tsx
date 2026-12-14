import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../../lib/supabase'
import { useTable } from '../../lib/useTable'
import { POSITIONS, playerName, type Player } from '../../lib/types'

export default function Players() {
  const navigate = useNavigate()
  const { rows, error, reload } = useTable<Player>('players', 'last_name')
  const [filter, setFilter] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    const { data, error } = await supabase
      .from('players')
      .insert({ first_name: first.trim(), last_name: last.trim() })
      .select()
      .single()
    if (error) return setSaveError(error.message)
    setFirst('')
    setLast('')
    await reload()
    navigate(`/admin/jugadores/${data.id}`) // seguir a completar el perfil
  }

  const visible = rows.filter((p) =>
    playerName(p).toLowerCase().includes(filter.toLowerCase()),
  )

  return (
    <>
      <h1>Jugadores</h1>

      <form onSubmit={create} className="row card">
        <input placeholder="Nombre" value={first} onChange={(e) => setFirst(e.target.value)} required />
        <input placeholder="Apellido" value={last} onChange={(e) => setLast(e.target.value)} required />
        <button type="submit">Crear jugador</button>
        {saveError && <span className="error">{saveError}</span>}
      </form>

      <input
        className="search"
        placeholder="Buscar jugador…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {error && <p className="error">{error}</p>}

      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Posición</th>
            <th>País</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {visible.map((p) => (
            <tr key={p.id}>
              <td>
                {playerName(p)} {p.is_import && <span className="tag">Refuerzo</span>}
              </td>
              <td>{POSITIONS.find((x) => x.value === p.position)?.label ?? '—'}</td>
              <td>{p.country ?? '—'}</td>
              <td>
                <Link to={`/admin/jugadores/${p.id}`}>Editar</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
