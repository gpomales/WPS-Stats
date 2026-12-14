import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { supabase } from '../../lib/supabase'
import { useTable } from '../../lib/useTable'
import type { Team } from '../../lib/types'

export default function Teams() {
  const { rows, error, reload } = useTable<Team>('teams', 'name')
  const [name, setName] = useState('')
  const [short, setShort] = useState('')
  const [town, setTown] = useState('')
  const [color, setColor] = useState('#0b4f8a')
  const [saveError, setSaveError] = useState<string | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase
      .from('teams')
      .insert({ name: name.trim(), short_name: short.trim().toUpperCase(), town: town.trim() || null, primary_color: color })
    if (error) return setSaveError(error.message)
    setName('')
    setShort('')
    setTown('')
    setSaveError(null)
    reload()
  }

  return (
    <>
      <h1>Equipos</h1>
      <form onSubmit={create} className="row card">
        <input placeholder="Nombre del equipo" value={name} onChange={(e) => setName(e.target.value)} required />
        <input placeholder="Abrev. (ej. TIB)" value={short} onChange={(e) => setShort(e.target.value)} maxLength={4} required />
        <input placeholder="Pueblo" value={town} onChange={(e) => setTown(e.target.value)} />
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} title="Color principal" />
        <button type="submit">Crear equipo</button>
        {saveError && <span className="error">{saveError}</span>}
      </form>
      {error && <p className="error">{error}</p>}
      <ul className="cards">
        {rows.map((t) => (
          <li key={t.id} className="card" style={{ borderLeft: `6px solid ${t.primary_color ?? '#999'}` }}>
            <strong>{t.name}</strong> <span className="muted">{t.short_name}{t.town ? ` · ${t.town}` : ''}</span>
            <Link to={`/admin/equipos/${t.id}`}>Editar y roster →</Link>
          </li>
        ))}
      </ul>
    </>
  )
}
