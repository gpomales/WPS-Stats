# WPS-Stats

Sistema de estadísticas de la Liga de Waterpolo Superior (Liga WPS): una app
para que los oficiales de mesa registren cada jugada, y una web pública con
estadísticas de equipos y jugadores en tiempo real.

## Cómo está armado

| Pieza | Qué hace | Dónde vive |
| --- | --- | --- |
| Base de datos (Supabase / Postgres) | Guarda jugadores, equipos, rosters, juegos y cada jugada. Calcula las estadísticas con vistas SQL. | `supabase/migrations/` |
| App web (React + Vite + TypeScript) | Administración (hoy), mesa offline (fase 2) y web pública (fase 3). | `src/` |

**Idea central:** cada jugada es una fila en la tabla `events`, con el jugador
protagonista y "el otro lado" (quien provocó la expulsión, quien perdió la
bola, el portero que atajó...). Las estadísticas no se guardan: se calculan
de los eventos. Corregir un error = editar o borrar la jugada.

**Seguridad:** cualquiera puede leer (la web es pública). Solo los usuarios
que están en la tabla `staff` pueden escribir. Esto lo hace cumplir la propia
base de datos con Row Level Security, no la app.

## Archivos importantes

- `supabase/migrations/20261214000000_esquema_inicial.sql`: tablas y reglas de seguridad.
- `supabase/migrations/20261214000100_vistas_estadisticas.sql`: cómo se calcula cada estadística.
- `supabase/migrations/20261214000200_funciones_admin.sql`: precarga de rosters al crear un juego y cambios de equipo.
- `supabase/seed.sql`: datos ficticios para pruebas locales.
- `src/pages/admin/`: pantallas de administración.

## Conectarlo a tu proyecto de Supabase (una sola vez)

1. Instala dependencias: `npm install`
2. Conecta la CLI a tu proyecto (te pide la contraseña de la base de datos):
   ```
   npx supabase login
   npx supabase link --project-ref TU-PROJECT-REF
   ```
   El *project ref* es la parte de la URL del panel: `supabase.com/dashboard/project/<ref>`.
3. Sube el esquema: `npx supabase db push`
4. Crea tu usuario: en el panel, **Authentication > Users > Add user**.
5. Hazte administrador: en **SQL Editor**, corre
   ```sql
   insert into staff (user_id, role, name)
   select id, 'admin', 'Gerardo' from auth.users where email = 'TU-CORREO';
   ```
6. Copia `.env.example` a `.env.local` y llena la URL y la *anon key*
   (**Project Settings > API**). Nunca uses la *service_role key* en la app.
7. Corre la app: `npm run dev` y abre http://localhost:5173/admin

## Publicar en Cloudflare

La app se publica como Worker de Cloudflare (gratis) usando `wrangler.jsonc`.

1. **Workers & Pages > Create application > From Git repository**, escoge este repo.
2. Build command: `npm run build`. Deploy command: `npx wrangler deploy` (viene por defecto).
3. En **Settings > Build > Build variables and secrets** añade `VITE_SUPABASE_URL` y
   `VITE_SUPABASE_ANON_KEY`, y vuelve a correr el deploy.

## Orden para cargar la liga

1. **Temporadas**: crea la temporada (ej. 2027) y márcala activa.
2. **Equipos**: crea cada equipo.
3. **Jugadores**: crea cada jugador y completa su perfil.
4. **Equipos > Roster**: añade jugadores con su número de gorro. Si un jugador
   ya está en otro equipo, el sistema lo registra como cambio de equipo y sus
   estadísticas lo siguen.
5. **Juegos**: crea el juego escogiendo local y visitante. Los rosters de
   ambos se precargan solos.

## App de mesa (`/mesa`)

- Se instala como app desde el navegador (menú > "Instalar" o "Añadir a pantalla de inicio").
- Antes de ir a la piscina, con internet: abrir `/mesa` y apretar **Guardar en este dispositivo** en los juegos del día.
- Cada jugada se guarda primero en el dispositivo (`src/mesa/db.ts`) y el sincronizador (`src/mesa/sync.ts`) la envía cuando hay señal. Cada jugada tiene un id único generado en el dispositivo, así que reenviar nunca duplica.
- No hay reloj de juego: se guarda el cuarto y la hora real del dispositivo.
- Cada oficial necesita su propio usuario: créalo en Supabase (Authentication > Users) y añádelo a `staff` con `role = 'oficial'`.

## Oficiales de mesa (`/admin/personal`)

1. El admin escribe el nombre y correo del oficial en **Administración › Personal** y escoge el rol.
2. El oficial va a `/login` › "¿Te invitaron como oficial? Crea tu cuenta", con **ese mismo correo** y su propia contraseña.
3. Al crear la cuenta, la base de datos le da acceso solo (trigger `wps_accept_invite`). Los oficiales solo ven la mesa; los administradores ven todo.

Configuración de Supabase (una vez): en **Authentication › URL Configuration** pon como *Site URL* la dirección de producción, para que el enlace del correo de confirmación lleve a la app.

## Revisar y validar un juego (`/admin/juegos/:id`)

Después del juego, compara contra la planilla en papel. Puedes corregir, borrar (y restaurar) o añadir jugadas, y luego **Marcar como validado**. La página pública del juego muestra "Stats oficiales" cuando está validado y "Stats en revisión" mientras está en Final.

## Imágenes para Instagram (`/admin/juegos/:id/instagram`)

Tres plantillas (resultado final, jugador del partido y 2 destacados por equipo) que se descargan como PNG transparente de 1080×1350. El sistema sugiere al jugador del partido y a los destacados; se pueden cambiar. La persona de redes pone su foto debajo. La frase del pie se escoge entre el eslogan y la línea de campaña de `src/public/brand.ts`.

## Fases

1. ✅ Base de datos y administración
2. ✅ App de mesa offline (`/mesa`)
3. Web pública en vivo
4. Estadísticas de temporada, líderes y perfiles públicos
5. Índice de impacto propio (el plus/minus está en pausa)

## Web pública

| Ruta | Qué muestra |
|---|---|
| `/` | Juego en vivo, resultados y calendario, posiciones, líderes |
| `/juego/:id` | Marcador, jugada por jugada y box score en vivo |
| `/equipos`, `/equipo/:id` | Equipos; 6 vs 5, roster con estadísticas y juegos |
| `/jugadores`, `/jugador/:id` | Buscador; perfil con temporada y juego por juego |
| `/lideres` | Líderes por estadística y 6 vs 5 por equipo |

Todo se actualiza en tiempo real. Los colores y fuentes están en `src/public/public.css` (variables `--wps-*`) y el logo de la liga en `src/public/brand.ts`. Los logos y colores de cada equipo, y las fotos de los jugadores, salen de lo que se llena en el admin (`logo_url`, `primary_color`, `photo_url`).
