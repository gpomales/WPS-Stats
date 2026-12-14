import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      // Traducimos los errores más comunes; si no, mostramos el original.
      const msg = error.message.toLowerCase()
      setError(
        msg.includes('invalid login credentials')
          ? 'Correo o contraseña incorrectos'
          : msg.includes('email not confirmed')
            ? 'Tu correo no está confirmado. Confírmalo en Supabase > Authentication > Users.'
            : `No se pudo entrar: ${error.message}`,
      )
    }
    else navigate('/admin')
  }

  return (
    <main className="container narrow">
      <h1>Entrar</h1>
      <p className="muted">Solo para el personal de la liga y oficiales de mesa.</p>
      <form onSubmit={submit} className="stack">
        <label>
          Correo
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Contraseña
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit">Entrar</button>
      </form>
    </main>
  )
}
