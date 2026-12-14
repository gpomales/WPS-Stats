import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useTable } from '../../lib/useTable'
import type { Season } from '../../lib/types'

export default function Seasons() {
  const { rows, error, reload } = useTable<Season>('seasons', 'name', false)
  const [name, setName] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('seasons').insert({ name: name.trim(), is_active: rows.length === 0 })
    if (error) return setSaveError(error.message)
    setName('')
    reload()
  }

  // Solo una temporada activa a la vez
  async function activate(id: string) {
    await supabase.from('seasons').update({ is_active: false }).neq('id', id)
    await supabase.from('seasons').update({ is_active: true }).eq('id', id)
    reload()
  }

  return (
    <>
      <h1>Temporadas</h1>
      <form onSubmit={create} className="row card">
        <input placeholder="Nombre (ej. 2027)" value={name} onChange={(e) => setName(e.target.value)} required />
        <button type="submit">Crear temporada</button>
        {saveError && <span className="error">{saveError}</span>}
      </form>
      {error && <p className="error">{error}</p>}
      <ul>
        {rows.map((s) => (
          <li key={s.id}>
            <strong>{s.name}</strong>{' '}
            {s.is_active ? <span className="tag">Activa</span> : (
              <button className="link" onClick={() => activate(s.id)}>Hacer activa</button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
