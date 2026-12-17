import { useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../../lib/supabase'
import { POSITIONS, playerName, type Team } from '../../lib/types'
import { activeSeason, rows, useLoad } from '../../public/data'
import { PageBanner, TeamLogo } from '../../public/Layout'
import { PHOTOS } from '../../public/brand'
import { playersWithTeams } from './shared'

export function TeamsList() {
  const teams = useLoad(() => rows<Team>(supabase.from('teams').select('*').order('name')), [])
  return (
    <section className="pub-sec">
      <PageBanner photo={PHOTOS.equipos} title="Equipos" />
      <ul className="pub-list">
        {(teams ?? []).map((t) => (
          <li key={t.id}>
            <Link to={`/equipo/${t.id}`} className="pub-card"><TeamLogo team={t} /><span><b>{t.name}</b><br /><span className="pub-muted">{t.town ?? ''}</span></span></Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function PlayersList() {
  const [q, setQ] = useState('')
  const data = useLoad(async () => playersWithTeams((await activeSeason())?.id), [])
  if (!data) return <p>Cargando…</p>
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const list = data.players
    .map((p) => ({ p, ...data.teamOf(p.id) }))
    .filter((x) => x.team)
    .filter((x) => norm(`${playerName(x.p)} ${x.team?.name}`).includes(norm(q)))
  return (
    <section className="pub-sec">
      <PageBanner photo={PHOTOS.jugadores} title="Jugadores" />
      <div className="pub-sec-head">
        <input className="pub-search" type="search" placeholder="Buscar por nombre o equipo" aria-label="Buscar jugador" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul className="pub-list">
        {list.map(({ p, team, cap }) => (
          <li key={p.id}>
            <Link to={`/jugador/${p.id}`} className="pub-card">
              <TeamLogo team={team} size="sm" />
              <span><b>{p.first_name} {p.last_name}</b><br /><span className="pub-muted">{cap ? `#${cap} · ` : ''}{team?.short_name} · {POSITIONS.find((x) => x.value === p.position)?.label ?? ''}</span></span>
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="pub-muted">No hay jugadores que coincidan.</p>}
    </section>
  )
}
