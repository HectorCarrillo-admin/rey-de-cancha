-- =====================================================================
-- Rey de Cancha · Esquema de base de datos para Supabase (PostgreSQL)
-- Ejecutar completo en: Supabase → SQL Editor → New query → Run.
-- Es idempotente en lo posible: se puede volver a ejecutar sin perder datos.
--
-- Seguridad: TODA la autorización vive aquí, en políticas RLS.
-- El frontend solo oculta botones; aunque alguien manipule el JS,
-- la base de datos rechaza lo que su rol no permite.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfiles (uno por usuario de auth.users)
--    Sin correo ni teléfono: no se exponen datos personales en lecturas públicas.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  role        text not null default 'organizer'
              check (role in ('admin', 'organizer', 'user')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Ligas, equipos reutilizables y torneos (ediciones)
-- ---------------------------------------------------------------------
create table if not exists public.leagues (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  slug        text not null constraint leagues_slug_key unique
              constraint leagues_slug_check check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name        text not null check (char_length(name) between 2 and 120),
  kind        text not null default 'amateur' check (kind in ('amateur', 'professional')),
  sport       text not null default 'futbol',
  gender      text default '',
  location    text default '',
  description text default '',
  logo        text default '',
  cover       text default '',
  is_public   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists leagues_owner_idx on public.leagues(owner_id);

-- Equipo reutilizable: se inscribe en varios torneos. Solo lo ve quien lo creó.
create table if not exists public.clubs (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  short_name  text default '',
  color       text default '#0f5132',
  logo        text default '',
  city        text default '',
  coach       text default '',
  created_at  timestamptz not null default now()
);
create index if not exists clubs_owner_idx on public.clubs(owner_id);

create table if not exists public.tournaments (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 120),
  sport       text not null default 'futbol',
  format      text not null default 'league'
              check (format in ('league', 'knockout', 'groups', 'custom')),  -- plantilla inicial de fases
  modality    text default '',          -- p. ej. "Fútbol 7", "3x3"
  season      text default '',
  location    text default '',
  start_date  date,
  end_date    date,
  description text default '',
  prizes      text default '',
  rules_text  text default '',          -- bases / reglamento
  status      text not null default 'draft'
              check (status in ('draft', 'active', 'finished')),
  is_public   boolean not null default true,
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists tournaments_owner_idx on public.tournaments(owner_id);
alter table public.tournaments add column if not exists league_id uuid references public.leagues(id) on delete set null;
alter table public.tournaments add column if not exists cover text default '';
alter table public.tournaments add column if not exists entry_fee text default '';   -- informativo: no se cobra aquí
alter table public.tournaments add column if not exists max_teams int check (max_teams between 2 and 500);
alter table public.tournaments drop constraint if exists tournaments_format_check;
alter table public.tournaments add constraint tournaments_format_check
  check (format in ('league', 'knockout', 'groups', 'custom'));
create index if not exists tournaments_league_idx on public.tournaments(league_id);

-- Staff de cada torneo (colaboradores y anotadores)
create table if not exists public.tournament_staff (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  role          text not null check (role in ('collaborator', 'scorer')),
  created_at    timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
create index if not exists staff_user_idx on public.tournament_staff(user_id);

-- ---------------------------------------------------------------------
-- 3. Fases, deportistas, equipos inscritos y jugadores
-- ---------------------------------------------------------------------
create table if not exists public.phases (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  kind          text not null default 'league' check (kind in ('league', 'groups', 'knockout')),
  position      int not null default 1,
  settings      jsonb not null default '{}'::jsonb,   -- participantes, grupos, ajustes… (ver js/lib/phases.js)
  created_at    timestamptz not null default now(),
  unique (id, tournament_id)
);
create index if not exists phases_tournament_idx on public.phases(tournament_id);

-- Deportista registrado en una liga. No es de lectura pública.
create table if not exists public.athletes (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references public.leagues(id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 1 and 80),
  position    text default '',
  status      text not null default 'enabled' check (status in ('enabled', 'suspended', 'out')),
  created_at  timestamptz not null default now(),
  unique (id, league_id)
);
create index if not exists athletes_league_idx on public.athletes(league_id);

-- Datos personales, separados a propósito: solo los lee quien gestiona la liga.
-- Usa el mismo id del deportista.
create table if not exists public.athlete_private (
  id          uuid primary key,
  league_id   uuid not null,
  doc_type    text default '',
  doc_number  text default '',
  birth_date  date,
  gender      text default '',
  phone       text default '',
  address     text default '',
  consent_at  timestamptz,      -- cuándo se confirmó la autorización del titular o su acudiente
  created_at  timestamptz not null default now(),
  foreign key (id, league_id) references public.athletes(id, league_id) on delete cascade,
  constraint athlete_consent check (
    consent_at is not null
    or (coalesce(doc_number, '') = '' and birth_date is null and coalesce(phone, '') = '' and coalesce(address, '') = '')
  )
);
create unique index if not exists athlete_doc_once on public.athlete_private(league_id, doc_type, doc_number)
  where doc_number <> '';

create table if not exists public.teams (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  short_name    text default '',
  color         text default '#0f5132',
  logo          text default '',
  club_id       uuid references public.clubs(id) on delete set null,
  delegate_id   uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);
alter table public.teams add column if not exists logo text default '';
alter table public.teams add column if not exists club_id uuid references public.clubs(id) on delete set null;
create unique index if not exists teams_club_once on public.teams(tournament_id, club_id) where club_id is not null;
create index if not exists teams_club_idx on public.teams(club_id);
create index if not exists teams_tournament_idx on public.teams(tournament_id);
create index if not exists teams_delegate_idx on public.teams(delegate_id);

create table if not exists public.players (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id       uuid not null references public.teams(id) on delete cascade,
  full_name     text not null check (char_length(full_name) between 1 and 80),
  number        int check (number between 0 and 999),
  position      text default '',
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
alter table public.players add column if not exists athlete_id uuid references public.athletes(id) on delete set null;
create unique index if not exists players_athlete_once on public.players(tournament_id, athlete_id) where athlete_id is not null;
create index if not exists players_athlete_idx on public.players(athlete_id);
create index if not exists players_team_idx on public.players(team_id);
create index if not exists players_tournament_idx on public.players(tournament_id);

-- ---------------------------------------------------------------------
-- 4. Partidos y eventos
-- ---------------------------------------------------------------------
create table if not exists public.matches (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  phase         text not null default 'league' check (phase in ('league', 'group', 'knockout')),
  group_name    text default '',
  round         int not null default 1,
  stage_label   text default '',
  bracket_slot  int,
  home_team_id  uuid references public.teams(id) on delete cascade,
  away_team_id  uuid references public.teams(id) on delete cascade,
  home_score    int check (home_score >= 0),
  away_score    int check (away_score >= 0),
  status        text not null default 'scheduled'
                check (status in ('scheduled', 'live', 'played', 'cancelled', 'bye')),
  scheduled_at  timestamptz,
  venue         text default '',
  referee       text default '',
  extra         jsonb not null default '{}'::jsonb,  -- penales, notas…
  clock         jsonb not null default '{}'::jsonb,  -- reloj del partido en vivo (ver js/lib/clock.js)
  created_at    timestamptz not null default now()
);
create index if not exists matches_tournament_idx on public.matches(tournament_id);

-- Actualización para bases creadas con una versión anterior de este archivo
-- (partidos en vivo). No hace nada si ya está al día.
alter table public.matches add column if not exists clock jsonb not null default '{}'::jsonb;
alter table public.matches add column if not exists phase_id uuid;
alter table public.matches drop constraint if exists matches_phase_fk;
alter table public.matches add constraint matches_phase_fk
  foreign key (phase_id, tournament_id) references public.phases(id, tournament_id) on delete cascade;
create index if not exists matches_phase_idx on public.matches(phase_id);
alter table public.matches drop constraint if exists matches_status_check;
alter table public.matches add constraint matches_status_check
  check (status in ('scheduled', 'live', 'played', 'cancelled', 'bye'));
create index if not exists matches_live_idx on public.matches(status) where status = 'live';

create table if not exists public.match_events (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_id      uuid not null references public.matches(id) on delete cascade,
  team_id       uuid references public.teams(id) on delete cascade,
  player_id     uuid references public.players(id) on delete set null,
  type          text not null check (char_length(type) between 1 and 30),
  minute        int check (minute between 0 and 200),
  added_minute  int check (added_minute between 1 and 60),   -- 45+2' → minute 45, added_minute 2
  value         int not null default 1,
  created_at    timestamptz not null default now()
);
create index if not exists events_match_idx on public.match_events(match_id);
create index if not exists events_tournament_idx on public.match_events(tournament_id);
alter table public.match_events add column if not exists added_minute int check (added_minute between 1 and 60);

-- ---------------------------------------------------------------------
-- 5. Funciones auxiliares de permisos (SECURITY DEFINER evita recursión en RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.can_create_tournament()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'organizer'));
$$;

create or replace function public.is_tournament_owner(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from tournaments where id = t and owner_id = auth.uid());
$$;

create or replace function public.can_manage_tournament(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_tournament_owner(t)
      or exists (select 1 from tournament_staff
                 where tournament_id = t and user_id = auth.uid() and role = 'collaborator');
$$;

create or replace function public.can_score_tournament(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_tournament(t)
      or exists (select 1 from tournament_staff
                 where tournament_id = t and user_id = auth.uid() and role = 'scorer');
$$;

create or replace function public.can_view_tournament(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from tournaments where id = t and is_public)
      or public.can_score_tournament(t)
      or exists (select 1 from teams where tournament_id = t and delegate_id = auth.uid());
$$;

create or replace function public.can_manage_league(l uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from leagues where id = l and owner_id = auth.uid());
$$;

create or replace function public.is_team_delegate(tm uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from teams where id = tm and delegate_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 6. Alta automática de perfil al registrarse
--    Rol por defecto: 'organizer' (puede crear torneos de inmediato).
--    Para cuentas cerradas, cambia 'organizer' por 'user' aquí abajo.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    -- Nunca se usa el correo como nombre: el nombre lo ven otras personas.
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
                  nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Sin nombre'), 80),
    'organizer'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nadie salvo un admin puede cambiar el rol de una cuenta (ni el suyo propio).
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar roles';
  end if;
  return new;
end $$;

drop trigger if exists protect_role on public.profiles;
create trigger protect_role
  before update on public.profiles
  for each row execute function public.protect_profile_role();

-- El dueño de un torneo, liga o equipo no se puede transferir desde el cliente.
create or replace function public.protect_tournament_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is distinct from old.owner_id and auth.uid() is not null and not public.is_admin() then
    raise exception 'No se puede cambiar el dueño';
  end if;
  return new;
end $$;

drop trigger if exists protect_owner on public.tournaments;
create trigger protect_owner
  before update on public.tournaments
  for each row execute function public.protect_tournament_owner();

drop trigger if exists protect_owner on public.leagues;
create trigger protect_owner before update on public.leagues
  for each row execute function public.protect_tournament_owner();
drop trigger if exists protect_owner on public.clubs;
create trigger protect_owner before update on public.clubs
  for each row execute function public.protect_tournament_owner();

-- Solo quien gestiona una liga puede poner un torneo dentro de ella.
create or replace function public.check_tournament_league()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.league_id is not null and auth.uid() is not null
     and (tg_op = 'INSERT' or new.league_id is distinct from old.league_id)
     and not public.can_manage_league(new.league_id) then
    raise exception 'No gestionas esa liga';
  end if;
  return new;
end $$;
drop trigger if exists tournament_league on public.tournaments;
create trigger tournament_league before insert or update on public.tournaments
  for each row execute function public.check_tournament_league();

-- Al cambiar de liga, los jugadores dejan de estar vinculados a los deportistas de la anterior.
create or replace function public.unlink_athletes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update players set athlete_id = null where tournament_id = new.id and athlete_id is not null;
  return null;
end $$;
drop trigger if exists tournament_league_changed on public.tournaments;
create trigger tournament_league_changed after update on public.tournaments
  for each row when (new.league_id is distinct from old.league_id)
  execute function public.unlink_athletes();

-- Un delegado no puede mover jugadores a otro equipo ni a otro torneo.
-- El deportista vinculado debe ser de la liga del torneo.
create or replace function public.check_player_consistency()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from teams where id = new.team_id and tournament_id = new.tournament_id) then
    raise exception 'El equipo no pertenece a ese torneo';
  end if;
  if new.athlete_id is not null and (tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id)
     and not exists (select 1 from athletes a join tournaments t on t.league_id = a.league_id
                     where a.id = new.athlete_id and t.id = new.tournament_id) then
    raise exception 'El deportista no pertenece a la liga de este torneo';
  end if;
  return new;
end $$;

drop trigger if exists player_consistency on public.players;
create trigger player_consistency
  before insert or update on public.players
  for each row execute function public.check_player_consistency();

-- Nada se muda de torneo: evita que un gestor de dos torneos deje datos cruzados.
create or replace function public.lock_tournament_id()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.tournament_id is distinct from old.tournament_id then
    raise exception 'No se puede cambiar de torneo';
  end if;
  return new;
end $$;
do $$
declare tb text;
begin
  foreach tb in array array['phases', 'tournament_staff', 'teams', 'players', 'matches', 'match_events'] loop
    execute format('drop trigger if exists lock_tournament on public.%I', tb);
    execute format('create trigger lock_tournament before update on public.%I
                    for each row execute function public.lock_tournament_id()', tb);
  end loop;
end $$;

-- Un equipo inscrito solo se vincula a «Mis equipos» de quien lo inscribe. Si el vínculo es
-- de otra persona (p. ej. al copiar una edición como colaborador), se guarda sin vínculo.
create or replace function public.check_team_club()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.club_id is not null and auth.uid() is not null
     and (tg_op = 'INSERT' or new.club_id is distinct from old.club_id)
     and not public.is_admin()
     and not exists (select 1 from clubs where id = new.club_id and owner_id = auth.uid()) then
    new.club_id := null;
  end if;
  return new;
end $$;
drop trigger if exists team_club on public.teams;
create trigger team_club before insert or update on public.teams
  for each row execute function public.check_team_club();

-- Partidos: los equipos son del torneo, y el anotador solo cambia marcador, estado y reloj.
create or replace function public.check_match()
returns trigger language plpgsql security definer set search_path = public as $$
declare editable constant text[] := array['home_score', 'away_score', 'status', 'extra', 'clock'];
begin
  if new.home_team_id is not null and (tg_op = 'INSERT' or new.home_team_id is distinct from old.home_team_id)
     and not exists (select 1 from teams where id = new.home_team_id and tournament_id = new.tournament_id)
  or new.away_team_id is not null and (tg_op = 'INSERT' or new.away_team_id is distinct from old.away_team_id)
     and not exists (select 1 from teams where id = new.away_team_id and tournament_id = new.tournament_id) then
    raise exception 'El equipo no pertenece a ese torneo';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.can_manage_tournament(old.tournament_id)
     and (to_jsonb(new) - editable) is distinct from (to_jsonb(old) - editable) then
    raise exception 'El anotador solo puede cambiar el resultado del partido';
  end if;
  return new;
end $$;
drop trigger if exists match_check on public.matches;
create trigger match_check before insert or update on public.matches
  for each row execute function public.check_match();

-- Eventos: partido, equipo y jugador deben ser del mismo torneo que el evento.
create or replace function public.check_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' or new.match_id is distinct from old.match_id)
     and not exists (select 1 from matches where id = new.match_id and tournament_id = new.tournament_id) then
    raise exception 'El partido no pertenece a ese torneo';
  end if;
  if new.team_id is not null and (tg_op = 'INSERT' or new.team_id is distinct from old.team_id)
     and not exists (select 1 from teams where id = new.team_id and tournament_id = new.tournament_id) then
    raise exception 'El equipo no pertenece a ese torneo';
  end if;
  if new.player_id is not null and (tg_op = 'INSERT' or new.player_id is distinct from old.player_id)
     and not exists (select 1 from players where id = new.player_id and tournament_id = new.tournament_id) then
    raise exception 'El jugador no pertenece a ese torneo';
  end if;
  return new;
end $$;
drop trigger if exists event_check on public.match_events;
create trigger event_check before insert or update on public.match_events
  for each row execute function public.check_event();

-- Los colores se usan en estilos de la página: solo se admite #rrggbb.
alter table public.teams drop constraint if exists teams_color_check;
alter table public.teams add constraint teams_color_check check (color ~ '^#[0-9a-fA-F]{6}$');
alter table public.clubs drop constraint if exists clubs_color_check;
alter table public.clubs add constraint clubs_color_check check (color ~ '^#[0-9a-fA-F]{6}$');

-- ---------------------------------------------------------------------
-- 7. RPC: buscar usuario por correo (para invitar staff o delegados)
--    Devuelve solo id y nombre; el correo nunca sale de auth.users.
-- ---------------------------------------------------------------------
-- Máximo 20 búsquedas por hora y cuenta, para que nadie pruebe listas de correos.
create table if not exists public.email_lookups (
  user_id uuid not null references public.profiles(id) on delete cascade,
  found_id uuid references public.profiles(id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists email_lookups_idx on public.email_lookups(user_id, at);
alter table public.email_lookups enable row level security;   -- sin políticas: solo la usa la función
revoke all on public.email_lookups from anon, authenticated;

-- Devuelve siempre un objeto ({"id": null} si no hay cuenta): así un fallo de búsqueda no
-- se puede convertir en un error que deshaga el conteo.
drop function if exists public.find_user_by_email(text);
create function public.find_user_by_email(p_email text)
returns jsonb
language plpgsql volatile security definer set search_path = public, auth as $$
declare hit record;
begin
  if not (public.can_create_tournament() or exists (
      select 1 from tournament_staff where user_id = auth.uid() and role = 'collaborator')) then
    raise exception 'Sin permiso';
  end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  delete from email_lookups where user_id = auth.uid() and at < now() - interval '1 hour';
  if not public.is_admin() and (select count(*) from email_lookups where user_id = auth.uid()) >= 20 then
    raise exception 'Demasiadas búsquedas por correo. Intenta de nuevo en una hora.';
  end if;
  select p.id, p.full_name into hit
    from auth.users u join public.profiles p on p.id = u.id
    where lower(u.email) = lower(trim(p_email))
    limit 1;
  insert into email_lookups (user_id, found_id) values (auth.uid(), hit.id);
  return jsonb_build_object('id', hit.id, 'full_name', hit.full_name);
end $$;

-- Solo se puede invitar (staff o delegado) a alguien que se acaba de buscar por su correo.
-- Sin esto, bastaría un id cualquiera para vincular a una persona y leer su nombre.
create or replace function public.check_invited()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  col constant text := tg_argv[0];
  who constant uuid := (to_jsonb(new) ->> col)::uuid;
begin
  if who is null or auth.uid() is null or who = auth.uid() or public.is_admin() then return new; end if;
  if tg_op = 'UPDATE' and who is not distinct from (to_jsonb(old) ->> col)::uuid then return new; end if;
  if not exists (select 1 from email_lookups
                 where user_id = auth.uid() and found_id = who and at > now() - interval '1 hour') then
    raise exception 'Busca primero a la persona por su correo';
  end if;
  return new;
end $$;
drop trigger if exists staff_invited on public.tournament_staff;
create trigger staff_invited before insert or update on public.tournament_staff
  for each row execute function public.check_invited('user_id');
drop trigger if exists delegate_invited on public.teams;
create trigger delegate_invited before insert or update on public.teams
  for each row execute function public.check_invited('delegate_id');

-- RPC: listado de cuentas para administradores (incluye correo).
-- Nombres para mostrar (organizador, staff y delegados). Solo id y nombre, y solo de
-- personas relacionadas con un torneo que quien pregunta puede ver o gestionar.
create or replace function public.people_names(p_ids uuid[])
returns table (id uuid, full_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name from profiles p
  where p.id = any(p_ids) and (
    p.id = auth.uid() or public.is_admin()
    or exists (select 1 from tournaments t where t.owner_id = p.id and public.can_view_tournament(t.id))
    or exists (select 1 from tournament_staff s where s.user_id = p.id and public.can_score_tournament(s.tournament_id))
    or exists (select 1 from teams x where x.delegate_id = p.id and public.can_score_tournament(x.tournament_id))
  );
$$;
revoke execute on function public.people_names(uuid[]) from public;
grant execute on function public.people_names(uuid[]) to anon, authenticated;

create or replace function public.admin_list_users()
returns table (id uuid, email text, full_name text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then
    raise exception 'Solo administradores';
  end if;
  return query
    select p.id, u.email::text, p.full_name, p.role, p.created_at
    from public.profiles p join auth.users u on u.id = p.id
    order by p.created_at desc;
end $$;

revoke execute on function public.find_user_by_email(text) from public, anon;
grant execute on function public.find_user_by_email(text) to authenticated;
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

-- RPC: ¿está libre esta dirección de liga? Solo responde sí o no.
create or replace function public.league_slug_available(p_slug text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and not exists (select 1 from leagues where slug = p_slug);
$$;
revoke execute on function public.league_slug_available(text) from public, anon;
grant execute on function public.league_slug_available(text) to authenticated;

-- Hora del servidor: los cronómetros en vivo la usan para que todos vean el mismo minuto.
create or replace function public.server_now()
returns timestamptz language sql stable as $$ select now() $$;
grant execute on function public.server_now() to anon, authenticated;

-- Suma atómica al marcador desde la mesa en vivo: dos dispositivos a la vez no se pisan.
-- SECURITY INVOKER: se aplican las mismas reglas RLS que a un UPDATE normal (solo staff que anota).
create or replace function public.live_bump_score(p_match uuid, p_home int, p_away int)
returns setof public.matches language sql security invoker set search_path = public as $$
  update public.matches
     set home_score = greatest(0, coalesce(home_score, 0) + p_home),
         away_score = greatest(0, coalesce(away_score, 0) + p_away)
   where id = p_match
  returning *;
$$;
revoke execute on function public.live_bump_score(uuid, int, int) from public, anon;
grant execute on function public.live_bump_score(uuid, int, int) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Políticas RLS
-- ---------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.tournaments       enable row level security;
alter table public.tournament_staff  enable row level security;
alter table public.leagues           enable row level security;
alter table public.clubs             enable row level security;
alter table public.athletes          enable row level security;
alter table public.athlete_private   enable row level security;
alter table public.phases            enable row level security;
alter table public.teams             enable row level security;
alter table public.players           enable row level security;
alter table public.matches           enable row level security;
alter table public.match_events      enable row level security;

-- Borra políticas previas para poder re-ejecutar el script.
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
    and tablename in ('profiles','tournaments','tournament_staff','teams','players','matches','match_events',
                      'leagues','clubs','athletes','athlete_private','phases')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles: cada quien ve y edita el suyo. Los nombres de otras personas salen de people_names().
create policy profiles_read   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- tournaments
-- Las dos primeras condiciones leen la propia fila: al crear un torneo, la función
-- todavía no lo ve y el alta fallaría al devolver la fila nueva.
create policy t_read   on public.tournaments for select
  using (is_public or owner_id = auth.uid() or public.can_view_tournament(id));
create policy t_insert on public.tournaments for insert
  with check (public.can_create_tournament() and owner_id = auth.uid());
create policy t_update on public.tournaments for update
  using (public.can_manage_tournament(id)) with check (public.can_manage_tournament(id));
create policy t_delete on public.tournaments for delete using (public.is_tournament_owner(id));

-- leagues: públicas para todos; las gestiona su dueño.
create policy l_read   on public.leagues for select using (is_public or owner_id = auth.uid() or public.is_admin());
create policy l_insert on public.leagues for insert
  with check (public.can_create_tournament() and owner_id = auth.uid());
create policy l_update on public.leagues for update
  using (owner_id = auth.uid() or public.is_admin()) with check (owner_id = auth.uid() or public.is_admin());
create policy l_delete on public.leagues for delete using (owner_id = auth.uid() or public.is_admin());

-- clubs: equipos reutilizables, privados de quien los creó.
create policy c_read   on public.clubs for select using (owner_id = auth.uid() or public.is_admin());
create policy c_insert on public.clubs for insert
  with check (public.can_create_tournament() and owner_id = auth.uid());
create policy c_update on public.clubs for update
  using (owner_id = auth.uid() or public.is_admin()) with check (owner_id = auth.uid() or public.is_admin());
create policy c_delete on public.clubs for delete using (owner_id = auth.uid() or public.is_admin());

-- athletes y athlete_private: SOLO quien gestiona la liga. Ni colaboradores, ni delegados, ni público.
create policy a_all  on public.athletes for all to authenticated
  using (public.can_manage_league(league_id)) with check (public.can_manage_league(league_id));
create policy ap_all on public.athlete_private for all to authenticated
  using (public.can_manage_league(league_id)) with check (public.can_manage_league(league_id));

-- phases
create policy ph_read   on public.phases for select using (public.can_view_tournament(tournament_id));
create policy ph_insert on public.phases for insert with check (public.can_manage_tournament(tournament_id));
create policy ph_update on public.phases for update
  using (public.can_manage_tournament(tournament_id)) with check (public.can_manage_tournament(tournament_id));
create policy ph_delete on public.phases for delete using (public.can_manage_tournament(tournament_id));

-- tournament_staff: lo ve el staff del torneo; solo el dueño lo gestiona.
create policy s_read   on public.tournament_staff for select
  using (user_id = auth.uid() or public.can_score_tournament(tournament_id));
create policy s_write  on public.tournament_staff for insert
  with check (public.is_tournament_owner(tournament_id));
create policy s_update on public.tournament_staff for update
  using (public.is_tournament_owner(tournament_id));
create policy s_delete on public.tournament_staff for delete
  using (public.is_tournament_owner(tournament_id) or user_id = auth.uid());

-- teams
create policy tm_read   on public.teams for select using (public.can_view_tournament(tournament_id));
create policy tm_insert on public.teams for insert with check (public.can_manage_tournament(tournament_id));
create policy tm_update on public.teams for update
  using (public.can_manage_tournament(tournament_id)) with check (public.can_manage_tournament(tournament_id));
create policy tm_delete on public.teams for delete using (public.can_manage_tournament(tournament_id));

-- players: gestor del torneo o delegado del equipo.
create policy p_read   on public.players for select using (public.can_view_tournament(tournament_id));
create policy p_insert on public.players for insert
  with check (public.can_manage_tournament(tournament_id) or public.is_team_delegate(team_id));
create policy p_update on public.players for update
  using (public.can_manage_tournament(tournament_id) or public.is_team_delegate(team_id))
  with check (public.can_manage_tournament(tournament_id) or public.is_team_delegate(team_id));
create policy p_delete on public.players for delete
  using (public.can_manage_tournament(tournament_id) or public.is_team_delegate(team_id));

-- matches: el gestor crea/borra; el anotador puede actualizar (resultado).
create policy m_read   on public.matches for select using (public.can_view_tournament(tournament_id));
create policy m_insert on public.matches for insert with check (public.can_manage_tournament(tournament_id));
create policy m_update on public.matches for update
  using (public.can_score_tournament(tournament_id)) with check (public.can_score_tournament(tournament_id));
create policy m_delete on public.matches for delete using (public.can_manage_tournament(tournament_id));

-- match_events: gestor o anotador.
create policy e_read   on public.match_events for select using (public.can_view_tournament(tournament_id));
create policy e_insert on public.match_events for insert with check (public.can_score_tournament(tournament_id));
create policy e_update on public.match_events for update
  using (public.can_score_tournament(tournament_id)) with check (public.can_score_tournament(tournament_id));
create policy e_delete on public.match_events for delete using (public.can_score_tournament(tournament_id));

-- ---------------------------------------------------------------------
-- 9. Tiempo real (partidos en vivo)
--    Publica los cambios de partidos y eventos en Supabase Realtime.
--    Realtime respeta las políticas RLS: nadie recibe cambios de torneos privados ajenos.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'matches') then
    alter publication supabase_realtime add table public.matches;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_events') then
    alter publication supabase_realtime add table public.match_events;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. Imágenes (escudos, logos y portadas)
--     Lectura pública; cada cuenta solo escribe en su propia carpeta.
--     No subas aquí documentos de identidad: este espacio es público.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 1048576, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists media_insert on storage.objects;
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists media_delete on storage.objects;
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- 11. Primer administrador
--    Regístrate en la app y luego ejecuta (cambiando el correo):
--
--    update public.profiles set role = 'admin'
--    where id = (select id from auth.users where email = 'tu-correo@ejemplo.com');
--
--    (Desde el SQL Editor no hay usuario de sesión (auth.uid() es null),
--     así que el trigger de protección lo permite.)
-- ---------------------------------------------------------------------
