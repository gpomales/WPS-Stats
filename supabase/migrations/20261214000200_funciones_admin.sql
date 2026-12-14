-- =====================================================================
-- WPS-Stats: funciones de administración
-- =====================================================================

-- Al crear un juego, se precargan los jugadores activos de ambos equipos
-- (roster de esa temporada) con su número de gorro. La mesa luego solo
-- confirma o ajusta quién está vestido.
create or replace function preload_game_players() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into game_players (game_id, team_id, player_id, cap_number)
  select new.id, r.team_id, r.player_id, r.cap_number
  from rosters r
  where r.season_id = new.season_id
    and r.team_id in (new.home_team_id, new.away_team_id)
    and r.left_on is null
    and r.cap_number is not null
  on conflict do nothing;
  return new;
end $$;

create trigger games_preload_players after insert on games
  for each row execute function preload_game_players();

-- Cambio de equipo en una sola operación: cierra el roster actual del
-- jugador en la temporada y abre uno nuevo. Sus estadísticas pasadas se
-- quedan ligadas al equipo con el que jugó cada juego, y su total de
-- temporada lo sigue (player_season_stats suma todos sus equipos).
create or replace function transfer_player(
  p_player_id uuid,
  p_season_id uuid,
  p_new_team_id uuid,
  p_cap_number int,
  p_date date default current_date
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare new_id uuid;
begin
  if not is_staff() then
    raise exception 'Solo el personal de la liga puede mover jugadores';
  end if;

  update rosters
     set left_on = p_date
   where player_id = p_player_id
     and season_id = p_season_id
     and left_on is null;

  insert into rosters (season_id, team_id, player_id, cap_number, joined_on)
  values (p_season_id, p_new_team_id, p_player_id, p_cap_number, p_date)
  returning id into new_id;

  return new_id;
end $$;
