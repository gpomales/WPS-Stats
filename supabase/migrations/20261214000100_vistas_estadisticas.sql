-- =====================================================================
-- WPS-Stats: vistas de estadísticas
--
-- Todas las estadísticas salen de `events`. Cada jugada puede "tocar"
-- a varios jugadores (anotador, asistidor, portero...). Primero se
-- convierte cada jugada en una fila por jugador involucrado, con su
-- rol, y luego se cuentan los roles.
-- =====================================================================

create view event_involvements with (security_invoker = true) as
-- Protagonista de la jugada
select e.id as event_id, e.game_id, e.type, e.details,
       e.player_id, 'main'::text as role
from events e
where e.deleted_at is null and e.player_id is not null
union all
-- El otro lado (provocó la falta, perdió la bola, portero, bloqueador...)
select e.id, e.game_id, e.type, e.details,
       e.other_player_id, 'other'
from events e
where e.deleted_at is null and e.other_player_id is not null
union all
-- Asistencia en un gol
select e.id, e.game_id, e.type, e.details,
       (e.details ->> 'assist_player_id')::uuid, 'assist'
from events e
where e.deleted_at is null and e.type = 'gol'
  and e.details ? 'assist_player_id';

-- ---------------------------------------------------------------------
-- Estadísticas de cada jugador en cada juego.
-- Parte de game_players para que salgan también los que jugaron con 0.
-- ---------------------------------------------------------------------
create view player_game_stats with (security_invoker = true) as
select
  gp.game_id,
  g.season_id,
  gp.team_id,
  gp.player_id,
  gp.cap_number,
  -- Ofensiva
  count(*) filter (where i.type = 'gol' and i.role = 'main')                          as goles,
  count(*) filter (where i.type in ('gol', 'tiro_fallado') and i.role = 'main')       as tiros,
  count(*) filter (where i.type = 'gol' and i.role = 'assist')                        as asistencias,
  count(*) filter (where i.type = 'gol' and i.role = 'main' and i.details ->> 'situation' = 'igualdad')     as goles_igualdad,
  count(*) filter (where i.type = 'gol' and i.role = 'main' and i.details ->> 'situation' = 'superioridad') as goles_superioridad,
  count(*) filter (where i.type = 'gol' and i.role = 'main' and i.details ->> 'situation' = 'contraataque') as goles_contraataque,
  count(*) filter (where i.type = 'gol' and i.role = 'main' and i.details ->> 'situation' = 'penal')        as goles_penal,
  count(*) filter (where i.type = 'expulsion' and i.role = 'other')                   as expulsiones_provocadas,
  count(*) filter (where i.type = 'penal' and i.role = 'other')                       as penales_provocados,
  -- Defensiva
  count(*) filter (where i.type = 'robo' and i.role = 'main')                         as robos,
  count(*) filter (where i.type = 'tiro_fallado' and i.role = 'other'
                     and i.details ->> 'result' = 'bloqueado')                        as bloqueos,
  count(*) filter (where i.type = 'expulsion' and i.role = 'main')                    as expulsiones_cometidas,
  count(*) filter (where i.type = 'penal' and i.role = 'main')                        as penales_cometidos,
  -- Posesión
  count(*) filter (where (i.type = 'robo' and i.role = 'other')
                      or (i.type = 'perdida' and i.role = 'main'))                    as perdidas,
  count(*) filter (where i.type = 'sprint' and i.role = 'main')                       as sprints_ganados,
  count(*) filter (where i.type = 'sprint')                                           as sprints_disputados,
  -- Portería
  count(*) filter (where i.type = 'tiro_fallado' and i.role = 'other'
                     and i.details ->> 'result' = 'atajado')                          as atajadas,
  count(*) filter (where i.type = 'gol' and i.role = 'other')                         as goles_recibidos,
  -- Disciplina
  count(*) filter (where i.type = 'tarjeta' and i.role = 'main')                      as tarjetas
from game_players gp
join games g on g.id = gp.game_id
left join event_involvements i on i.game_id = gp.game_id and i.player_id = gp.player_id
group by gp.game_id, g.season_id, gp.team_id, gp.player_id, gp.cap_number;

-- ---------------------------------------------------------------------
-- Totales de temporada por jugador Y equipo.
-- Si un jugador cambió de equipo, tiene una fila por cada equipo;
-- player_season_stats (abajo) suma todo.
-- ---------------------------------------------------------------------
create view player_team_season_stats with (security_invoker = true) as
select
  s.season_id, s.player_id, s.team_id,
  count(*)                       as juegos,
  sum(goles)::int                as goles,
  sum(tiros)::int                as tiros,
  sum(asistencias)::int          as asistencias,
  sum(goles_igualdad)::int       as goles_igualdad,
  sum(goles_superioridad)::int   as goles_superioridad,
  sum(goles_contraataque)::int   as goles_contraataque,
  sum(goles_penal)::int          as goles_penal,
  sum(expulsiones_provocadas)::int as expulsiones_provocadas,
  sum(penales_provocados)::int   as penales_provocados,
  sum(robos)::int                as robos,
  sum(bloqueos)::int             as bloqueos,
  sum(expulsiones_cometidas)::int as expulsiones_cometidas,
  sum(penales_cometidos)::int    as penales_cometidos,
  sum(perdidas)::int             as perdidas,
  sum(sprints_ganados)::int      as sprints_ganados,
  sum(sprints_disputados)::int   as sprints_disputados,
  sum(atajadas)::int             as atajadas,
  sum(goles_recibidos)::int      as goles_recibidos,
  sum(tarjetas)::int             as tarjetas
from player_game_stats s
join games g on g.id = s.game_id
where g.status in ('final', 'validado', 'en_vivo')
group by s.season_id, s.player_id, s.team_id;

create view player_season_stats with (security_invoker = true) as
select
  season_id, player_id,
  sum(juegos)::int as juegos,
  sum(goles)::int as goles,
  sum(tiros)::int as tiros,
  round(100.0 * sum(goles) / nullif(sum(tiros), 0), 1) as pct_tiro,
  sum(asistencias)::int as asistencias,
  sum(goles_igualdad)::int as goles_igualdad,
  sum(goles_superioridad)::int as goles_superioridad,
  sum(goles_contraataque)::int as goles_contraataque,
  sum(goles_penal)::int as goles_penal,
  sum(expulsiones_provocadas)::int as expulsiones_provocadas,
  sum(penales_provocados)::int as penales_provocados,
  sum(robos)::int as robos,
  sum(bloqueos)::int as bloqueos,
  sum(expulsiones_cometidas)::int as expulsiones_cometidas,
  sum(penales_cometidos)::int as penales_cometidos,
  sum(perdidas)::int as perdidas,
  sum(sprints_ganados)::int as sprints_ganados,
  sum(sprints_disputados)::int as sprints_disputados,
  sum(atajadas)::int as atajadas,
  sum(goles_recibidos)::int as goles_recibidos,
  round(100.0 * sum(atajadas) / nullif(sum(atajadas) + sum(goles_recibidos), 0), 1) as pct_atajadas,
  sum(tarjetas)::int as tarjetas
from player_team_season_stats
group by season_id, player_id;

-- ---------------------------------------------------------------------
-- Marcador de cada juego (calculado de los goles)
-- ---------------------------------------------------------------------
create view game_scores with (security_invoker = true) as
select
  g.id as game_id,
  g.home_team_id, g.away_team_id, g.status,
  count(e.*) filter (where e.team_id = g.home_team_id) as home_score,
  count(e.*) filter (where e.team_id = g.away_team_id) as away_score
from games g
left join events e on e.game_id = g.id and e.type = 'gol' and e.deleted_at is null
group by g.id;
