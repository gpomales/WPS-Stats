-- =====================================================================
-- Ajustes pedidos por la liga (2026-12-14):
--  1. Equipos: nuevo campo "pueblo" que representan.
--  2. Posiciones: Boya (centro), Defensa central, Atacante, Portero, Utility.
--  3. Estatura en pulgadas (la app la muestra en pies y pulgadas).
-- =====================================================================

-- 1. Pueblo del equipo
alter table teams add column if not exists town text;

-- 2. Posiciones: pasamos de un tipo enum a texto con lista permitida.
--    Así cambiar la lista en el futuro es una línea, no una migración compleja.
alter table players alter column position type text using position::text;

update players set position = case position
  when 'defensa_boya' then 'defensa_central'
  when 'ala'          then 'atacante'
  when 'punto'        then 'atacante'
  when 'utilidad'     then 'utility'
  else position
end;

alter table players add constraint players_position_check
  check (position in ('boya', 'defensa_central', 'atacante', 'portero', 'utility'));

drop type if exists player_position;

-- 3. Estatura: de centímetros a pulgadas (5'11" = 71 pulgadas)
alter table players add column if not exists height_in int
  check (height_in between 48 and 90);
update players set height_in = round(height_cm / 2.54) where height_cm is not null;
alter table players drop column if exists height_cm;
