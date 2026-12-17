import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router'
import { isConfigured, supabase } from './lib/supabase'
import { useSession } from './lib/useSession'
import Login from './pages/Login'
import PublicLayout from './public/Layout'
import PublicHome from './pages/public/PublicHome'
import PlayerPage from './pages/public/PlayerPage'
import TeamPage from './pages/public/TeamPage'
import Leaders from './pages/public/Leaders'
import { PlayersList, TeamsList } from './pages/public/Lists'
import Planilla from './pages/public/Planilla'
import Players from './pages/admin/Players'
import PlayerEdit from './pages/admin/PlayerEdit'
import Teams from './pages/admin/Teams'
import TeamDetail from './pages/admin/TeamDetail'
import Seasons from './pages/admin/Seasons'
import Games from './pages/admin/Games'
import MesaHome from './pages/mesa/MesaHome'
import MesaGame from './pages/mesa/MesaGame'
import GamePage from './pages/GamePage'

// Exige sesión iniciada (personal de la liga)
function RequireSession({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession()
  if (loading) return <p className="container">Cargando…</p>
  if (!session) return <Navigate to="/login" replace />
  return <>{children}</>
}

function AdminLayout() {
  const { session, loading } = useSession()
  if (loading) return <p className="container">Cargando…</p>
  if (!session) return <Navigate to="/login" replace />

  return (
    <>
      <header className="topbar">
        <strong>WPS-Stats · Administración</strong>
        <nav>
          <NavLink to="/admin/jugadores">Jugadores</NavLink>
          <NavLink to="/admin/equipos">Equipos</NavLink>
          <NavLink to="/admin/temporadas">Temporadas</NavLink>
          <NavLink to="/admin/juegos">Juegos</NavLink>
          <NavLink to="/mesa">Mesa</NavLink>
          <NavLink to="/">Web pública</NavLink>
        </nav>
        <button className="link" onClick={() => supabase.auth.signOut()}>
          Salir
        </button>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  )
}

export default function App() {
  if (!isConfigured) {
    return (
      <main className="container">
        <h1>Falta configurar Supabase</h1>
        <p>
          Copia <code>.env.example</code> a <code>.env.local</code> y llena{' '}
          <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>. Ver el README.
        </p>
      </main>
    )
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<PublicHome />} />
          <Route path="/juego/:id" element={<GamePage />} />
          <Route path="/equipos" element={<TeamsList />} />
          <Route path="/equipo/:id" element={<TeamPage />} />
          <Route path="/jugadores" element={<PlayersList />} />
          <Route path="/jugador/:id" element={<PlayerPage />} />
          <Route path="/lideres" element={<Leaders />} />
        </Route>
        <Route path="/juego/:id/planilla" element={<Planilla />} />
        <Route path="/login" element={<Login />} />
        <Route path="/mesa" element={<RequireSession><MesaHome /></RequireSession>} />
        <Route path="/mesa/:id" element={<RequireSession><MesaGame /></RequireSession>} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="jugadores" replace />} />
          <Route path="jugadores" element={<Players />} />
          <Route path="jugadores/:id" element={<PlayerEdit />} />
          <Route path="equipos" element={<Teams />} />
          <Route path="equipos/:id" element={<TeamDetail />} />
          <Route path="temporadas" element={<Seasons />} />
          <Route path="juegos" element={<Games />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
