-- =====================================================================
-- WPS-Stats: estadísticas de equipo por juego (para la web pública)
--
-- Una fila por equipo y juego. Solo tiempo regular (períodos 1-4):
-- la ronda de penales no cuenta.
-- "superioridades" = expulsiones que cometió el rival (6 vs 5 a favor).
-- =====================================================================

create or replace view team_game_stats with (security_invoker = true) as
with sides as (
  select g.id as game_id, g.season_id, g.status, g.home_team_id as team_id, g.away_team_id as rival_id from games g
  union all
  select g.id, g.season_id, g.status, g.away_team_id, g.home_team_id from games g
)
select
  s.game_id, s.season_id, s.status, s.team_id, s.rival_id,
  count(*) filter (where e.type = 'gol' and e.team_id = s.team_id)                                    as goles,
  count(*) filter (where e.type = 'gol' and e.team_id = s.rival_id)                                   as goles_recibidos,
  count(*) filter (where e.type in ('gol', 'tiro_fallado') and e.team_id = s.team_id)                 as tiros,
  count(*) filter (where e.type = 'gol' and e.team_id = s.team_id and e.details ->> 'situation' = 'superioridad') as goles_superioridad,
  count(*) filter (where e.type = 'expulsion' and e.team_id = s.rival_id)                             as superioridades,
  count(*) filter (where e.type = 'gol' and e.team_id = s.rival_id and e.details ->> 'situation' = 'superioridad') as goles_recibidos_inferioridad,
  count(*) filter (where e.type = 'expulsion' and e.team_id = s.team_id)                              as inferioridades,
  count(*) filter (where e.type = 'penal' and e.team_id = s.team_id)                                  as penales_cometidos,
  count(*) filter (where e.type = 'robo' and e.team_id = s.team_id)                                   as robos,
  count(*) filter (where e.type = 'tiro_fallado' and e.team_id = s.rival_id and e.details ->> 'result' = 'bloqueado') as bloqueos,
  count(*) filter (where e.type = 'tiro_fallado' and e.team_id = s.rival_id and e.details ->> 'result' = 'atajado')   as atajadas,
  count(*) filter (where (e.type = 'perdida' and e.team_id = s.team_id) or (e.type = 'robo' and e.team_id = s.rival_id)) as perdidas,
  count(*) filter (where e.type = 'sprint' and e.team_id = s.team_id)                                 as sprints_ganados,
  count(*) filter (where e.type = 'sprint')                                                           as sprints
from sides s
left join events e on e.game_id = s.game_id and e.deleted_at is null and e.period <= 4
group by s.game_id, s.season_id, s.status, s.team_id, s.rival_id;
