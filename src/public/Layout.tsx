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
            <img src={LEAGUE.escudo} alt="" />
            <span>{LEAGUE.short}<small>{LEAGUE.name}</small></span>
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
      <footer className="pub-footer">
        <div className="in">
          <img src={LEAGUE.logoBlanco} alt={LEAGUE.fullName} />
          <span>{LEAGUE.fullName} · Puerto Rico<br />{LEAGUE.tagline}</span>
          <Link to="/admin" style={{ marginLeft: 'auto' }}>Administración</Link>
        </div>
      </footer>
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

// Banda con foto de acción para el encabezado de una página
export function PageBanner({ photo, title, sub, tag, children, size = 'slim' }: {
  photo: string; title?: string; sub?: string; tag?: string; children?: React.ReactNode; size?: 'slim' | 'home'
}) {
  return (
    <section className={`pub-banner ${size}`} style={{ backgroundImage: `url(${photo})` }}>
      <div className="in">
        {children}
        {(title || tag) && (
          <div>
            {tag && <span className="tag">{tag}</span>}
            {title && <h1>{title}</h1>}
            {sub && <p>{sub}</p>}
          </div>
        )}
      </div>
    </section>
  )
}
