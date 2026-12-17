import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import type { StaffRole } from '../../lib/useStaff'

interface Member { user_id: string; email: string; name: string | null; role: StaffRole; created_at: string }
interface Invite { email: string; name: string | null; role: StaffRole; created_at: string }

const ROLE_LABELS: Record<StaffRole, string> = {
  admin: 'Administrador (todo)',
  oficial: 'Oficial de mesa (solo la mesa)',
}

// Personal de la liga: invitar oficiales, cambiar roles y quitar acceso.
export default function Staff() {
  const { session } = useSession()
  const [members, setMembers] = useState<Member[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StaffRole>('oficial')
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [m, i] = await Promise.all([
      supabase.rpc('admin_list_staff'),
      supabase.from('staff_invites').select('*').order('created_at'),
    ])
    if (m.error) setMessage(`Error: ${m.error.message}`)
    setMembers((m.data ?? []) as Member[])
    setInvites((i.data ?? []) as Invite[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function invite(e: FormEvent) {
    e.preventDefault()
    const clean = email.trim().toLowerCase()
    if (members.some((m) => m.email.toLowerCase() === clean)) return setMessage('Esa persona ya es parte del personal.')
    const { error } = await supabase.from('staff_invites').upsert({ email: clean, name: name.trim() || null, role })
    if (error) return setMessage(`Error: ${error.message}`)
    setMessage(`Invitación guardada ✔. Dile a ${name.trim() || clean} que entre a ${window.location.origin}/login › "Crea tu cuenta" con ese correo.`)
    setName('')
    setEmail('')
    void load()
  }

  async function changeRole(m: Member, r: StaffRole) {
    const { error } = await supabase.from('staff').update({ role: r }).eq('user_id', m.user_id)
    setMessage(error ? `Error: ${error.message}` : `${m.name ?? m.email} ahora es ${ROLE_LABELS[r].split(' (')[0].toLowerCase()} ✔`)
    void load()
  }

  async function remove(m: Member) {
    if (!confirm(`¿Quitar el acceso de ${m.name ?? m.email}? Su cuenta queda, pero sin permisos.`)) return
    const { error } = await supabase.from('staff').delete().eq('user_id', m.user_id)
    setMessage(error ? `Error: ${error.message}` : 'Acceso quitado ✔')
    void load()
  }

  async function cancelInvite(i: Invite) {
    await supabase.from('staff_invites').delete().eq('email', i.email)
    void load()
  }

  const me = session?.user.id

  return (
    <>
      <h1>Personal</h1>
      <p className="muted">
        Invita a los oficiales de mesa con su correo. Ellos crean su propia cuenta (con su propia contraseña) en la página
        de entrar, y el sistema les da acceso automáticamente. Los oficiales solo ven la mesa; los administradores ven todo.
      </p>

      <form onSubmit={invite} className="grid card">
        <label>Nombre<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. María Torres" /></label>
        <label>Correo<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>
          Rol
          <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <div className="full row">
          <button type="submit">Invitar</button>
          {message && <span>{message}</span>}
        </div>
      </form>

      {invites.length > 0 && (
        <>
          <h2>Invitaciones pendientes</h2>
          <p className="muted">Todavía no han creado su cuenta.</p>
          <table>
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th></th></tr></thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.email}>
                  <td>{i.name ?? '—'}</td>
                  <td>{i.email}</td>
                  <td>{ROLE_LABELS[i.role].split(' (')[0]}</td>
                  <td><button className="link" onClick={() => cancelInvite(i)}>Cancelar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>Con acceso</h2>
      <table>
        <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th></th></tr></thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.user_id}>
              <td>{m.name ?? '—'}{m.user_id === me && <span className="tag"> tú</span>}</td>
              <td>{m.email}</td>
              <td>
                {m.user_id === me ? ROLE_LABELS[m.role].split(' (')[0] : (
                  <select value={m.role} onChange={(e) => changeRole(m, e.target.value as StaffRole)}>
                    {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l.split(' (')[0]}</option>)}
                  </select>
                )}
              </td>
              <td>{m.user_id !== me && <button className="link" onClick={() => remove(m)}>Quitar acceso</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
