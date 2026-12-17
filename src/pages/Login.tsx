import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'

// Entrar, o crear cuenta (para oficiales que el admin ya invitó por correo).
export default function Login() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'entrar' | 'crear'>('entrar')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setBusy(true)
    if (mode === 'crear') {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { emailRedirectTo: `${window.location.origin}/login` },
      })
      setBusy(false)
      if (error) {
        const msg = error.message.toLowerCase()
        return setError(
          msg.includes('already registered')
            ? 'Ya existe una cuenta con ese correo. Usa "Entrar".'
            : msg.includes('password')
              ? 'La contraseña debe tener al menos 6 caracteres.'
              : `No se pudo crear la cuenta: ${error.message}`,
        )
      }
      // Si Supabase pide confirmar el correo, no hay sesión todavía.
      if (!data.session) {
        setMode('entrar')
        return setInfo('Cuenta creada. Revisa tu correo y confirma la cuenta; luego entra aquí.')
      }
      return navigate('/admin')
    }

    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) {
      // Traducimos los errores más comunes; si no, mostramos el original.
      const msg = error.message.toLowerCase()
      setError(
        msg.includes('invalid login credentials')
          ? 'Correo o contraseña incorrectos'
          : msg.includes('email not confirmed')
            ? 'Tu correo no está confirmado. Busca el correo de confirmación en tu buzón (o en spam).'
            : `No se pudo entrar: ${error.message}`,
      )
    }
    else navigate('/admin')
  }

  return (
    <main className="container narrow">
      <h1>{mode === 'entrar' ? 'Entrar' : 'Crear cuenta'}</h1>
      <p className="muted">
        {mode === 'entrar'
          ? 'Solo para el personal de la liga y oficiales de mesa.'
          : 'Para oficiales invitados: usa el mismo correo con el que te invitó el administrador.'}
      </p>
      <form onSubmit={submit} className="stack">
        <label>
          Correo
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Contraseña
          <input
            type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
            minLength={mode === 'crear' ? 6 : undefined}
            autoComplete={mode === 'crear' ? 'new-password' : 'current-password'}
          />
        </label>
        {error && <p className="error">{error}</p>}
        {info && <p>{info}</p>}
        <button type="submit" disabled={busy}>{mode === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
      </form>
      <p>
        {mode === 'entrar' ? (
          <button className="link" onClick={() => { setMode('crear'); setError(null); setInfo(null) }}>¿Te invitaron como oficial? Crea tu cuenta</button>
        ) : (
          <button className="link" onClick={() => { setMode('entrar'); setError(null); setInfo(null) }}>Ya tengo cuenta: entrar</button>
        )}
      </p>
    </main>
  )
}
