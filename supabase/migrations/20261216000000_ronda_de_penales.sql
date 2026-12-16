-- =====================================================================
-- WPS-Stats: ronda de penales
--
-- En la Liga WPS no hay tiempo extra: si el juego termina empatado
-- después del 4.º cuarto se va directo a la ronda de penales.
-- La mesa guarda esos tiros como jugadas del "período 5".
--
-- 1. Los tiros de la ronda NO cuentan en las estadísticas de jugadores
--    (goles, tiros, atajadas...) ni en el marcador del juego.
-- 2. El marcador del juego trae aparte el resultado de la ronda.
-- =====================================================================

create or replace view event_involvements with (security_invoker = true) as
-- Protagonista de la jugada
select e.id as event_id, e.game_id, e.type, e.details,
       e.player_id, 'main'::text as role
from events e
where e.deleted_at is null and e.player_id is not null and e.period <= 4
union all
-- El otro lado (provocó la falta, perdió la bola, portero, bloqueador...)
select e.id, e.game_id, e.type, e.details,
       e.other_player_id, 'other'
from events e
where e.deleted_at is null and e.other_player_id is not null and e.period <= 4
union all
-- Asistencia en un gol
select e.id, e.game_id, e.type, e.details,
       (e.details ->> 'assist_player_id')::uuid, 'assist'
from events e
where e.deleted_at is null and e.type = 'gol' and e.period <= 4
  and e.details ? 'assist_player_id';

create or replace view game_scores with (security_invoker = true) as
select
  g.id as game_id,
  g.home_team_id, g.away_team_id, g.status,
  count(e.*) filter (where e.team_id = g.home_team_id and e.period <= 4) as home_score,
  count(e.*) filter (where e.team_id = g.away_team_id and e.period <= 4) as away_score,
  count(e.*) filter (where e.team_id = g.home_team_id and e.period >= 5) as home_shootout,
  count(e.*) filter (where e.team_id = g.away_team_id and e.period >= 5) as away_shootout
from games g
left join events e on e.game_id = g.id and e.type = 'gol' and e.deleted_at is null
group by g.id;
