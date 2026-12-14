-- =====================================================================
-- WPS-Stats: esquema inicial
--
-- Idea central: cada jugada es una fila en `events`. Todas las
-- estadísticas (goles, asistencias, expulsiones provocadas, etc.) se
-- calculan a partir de esos eventos con vistas SQL. Nada de totales
-- guardados a mano, así que corregir un error es editar o borrar una
-- jugada y todo se recalcula solo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Personal autorizado (administradores y oficiales de mesa)
-- Cualquier visitante puede LEER todo; solo el personal puede ESCRIBIR.
-- ---------------------------------------------------------------------
create type staff_role as enum ('admin', 'oficial');

create table staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       staff_role not null default 'oficial',
  name       text,
  created_at timestamptz not null default now()
);

-- ¿El usuario conectado es parte del personal? (usado por las reglas RLS)
create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid());
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------
-- Temporadas, equipos y jugadores
-- ---------------------------------------------------------------------
create table seasons (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,            -- ej. "2027"
  starts_on  date,
  ends_on    date,
  is_active  boolean not null default false,
  created_at timestamptz not null default now()
);

create table teams (
  id              uuid primary key default gen_random_uuid(),
  name            text not null unique,
  short_name      text not null unique,       -- abreviatura, ej. "SJN"
  logo_url        text,
  primary_color   text,                        -- hex, ej. "#0033A0"
  secondary_color text,
  home_pool       text,
  created_at      timestamptz not null default now()
);

create type hand as enum ('derecha', 'izquierda');
create type player_position as enum ('portero', 'boya', 'defensa_boya', 'ala', 'punto', 'utilidad');

create table players (
  id           uuid primary key default gen_random_uuid(),
  first_name   text not null,
  last_name    text not null,
  nickname     text,
  birth_date   date,
  country      text,                          -- código ISO, ej. "PR", "HU"
  position     player_position,
  hand         hand,
  height_cm    int check (height_cm between 120 and 230),
  photo_url    text,
  bio          text,
  instagram    text,
  is_import    boolean not null default false, -- refuerzo extranjero
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Qué jugador está en qué equipo, en qué temporada y desde/hasta cuándo.
-- Un cambio de equipo = cerrar la fila vieja (left_on) y abrir una nueva.
create table rosters (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references seasons (id) on delete cascade,
  team_id    uuid not null references teams (id) on delete cascade,
  player_id  uuid not null references players (id) on delete cascade,
  cap_number int check (cap_number between 1 and 99),
  joined_on  date not null default current_date,
  left_on    date,
  created_at timestamptz not null default now(),
  check (left_on is null or left_on >= joined_on)
);

-- Un jugador solo puede estar activo en UN equipo por temporada a la vez.
create unique index rosters_one_active_team
  on rosters (season_id, player_id) where left_on is null;

-- ---------------------------------------------------------------------
-- Juegos
-- ---------------------------------------------------------------------
create type game_status as enum ('programado', 'en_vivo', 'final', 'validado');

create table games (
  id            uuid primary key default gen_random_uuid(),
  season_id     uuid not null references seasons (id) on delete cascade,
  game_number   int,                           -- Juego #1, #2...
  round         int,                           -- jornada
  scheduled_at  timestamptz,
  pool          text,
  home_team_id  uuid not null references teams (id),
  away_team_id  uuid not null references teams (id),
  status        game_status not null default 'programado',
  period_length_seconds int not null default 480,   -- 8 minutos por cuarto
  notes         text,
  created_at    timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

-- Quién está vestido ese día y con qué gorro. Se precarga del roster
-- activo al crear el juego y la mesa lo confirma antes del primer sprint.
create table game_players (
  game_id    uuid not null references games (id) on delete cascade,
  team_id    uuid not null references teams (id),
  player_id  uuid not null references players (id),
  cap_number int not null check (cap_number between 1 and 99),
  is_starter boolean not null default false,
  primary key (game_id, player_id),
  unique (game_id, team_id, cap_number)
);

-- ---------------------------------------------------------------------
-- Eventos (cada jugada)
--
-- player_id       = protagonista (anotador, quien cometió la falta, quien robó...)
-- other_player_id = el otro lado (portero que recibe, quien PROVOCÓ la falta,
--                   quien perdió la bola, quien bloqueó...)
-- details         = datos extra según el tipo (ver comentarios abajo)
--
-- El `id` lo genera el DISPOSITIVO de la mesa, no el servidor. Así, si el
-- internet se cae y la mesa reenvía la jugada, el servidor reconoce el
-- mismo id y no la duplica.
-- ---------------------------------------------------------------------
create type event_type as enum (
  'gol',             -- details: situation, assist_player_id
  'tiro_fallado',    -- details: situation, result (atajado|afuera|poste|bloqueado)
                     --          other_player_id = portero (atajado) o bloqueador (bloqueado)
  'expulsion',       -- falta mayor 20 s. player = cometió, other = provocó
  'penal',           -- player = cometió, other = provocó. El tiro va como gol/tiro_fallado
  'robo',            -- player = robó, other = perdió la bola (cuenta como turnover)
  'perdida',         -- turnover sin robo. details: kind (pase|falta_ofensiva|posesion|otro)
                     --          other_player_id = quien provocó la falta ofensiva (opcional)
  'sprint',          -- player = ganó el sprint, other = perdió
  'tiempo_muerto',
  'tarjeta',         -- details: card (amarilla|roja|mala_conducta|brutalidad)
  'cambio',          -- player = entra, other = sale (para plus/minus futuro)
  'inicio_cuarto',
  'fin_cuarto'
);

create table events (
  id              uuid primary key,              -- generado en el dispositivo
  game_id         uuid not null references games (id) on delete cascade,
  period          int not null check (period between 1 and 8),  -- 5+ = tiempo extra/penales
  clock_seconds   int check (clock_seconds >= 0), -- tiempo restante en el cuarto
  type            event_type not null,
  team_id         uuid references teams (id),     -- equipo del protagonista
  player_id       uuid references players (id),
  other_player_id uuid references players (id),
  details         jsonb not null default '{}'::jsonb,
  recorded_by     uuid references auth.users (id) default auth.uid(),
  device_id       text,
  recorded_at     timestamptz not null,           -- hora en el dispositivo
  received_at     timestamptz not null default now(),
  deleted_at      timestamptz                     -- corrección: se marca, no se borra
);

create index events_game_idx on events (game_id, period, clock_seconds desc);
create index events_player_idx on events (player_id) where deleted_at is null;
create index events_other_player_idx on events (other_player_id) where deleted_at is null;

-- ---------------------------------------------------------------------
-- Seguridad (Row Level Security)
-- Lectura pública para todos; escritura solo para el personal.
-- ---------------------------------------------------------------------
alter table staff        enable row level security;
alter table seasons      enable row level security;
alter table teams        enable row level security;
alter table players      enable row level security;
alter table rosters      enable row level security;
alter table games        enable row level security;
alter table game_players enable row level security;
alter table events       enable row level security;

create policy "staff ve su propia fila" on staff
  for select using (user_id = auth.uid() or is_admin());
create policy "admin maneja personal" on staff
  for all using (is_admin()) with check (is_admin());

do $$
declare t text;
begin
  foreach t in array array['seasons','teams','players','rosters','games','game_players','events'] loop
    execute format('create policy "lectura publica" on %I for select using (true)', t);
    execute format('create policy "personal escribe" on %I for all to authenticated using (is_staff()) with check (is_staff())', t);
  end loop;
end $$;

-- updated_at automático en jugadores
create or replace function touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

create trigger players_touch before update on players
  for each row execute function touch_updated_at();

-- Tiempo real: la web pública escucha cambios en juegos y eventos.
alter publication supabase_realtime add table games, events;
