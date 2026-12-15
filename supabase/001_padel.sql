-- De Blå Mænd padel: tables (no direct API access; everything via RPC functions)
create table public.padel_players (
  id serial primary key,
  name text not null unique,
  pass_hash text,
  is_admin boolean not null default false,
  active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table public.padel_sessions (
  token uuid primary key default gen_random_uuid(),
  player_id int not null references public.padel_players(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create table public.padel_matches (
  id serial primary key,
  match_date date not null,
  match_time text,
  opponent text not null,
  location text,
  home boolean not null default true,
  note text,
  lineup_published boolean not null default false,
  result text,
  created_at timestamptz not null default now()
);
create table public.padel_signups (
  match_id int not null references public.padel_matches(id) on delete cascade,
  player_id int not null references public.padel_players(id) on delete cascade,
  status text not null check (status in ('ja','nej','maaske')),
  updated_at timestamptz not null default now(),
  primary key (match_id, player_id)
);
create table public.padel_lineups (
  match_id int not null references public.padel_matches(id) on delete cascade,
  round int not null check (round between 1 and 2),
  dbl int not null check (dbl between 1 and 3),
  slot int not null check (slot between 1 and 2),
  player_id int not null references public.padel_players(id) on delete cascade,
  primary key (match_id, round, dbl, slot)
);
create index on public.padel_sessions(player_id);
create index on public.padel_signups(player_id);
create index on public.padel_lineups(player_id);

alter table public.padel_players enable row level security;
alter table public.padel_sessions enable row level security;
alter table public.padel_matches enable row level security;
alter table public.padel_signups enable row level security;
alter table public.padel_lineups enable row level security;
revoke all on public.padel_players, public.padel_sessions, public.padel_matches, public.padel_signups, public.padel_lineups from anon, authenticated;

insert into public.padel_players(name, is_admin) values
 ('Ulrik',false),('Henrik K',true),('Frederik',false),('Ken',false),('Rasmus',false),
 ('Jesper R',false),('Niels',false),('Henrik O',false),('Steffen',false),('Nicolaj',false);

-- helpers
create or replace function public.padel_auth(p_token uuid)
returns public.padel_players language plpgsql security definer set search_path = public as $$
declare p public.padel_players;
begin
  select pl.* into p from padel_sessions s join padel_players pl on pl.id = s.player_id
   where s.token = p_token and pl.active and s.last_seen > now() - interval '120 days';
  if p.id is null then raise exception 'Ikke logget ind' using errcode = '28000'; end if;
  update padel_sessions set last_seen = now() where token = p_token and last_seen < now() - interval '1 hour';
  return p;
end $$;

create or replace function public.padel_admin(p_token uuid)
returns public.padel_players language plpgsql security definer set search_path = public as $$
declare p public.padel_players;
begin
  p := padel_auth(p_token);
  if not p.is_admin then raise exception 'Kun for admin' using errcode = '42501'; end if;
  return p;
end $$;

-- public: list names for the login screen
create or replace function public.padel_player_names()
returns table(id int, name text, has_password boolean) language sql security definer set search_path = public as $$
  select id, name, pass_hash is not null from padel_players where active order by name;
$$;

-- login (first login sets the password)
create or replace function public.padel_login(p_player_id int, p_password text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare p public.padel_players; t uuid; first boolean := false;
begin
  select * into p from padel_players where id = p_player_id and active;
  if p.id is null then raise exception 'Ukendt spiller'; end if;
  if p.locked_until is not null and p.locked_until > now() then
    raise exception 'For mange forkerte forsøg. Prøv igen om lidt.';
  end if;
  if coalesce(length(p_password),0) < 4 then raise exception 'Adgangskoden skal være mindst 4 tegn'; end if;
  if p.pass_hash is null then
    update padel_players set pass_hash = crypt(p_password, gen_salt('bf')), failed_attempts = 0 where id = p.id;
    first := true;
  elsif p.pass_hash <> crypt(p_password, p.pass_hash) then
    update padel_players set failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' else null end
     where id = p.id;
    raise exception 'Forkert adgangskode';
  else
    update padel_players set failed_attempts = 0, locked_until = null where id = p.id;
  end if;
  insert into padel_sessions(player_id) values (p.id) returning token into t;
  return json_build_object('token', t, 'id', p.id, 'name', p.name, 'is_admin', p.is_admin, 'first', first);
end $$;

create or replace function public.padel_logout(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from padel_sessions where token = p_token;
$$;

create or replace function public.padel_change_password(p_token uuid, p_old text, p_new text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare p public.padel_players;
begin
  p := padel_auth(p_token);
  if p.pass_hash <> crypt(p_old, p.pass_hash) then raise exception 'Den nuværende adgangskode er forkert'; end if;
  if coalesce(length(p_new),0) < 4 then raise exception 'Adgangskoden skal være mindst 4 tegn'; end if;
  update padel_players set pass_hash = crypt(p_new, gen_salt('bf')) where id = p.id;
  delete from padel_sessions where player_id = p.id and token <> p_token;
end $$;

-- all data for a logged-in player
create or replace function public.padel_data(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare me public.padel_players;
begin
  me := padel_auth(p_token);
  return json_build_object(
    'me', json_build_object('id', me.id, 'name', me.name, 'is_admin', me.is_admin),
    'players', coalesce((select json_agg(json_build_object('id', id, 'name', name, 'active', active,
                 'has_password', pass_hash is not null) order by name) from padel_players
                 where active or me.is_admin), '[]'),
    'matches', coalesce((select json_agg(json_build_object('id', id, 'date', match_date, 'time', match_time,
                 'opponent', opponent, 'location', location, 'home', home, 'note', note,
                 'published', lineup_published, 'result', result) order by match_date, match_time) from padel_matches), '[]'),
    'signups', coalesce((select json_agg(json_build_object('match_id', match_id, 'player_id', player_id, 'status', status))
                 from padel_signups), '[]'),
    'lineups', coalesce((select json_agg(json_build_object('match_id', l.match_id, 'round', l.round, 'dbl', l.dbl,
                 'slot', l.slot, 'player_id', l.player_id))
                 from padel_lineups l join padel_matches m on m.id = l.match_id
                 where m.lineup_published or me.is_admin), '[]')
  );
end $$;

create or replace function public.padel_set_signup(p_token uuid, p_match_id int, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.padel_players;
begin
  me := padel_auth(p_token);
  if p_status is null or p_status = '' then
    delete from padel_signups where match_id = p_match_id and player_id = me.id;
  else
    insert into padel_signups(match_id, player_id, status) values (p_match_id, me.id, p_status)
    on conflict (match_id, player_id) do update set status = excluded.status, updated_at = now();
  end if;
end $$;

-- admin
create or replace function public.padel_save_match(p_token uuid, p_match json)
returns int language plpgsql security definer set search_path = public as $$
declare mid int;
begin
  perform padel_admin(p_token);
  if coalesce(p_match->>'opponent','') = '' or coalesce(p_match->>'date','') = '' then
    raise exception 'Dato og modstander skal udfyldes';
  end if;
  if (p_match->>'id') is null then
    insert into padel_matches(match_date, match_time, opponent, location, home, note, result)
    values ((p_match->>'date')::date, nullif(p_match->>'time',''), p_match->>'opponent', nullif(p_match->>'location',''),
            coalesce((p_match->>'home')::boolean, true), nullif(p_match->>'note',''), nullif(p_match->>'result',''))
    returning id into mid;
  else
    mid := (p_match->>'id')::int;
    update padel_matches set match_date = (p_match->>'date')::date, match_time = nullif(p_match->>'time',''),
      opponent = p_match->>'opponent', location = nullif(p_match->>'location',''),
      home = coalesce((p_match->>'home')::boolean, true), note = nullif(p_match->>'note',''),
      result = nullif(p_match->>'result','')
     where id = mid;
  end if;
  return mid;
end $$;

create or replace function public.padel_delete_match(p_token uuid, p_match_id int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform padel_admin(p_token);
  delete from padel_matches where id = p_match_id;
end $$;

-- p_slots: [{round,dbl,slot,player_id}]
create or replace function public.padel_save_lineup(p_token uuid, p_match_id int, p_slots json, p_published boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform padel_admin(p_token);
  delete from padel_lineups where match_id = p_match_id;
  insert into padel_lineups(match_id, round, dbl, slot, player_id)
  select p_match_id, (e->>'round')::int, (e->>'dbl')::int, (e->>'slot')::int, (e->>'player_id')::int
    from json_array_elements(coalesce(p_slots,'[]')) e where (e->>'player_id') is not null;
  update padel_matches set lineup_published = coalesce(p_published,false) where id = p_match_id;
end $$;

create or replace function public.padel_admin_signup(p_token uuid, p_match_id int, p_player_id int, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform padel_admin(p_token);
  if p_status is null or p_status = '' then
    delete from padel_signups where match_id = p_match_id and player_id = p_player_id;
  else
    insert into padel_signups(match_id, player_id, status) values (p_match_id, p_player_id, p_status)
    on conflict (match_id, player_id) do update set status = excluded.status, updated_at = now();
  end if;
end $$;

create or replace function public.padel_add_player(p_token uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform padel_admin(p_token);
  if coalesce(trim(p_name),'') = '' then raise exception 'Navn mangler'; end if;
  insert into padel_players(name) values (trim(p_name))
  on conflict (name) do update set active = true;
end $$;

create or replace function public.padel_update_player(p_token uuid, p_player_id int, p_name text, p_active boolean, p_reset_password boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me public.padel_players;
begin
  me := padel_admin(p_token);
  if p_player_id = me.id and p_active = false then raise exception 'Du kan ikke deaktivere dig selv'; end if;
  update padel_players set name = coalesce(nullif(trim(p_name),''), name), active = coalesce(p_active, active),
    pass_hash = case when p_reset_password then null else pass_hash end,
    failed_attempts = case when p_reset_password then 0 else failed_attempts end,
    locked_until = case when p_reset_password then null else locked_until end
   where id = p_player_id;
  if p_reset_password or p_active = false then delete from padel_sessions where player_id = p_player_id; end if;
end $$;

-- only the API-facing functions are callable from the site
revoke execute on function public.padel_auth(uuid), public.padel_admin(uuid) from public, anon, authenticated;

-- 002: wrong password returns {error} instead of raising, so the failed-attempt counter is kept
-- (see migration padel_login_lockout_fix in Supabase)
