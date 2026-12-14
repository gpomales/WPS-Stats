import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { Team } from '../../lib/types'

// Formulario para editar los datos de un equipo.
export default function TeamInfoForm({ team, onSaved }: { team: Team; onSaved: () => void }) {
  const [draft, setDraft] = useState<Team>(team)
  const [message, setMessage] = useState<string | null>(null)

  const field = (key: keyof Team) => ({
    value: (draft[key] as string | null) ?? '',
    onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value || null }),
  })

  async function save(e: FormEvent) {
    e.preventDefault()
    const { id, ...fields } = draft
    fields.short_name = fields.short_name.toUpperCase()
    const { error } = await supabase.from('teams').update(fields).eq('id', id)
    setMessage(error ? `Error: ${error.message}` : 'Guardado ✔')
    if (!error) onSaved()
  }

  return (
    <form onSubmit={save} className="grid card">
      <label>Nombre<input {...field('name')} required /></label>
      <label>Abreviatura<input {...field('short_name')} maxLength={4} required /></label>
      <label>Pueblo<input {...field('town')} placeholder="ej. Guaynabo" /></label>
      <label>Piscina local<input {...field('home_pool')} /></label>
      <label>
        Color principal
        <input type="color" value={draft.primary_color ?? '#0b4f8a'} onChange={(e) => setDraft({ ...draft, primary_color: e.target.value })} />
      </label>
      <label>
        Color secundario
        <input type="color" value={draft.secondary_color ?? '#ffffff'} onChange={(e) => setDraft({ ...draft, secondary_color: e.target.value })} />
      </label>
      <label className="full">Logo (URL de la imagen)<input {...field('logo_url')} /></label>
      <div className="full row">
        <button type="submit">Guardar equipo</button>
        {message && <span>{message}</span>}
      </div>
    </form>
  )
}
