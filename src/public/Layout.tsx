import { Link, NavLink, Outlet } from 'react-router'
import { LEAGUE } from './brand'
import type { Team } from '../lib/types'
import './public.css'

export default function PublicLayout() {
  return (
    <div className="pub">
      <header className="pub-header">
        <div className="in">
          <Link to="/" className="pub-brand">
            {LEAGUE.logo ? <img src={LEAGUE.logo} alt="" /> : <span className="mark">{LEAGUE.short}</span>}
            {LEAGUE.name}
          </Link>
          <nav className="pub-nav" aria-label="Principal">
            <NavLink to="/" end>Resultados</NavLink>
            <NavLink to="/equipos">Equipos</NavLink>
            <NavLink to="/jugadores">Jugadores</NavLink>
            <NavLink to="/lideres">Líderes</NavLink>
          </nav>
        </div>
      </header>
      <main className="pub-main">
        <Outlet />
      </main>
    </div>
  )
}

// Logo del equipo, o sus siglas sobre su color si no tiene logo.
export function TeamLogo({ team, size = '' }: { team: Team | undefined; size?: '' | 'sm' | 'lg' }) {
  if (!team) return <span className={`pub-logo ${size}`} />
  return (
    <span className={`pub-logo ${size}`} style={{ background: team.primary_color ?? undefined }}>
      {team.logo_url ? <img src={team.logo_url} alt="" /> : team.short_name}
    </span>
  )
}
