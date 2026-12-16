import type { EventType, GamePlayer, LocalEvent } from './db'

// =====================================================================
// Botones de la mesa y qué pregunta cada uno después del jugador.
// =====================================================================

export type Role = 'todo' | 'tiros' | 'faltas'

export const ROLES: { value: Role; label: string }[] = [
  { value: 'tiros', label: 'Oficial 1 · Tiros' },
  { value: 'faltas', label: 'Oficial 2 · Faltas y posesión' },
  { value: 'todo', label: 'Todo' },
]

export interface ActionDef {
  type: EventType
  label: string
  roles: Role[]
  color: string
  // ¿A quién se elige primero?
  playerPrompt: string
  // Pregunta opcional sobre el otro lado (jugador del equipo contrario)
  otherPrompt?: string
  // Opciones de detalle (una sola selección)
  options?: { key: string; label: string; values: { value: string; label: string }[] }
  // ¿Se pregunta asistencia (compañero del mismo equipo)?
  assist?: boolean
}

export const SITUATIONS = [
  { value: 'igualdad', label: 'Igualdad' },
  { value: 'superioridad', label: 'Superioridad 6v5' },
  { value: 'contraataque', label: 'Contraataque' },
  { value: 'penal', label: 'Penal' },
  { value: 'inferioridad', label: 'Inferioridad' },
]

export const ACTIONS: ActionDef[] = [
  {
    type: 'gol', label: 'Gol', roles: ['tiros', 'todo'], color: '#1b8a3a',
    playerPrompt: '¿Quién anotó?', assist: true,
    options: { key: 'situation', label: 'Situación', values: SITUATIONS },
  },
  {
    type: 'tiro_fallado', label: 'Tiro fallado', roles: ['tiros', 'todo'], color: '#0b4f8a',
    playerPrompt: '¿Quién tiró?',
    options: {
      key: 'result', label: 'Resultado',
      values: [
        { value: 'atajado', label: 'Atajado' },
        { value: 'bloqueado', label: 'Bloqueado' },
        { value: 'afuera', label: 'Afuera' },
        { value: 'poste', label: 'Poste' },
      ],
    },
  },
  {
    type: 'expulsion', label: 'Expulsión', roles: ['faltas', 'todo'], color: '#c62828',
    playerPrompt: '¿A quién expulsaron?', otherPrompt: '¿Quién la provocó?',
  },
  {
    type: 'penal', label: 'Penal', roles: ['faltas', 'todo'], color: '#8e24aa',
    playerPrompt: '¿Quién cometió el penal?', otherPrompt: '¿Quién lo provocó?',
  },
  {
    type: 'robo', label: 'Robo', roles: ['faltas', 'todo'], color: '#00897b',
    playerPrompt: '¿Quién robó?', otherPrompt: '¿A quién se la robó?',
  },
  {
    type: 'perdida', label: 'Pérdida', roles: ['faltas', 'todo'], color: '#ef6c00',
    playerPrompt: '¿Quién perdió la bola?',
    options: {
      key: 'kind', label: 'Tipo',
      values: [
        { value: 'pase', label: 'Pase malo' },
        { value: 'falta_ofensiva', label: 'Falta ofensiva' },
        { value: 'otro', label: 'Otro' },
      ],
    },
  },
  {
    type: 'sprint', label: 'Sprint', roles: ['tiros', 'todo'], color: '#546e7a',
    playerPrompt: '¿Quién ganó el sprint?', otherPrompt: '¿Contra quién?',
  },
  {
    type: 'tarjeta', label: 'Tarjeta', roles: ['faltas', 'todo'], color: '#f9a825',
    playerPrompt: '¿A quién?',
    options: {
      key: 'card', label: 'Tipo',
      values: [
        { value: 'amarilla', label: 'Amarilla' },
        { value: 'roja', label: 'Roja' },
        { value: 'mala_conducta', label: 'Mala conducta' },
        { value: 'brutalidad', label: 'Brutalidad' },
      ],
    },
  },
]

export const actionFor = (type: EventType) => ACTIONS.find((a) => a.type === type)

// ¿Le falta algún detalle a la jugada? (para marcarla "incompleta")
export function missingDetails(e: LocalEvent): string[] {
  const a = actionFor(e.type)
  if (!a) return []
  const missing: string[] = []
  if (a.options && !e.details[a.options.key]) missing.push(a.options.label.toLowerCase())
  if (e.type === 'tiro_fallado' && e.details.result === 'bloqueado' && !e.other_player_id) missing.push('bloqueador')
  if (a.otherPrompt && e.type !== 'sprint' && !e.other_player_id) missing.push('otro jugador')
  return missing
}

// Jugadas que pueden llevar minuto y segundo del reloj oficial
export const TIMED: EventType[] = ['gol', 'expulsion', 'penal', 'tarjeta', 'tiempo_muerto']

export const periodName = (p: number) => (p <= 4 ? `cuarto ${p}` : 'tiempo extra')

// 332 -> "5:32"
export const formatClock = (s: number | null) =>
  s == null ? null : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// Texto corto de una jugada: "Gol #7 Ortiz (asist. #10) · Superioridad 6v5"
export function describe(e: LocalEvent, players: GamePlayer[], teamName: (id: string | null) => string = () => ''): string {
  const p = (id: unknown) => {
    const gp = players.find((x) => x.player_id === id)
    return gp ? `#${gp.cap_number} ${gp.player.last_name}` : '?'
  }
  const a = actionFor(e.type)
  if (e.type === 'tiempo_muerto') return `Tiempo pedido ${teamName(e.team_id)}`
  if (e.type === 'inicio_cuarto') return `Comienza el ${periodName(e.period)}`
  if (e.type === 'fin_cuarto') return `Termina el ${periodName(e.period)}`
  if (e.type === 'cambio' && e.details.portero) return `Portero activo ${teamName(e.team_id)}: ${p(e.player_id)}`
  if (e.type === 'perdida' && !e.player_id) return `Pérdida por posesión (30 s) ${teamName(e.team_id)}`
  if (e.type === 'sprint') return `Sprint ganado por ${p(e.player_id)}${e.other_player_id ? ` vs ${p(e.other_player_id)}` : ''}`
  const parts = [`${a?.label ?? e.type} ${p(e.player_id)}`]
  if (e.details.assist_player_id) parts.push(`(asist. ${p(e.details.assist_player_id)})`)
  if (e.other_player_id && e.type !== 'gol') {
    const word = { expulsion: 'provocó', penal: 'provocó', robo: 'a', sprint: 'vs', tiro_fallado: 'por', gol: 'a', perdida: 'provocó' }[e.type as string] ?? '·'
    parts.push(`${word} ${p(e.other_player_id)}`)
  }
  const opt = a?.options
  const val = opt ? opt.values.find((v) => v.value === e.details[opt.key])?.label : null
  if (val) parts.push(`· ${val}`)
  return parts.join(' ')
}
