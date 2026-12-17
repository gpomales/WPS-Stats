-- =====================================================================
-- WPS-Stats: invitar oficiales desde Administración y validar juegos
--
-- Cómo funciona una invitación (sin usar la llave secreta de Supabase):
--   1. El admin escribe el correo del oficial en Administración > Personal.
--      Queda guardado en `staff_invites`.
--   2. El oficial entra a /login > "Crear cuenta" con ESE correo.
--   3. Al crearse su usuario, la base de datos ve la invitación y lo añade
--      a `staff` con el rol indicado. La invitación se borra.
-- Alguien que cree cuenta SIN invitación no tiene ningún permiso.
-- =====================================================================

create table staff_invites (
  email      text primary key check (email = lower(email)),
  role       staff_role not null default 'oficial',
  name       text,
  invited_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table staff_invites enable row level security;
create policy "admin maneja invitaciones" on staff_invites
  for all using (is_admin()) with check (is_admin());

-- Convierte la invitación de un correo en una fila de `staff`.
create or replace function accept_staff_invite(p_user uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare inv staff_invites;
begin
  select * into inv from staff_invites where email = lower(p_email);
  if not found then return; end if;
  insert into staff (user_id, role, name) values (p_user, inv.role, inv.name)
    on conflict (user_id) do update set role = excluded.role, name = coalesce(staff.name, excluded.name);
  delete from staff_invites where email = inv.email;
end $$;
revoke all on function accept_staff_invite(uuid, text) from public, anon, authenticated;

-- Al crearse un usuario nuevo en Supabase Auth
create or replace function on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform accept_staff_invite(new.id, new.email);
  return new;
end $$;

drop trigger if exists wps_accept_invite on auth.users;
create trigger wps_accept_invite after insert on auth.users
  for each row execute function on_auth_user_created();

-- Por si el usuario YA existía antes de la invitación: la app llama esto al entrar.
create or replace function claim_staff_invite() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  perform accept_staff_invite(auth.uid(), (select email from auth.users where id = auth.uid()));
end $$;
grant execute on function claim_staff_invite() to authenticated;

-- Lista del personal con su correo (solo para admins)
create or replace function admin_list_staff()
returns table (user_id uuid, email text, name text, role staff_role, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo un administrador puede ver el personal'; end if;
  return query
    select s.user_id, u.email::text, s.name, s.role, s.created_at
    from staff s join auth.users u on u.id = s.user_id
    order by s.role, coalesce(s.name, u.email::text);
end $$;
grant execute on function admin_list_staff() to authenticated;

-- ---------------------------------------------------------------------
-- Validación de juegos: el estado 'validado' ya existía; guardamos
-- quién lo validó y cuándo.
-- ---------------------------------------------------------------------
alter table games add column if not exists validated_at timestamptz;
alter table games add column if not exists validated_by uuid references auth.users (id) on delete set null;
