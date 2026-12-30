-- Groad : base de données (Supabase / PostgreSQL).
--
-- L'application ne lit ni n'écrit les tables directement : tout passe par des fonctions (« RPC ») qui valident, limitent le débit et
-- écrivent. Les tables sont fermées aux rôles anon et authenticated ; on les consulte depuis le tableau de bord Supabase (Table Editor,
-- SQL Editor) ou via les vues du schéma « admin ».

create schema if not exists private;
create schema if not exists admin;
revoke all on schema private from public, anon, authenticated;
revoke all on schema admin from public, anon, authenticated;

-- Tout objet créé ensuite dans public reste fermé aux rôles de l'API tant qu'on ne l'ouvre pas explicitement.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

-- ============================================================================================================================
-- Outils internes
-- ============================================================================================================================

create table private.config (
  key text primary key,
  value text not null
);
-- Sel des empreintes d'adresse IP (limitation de débit) : l'adresse elle-même n'est jamais gardée.
insert into private.config (key, value) values ('ip_salt', gen_random_uuid()::text);

create table private.rate_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);

-- Vrai tant que le seau n'a pas dépassé sa limite dans la fenêtre.
create function private.rate_hit(p_bucket text, p_limit integer, p_window interval) returns boolean
language plpgsql as $$
declare
  v_hits integer;
begin
  insert into private.rate_limits as r (bucket, window_start, hits)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update
    set hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning r.hits into v_hits;
  if random() < 0.02 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end $$;

-- Empreinte de l'appelant (adresse IP salée puis hachée), pour limiter le débit sans garder l'adresse.
create function private.client_key() returns text
language plpgsql stable as $$
declare
  v_headers jsonb;
  v_ip text;
  v_salt text;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := coalesce(split_part(coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'x-real-ip', 'unknown'), ',', 1), 'unknown');
  select value into v_salt from private.config where key = 'ip_salt';
  return left(encode(sha256(convert_to(v_salt || '|' || btrim(v_ip), 'utf8')), 'hex'), 32);
end $$;

-- Texte sans caractères de contrôle, espaces de bord retirés, longueur bornée.
create function private.clean_text(p text, p_max integer) returns text
language sql immutable as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), p_max)
$$;

-- Nom affiché d'un partage : sans balises ni sauts de ligne, espaces réduits.
create function private.clean_name(p text) returns text
language sql immutable as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\x01-\x1f\x7f<>]', ' ', 'g'), '\s+', ' ', 'g')), 60)
$$;

create function private.ms(p timestamptz) returns bigint
language sql immutable as $$
  select round(extract(epoch from p) * 1000)::bigint
$$;

create function private.jnum(p jsonb, p_key text) returns numeric
language sql immutable as $$
  select case when jsonb_typeof(p -> p_key) = 'number' then (p ->> p_key)::numeric end
$$;

-- Jeton secret en base64url (122 bits d'aléa par tranche de 16 octets, tirés du générateur cryptographique de PostgreSQL).
create function private.random_token(p_bytes integer) returns text
language sql volatile as $$
  select translate(
    rtrim(replace(encode(decode(string_agg(replace(gen_random_uuid()::text, '-', ''), ''), 'hex'), 'base64'), E'\n', ''), '='),
    '+/', '-_')
  from generate_series(1, ceil(p_bytes / 16.0)::integer)
$$;

create function private.hash_key(p text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(p, 'utf8')), 'hex')
$$;

create function private.err(p_code text) returns jsonb
language sql immutable as $$
  select jsonb_build_object('error', p_code)
$$;

-- ============================================================================================================================
-- Comptes
-- ============================================================================================================================

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  platform text,
  app_version text,
  locale text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
comment on table public.profiles is 'Un profil par compte en ligne (créé à l''inscription).';
alter table public.profiles enable row level security;
create policy profiles_select_own on public.profiles for select to authenticated using (user_id = auth.uid());
grant select on public.profiles to authenticated;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into public.profiles (user_id, email, display_name)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger groad_on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function public.touch_profile(p_platform text default null, p_app text default null, p_locale text default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  insert into public.profiles (user_id, email, platform, app_version, locale)
  values (v_uid, (select email from auth.users where id = v_uid), nullif(private.clean_text(p_platform, 20), ''), nullif(private.clean_text(p_app, 40), ''), nullif(private.clean_text(p_locale, 20), ''))
  on conflict (user_id) do update
    set last_seen_at = now(),
        platform = coalesce(excluded.platform, public.profiles.platform),
        app_version = coalesce(excluded.app_version, public.profiles.app_version),
        locale = coalesce(excluded.locale, public.profiles.locale);
  return jsonb_build_object('ok', true);
end $$;

-- Suppression du compte demandée par la personne elle-même : le compte, son profil et ses statistiques disparaissent.
create function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  delete from public.usage_events where user_id = v_uid;
  update public.feedback set user_id = null where user_id = v_uid;
  delete from auth.users where id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================================================================================
-- Suggestions et rapports de plantage
-- ============================================================================================================================

create table public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('idea', 'problem', 'other', 'crash')),
  message text not null,
  contact text,
  client_created_at timestamptz,
  tech jsonb,
  user_id uuid references auth.users (id) on delete set null,
  device_id uuid,
  status text not null default 'new' check (status in ('new', 'read', 'done', 'ignored')),
  note text
);
comment on table public.feedback is 'Suggestions, problèmes et rapports de plantage. Changer « status » et ajouter une « note » depuis le Table Editor.';
create index feedback_status_idx on public.feedback (status, created_at desc);
alter table public.feedback enable row level security;

create function public.submit_feedback(
  p_kind text,
  p_message text,
  p_contact text default null,
  p_created_at bigint default null,
  p_app jsonb default null,
  p_device uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_message text := private.clean_text(p_message, 2000);
  v_contact text := nullif(private.clean_text(p_contact, 120), '');
  v_tech jsonb := '{}'::jsonb;
  v_key text;
begin
  if p_kind is null or p_kind not in ('idea', 'problem', 'other', 'crash') or char_length(v_message) < 10 then
    return private.err('invalid');
  end if;
  if not private.rate_hit('fb:' || private.client_key(), 5, interval '1 hour') then
    return private.err('rate_limited');
  end if;

  if jsonb_typeof(p_app) = 'object' then
    foreach v_key in array array['app', 'browser', 'screen', 'language', 'platform'] loop
      if jsonb_typeof(p_app -> v_key) = 'string' then
        v_tech := v_tech || jsonb_build_object(v_key, private.clean_text(p_app ->> v_key, 300));
      end if;
    end loop;
    foreach v_key in array array['online', 'installed'] loop
      if jsonb_typeof(p_app -> v_key) = 'boolean' then
        v_tech := v_tech || jsonb_build_object(v_key, (p_app ->> v_key)::boolean);
      end if;
    end loop;
  end if;

  insert into public.feedback (kind, message, contact, client_created_at, tech, user_id, device_id)
  values (
    p_kind, v_message, v_contact,
    case when p_created_at between 0 and 4102444800000 then to_timestamp(p_created_at / 1000.0) end,
    nullif(v_tech, '{}'::jsonb), auth.uid(), p_device);
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================================================================================
-- Statistiques d'usage (envoyées seulement si la personne les a acceptées)
-- ============================================================================================================================

create table public.usage_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (name ~ '^[a-z][a-z0-9_.:-]{0,59}$'),
  props jsonb,
  app_version text,
  platform text
);
comment on table public.usage_events is 'Événements d''usage anonymes (jamais de position ni de contenu). device_id : identifiant aléatoire de l''installation.';
create index usage_events_created_idx on public.usage_events (created_at);
create index usage_events_name_idx on public.usage_events (name, created_at);
alter table public.usage_events enable row level security;

create function public.log_events(p_device uuid, p_app text default null, p_platform text default null, p_events jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_event jsonb;
  v_name text;
  v_props jsonb;
  v_at timestamptz;
  v_app text := nullif(private.clean_text(p_app, 40), '');
  v_platform text := nullif(private.clean_text(p_platform, 20), '');
  v_stored integer := 0;
begin
  if p_device is null or jsonb_typeof(p_events) <> 'array' then
    return private.err('invalid');
  end if;
  if jsonb_array_length(p_events) not between 1 and 50 then
    return private.err('invalid');
  end if;
  if not private.rate_hit('ev:' || p_device::text, 120, interval '1 hour')
     or not private.rate_hit('evip:' || private.client_key(), 600, interval '1 hour') then
    return private.err('rate_limited');
  end if;

  for v_event in select * from jsonb_array_elements(p_events) loop
    v_name := case when jsonb_typeof(v_event) = 'object' then v_event ->> 'name' end;
    continue when v_name is null or v_name !~ '^[a-z][a-z0-9_.:-]{0,59}$';
    v_props := v_event -> 'props';
    if coalesce(jsonb_typeof(v_props), '') <> 'object' or length(v_props::text) > 1000 then
      v_props := null;
    end if;
    v_at := case
      when private.jnum(v_event, 'at') is not null and abs(private.jnum(v_event, 'at') - extract(epoch from now()) * 1000) < 172800000
        then to_timestamp(private.jnum(v_event, 'at') / 1000.0)
      else now()
    end;
    insert into public.usage_events (created_at, device_id, user_id, name, props, app_version, platform)
    values (v_at, p_device, auth.uid(), v_name, v_props, v_app, v_platform);
    v_stored := v_stored + 1;
  end loop;
  return jsonb_build_object('ok', true, 'stored', v_stored);
end $$;

-- ============================================================================================================================
-- Suivi en direct
-- ============================================================================================================================

create table public.live_sessions (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{22}$'),
  key_hash text not null,
  name text not null default '',
  route jsonb,
  pos_lng double precision,
  pos_lat double precision,
  pos_accuracy integer,
  pos_speed double precision,
  pos_heading integer,
  pos_at timestamptz,
  return_by timestamptz,
  started_at timestamptz not null default now(),
  updated_at timestamptz,
  ended_at timestamptz,
  last_write_at timestamptz,
  expires_at timestamptz not null
);
comment on table public.live_sessions is 'Partages de position en direct. L''identifiant est le lien secret du lecteur, key_hash l''empreinte de la clé d''écriture.';
create index live_sessions_expires_idx on public.live_sessions (expires_at);
alter table public.live_sessions enable row level security;

create function private.route_valid(p jsonb) returns boolean
language plpgsql immutable as $$
declare
  v_point jsonb;
  v_count integer;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return true;
  end if;
  if jsonb_typeof(p) <> 'array' then
    return false;
  end if;
  v_count := jsonb_array_length(p);
  if v_count < 2 or v_count > 1000 then
    return false;
  end if;
  for v_point in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(v_point) <> 'array' then
      return false;
    end if;
    if jsonb_array_length(v_point) < 2 or jsonb_typeof(v_point -> 0) <> 'number' or jsonb_typeof(v_point -> 1) <> 'number' then
      return false;
    end if;
    if abs((v_point ->> 0)::numeric) > 180 or abs((v_point ->> 1)::numeric) > 90 then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- Tracé réduit à ses deux premières valeurs par point, à 1 m près.
create function private.route_round(p jsonb) returns jsonb
language sql immutable as $$
  select case
    when p is null or jsonb_typeof(p) = 'null' then null
    else (select jsonb_agg(jsonb_build_array(round((t.pt ->> 0)::numeric, 5), round((t.pt ->> 1)::numeric, 5)) order by t.ord)
          from jsonb_array_elements(p) with ordinality as t (pt, ord))
  end
$$;

create function private.live_expired(s public.live_sessions) returns boolean
language sql stable as $$
  select now() > s.expires_at or now() - s.started_at > interval '25 hours'
$$;

create function private.live_snapshot(s public.live_sessions) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'name', s.name,
    'route', s.route,
    'position', case when s.pos_at is null then null else jsonb_build_object(
      'lng', s.pos_lng, 'lat', s.pos_lat, 'accuracy', s.pos_accuracy, 'speed', s.pos_speed, 'heading', s.pos_heading, 'at', private.ms(s.pos_at)) end,
    'returnBy', private.ms(s.return_by),
    'ended', s.ended_at is not null,
    'startedAt', private.ms(s.started_at),
    'updatedAt', private.ms(s.updated_at),
    'now', private.ms(now()))
$$;

-- Heure de retour annoncée : absente (ni changée ni effacée), nulle (effacée) ou un nombre de ms à moins de 7 jours d'ici.
create function private.return_by_valid(p jsonb) returns boolean
language sql stable as $$
  select case
    when p is null or jsonb_typeof(p) = 'null' then true
    when jsonb_typeof(p) = 'number' then abs((p #>> '{}')::numeric - extract(epoch from now()) * 1000) <= 604800000
    else false
  end
$$;

create function public.live_create(p_name text default '', p_route jsonb default null, p_return_by jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_id text;
  v_key text;
begin
  if not private.route_valid(p_route) or not private.return_by_valid(p_return_by) then
    return private.err('invalid');
  end if;
  if not private.rate_hit('live:' || private.client_key(), 20, interval '1 hour') then
    return private.err('rate_limited');
  end if;
  delete from public.live_sessions where expires_at < now();

  v_id := private.random_token(16);
  v_key := private.random_token(32);
  insert into public.live_sessions (id, key_hash, name, route, return_by, expires_at)
  values (
    v_id, private.hash_key(v_key), private.clean_name(p_name), private.route_round(p_route),
    case when jsonb_typeof(p_return_by) = 'number' then to_timestamp((p_return_by #>> '{}')::numeric / 1000.0) end,
    now() + interval '12 hours');
  return jsonb_build_object('id', v_id, 'key', v_key);
end $$;

-- p_body : { position, route?, returnBy? } ; « route » et « returnBy » absents = inchangés, nuls = effacés.
create function public.live_update(p_id text, p_key text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  s public.live_sessions;
  v_pos jsonb;
  v_lng numeric;
  v_lat numeric;
  v_at numeric;
  v_accuracy numeric;
  v_speed numeric;
  v_heading numeric;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{22}$' then
    return private.err('not_found');
  end if;
  if p_key is null or p_key = '' then
    return private.err('unauthorized');
  end if;
  select * into s from public.live_sessions where id = p_id for update;
  if not found or private.live_expired(s) then
    delete from public.live_sessions where id = p_id and private.live_expired(live_sessions);
    return private.err('not_found');
  end if;
  if s.key_hash <> private.hash_key(p_key) or s.ended_at is not null then
    return private.err('forbidden');
  end if;
  if s.last_write_at is not null and now() - s.last_write_at < interval '2 seconds' then
    return private.err('rate_limited');
  end if;

  if jsonb_typeof(p_body) <> 'object' then
    return private.err('invalid');
  end if;
  v_pos := p_body -> 'position';
  if jsonb_typeof(v_pos) <> 'object' then
    return private.err('invalid');
  end if;
  v_lng := private.jnum(v_pos, 'lng');
  v_lat := private.jnum(v_pos, 'lat');
  v_at := private.jnum(v_pos, 'at');
  v_accuracy := coalesce(private.jnum(v_pos, 'accuracy'), 0);
  v_speed := private.jnum(v_pos, 'speed');
  v_heading := private.jnum(v_pos, 'heading');
  if v_lng is null or v_lat is null or v_at is null or abs(v_lng) > 180 or abs(v_lat) > 90
     or abs(v_at - extract(epoch from now()) * 1000) > 86400000
     or v_accuracy < 0 or v_accuracy > 100000
     or (v_speed is not null and (v_speed < 0 or v_speed > 200))
     or (v_heading is not null and (v_heading < 0 or v_heading > 360))
     or (jsonb_typeof(v_pos -> 'speed') not in ('number', 'null') and v_pos ? 'speed')
     or (jsonb_typeof(v_pos -> 'heading') not in ('number', 'null') and v_pos ? 'heading') then
    return private.err('invalid');
  end if;
  if (p_body ? 'route' and not private.route_valid(p_body -> 'route'))
     or (p_body ? 'returnBy' and not private.return_by_valid(p_body -> 'returnBy')) then
    return private.err('invalid');
  end if;

  update public.live_sessions set
    pos_lng = round(v_lng, 5),
    pos_lat = round(v_lat, 5),
    pos_accuracy = round(v_accuracy),
    pos_speed = round(v_speed, 1),
    pos_heading = round(v_heading),
    pos_at = to_timestamp(round(v_at) / 1000.0),
    updated_at = now(),
    last_write_at = now(),
    expires_at = now() + interval '12 hours',
    route = case when p_body ? 'route' then private.route_round(p_body -> 'route') else route end,
    return_by = case
      when not (p_body ? 'returnBy') then return_by
      when jsonb_typeof(p_body -> 'returnBy') = 'number' then to_timestamp(round((p_body ->> 'returnBy')::numeric) / 1000.0)
      else null
    end
  where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create function public.live_end(p_id text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  s public.live_sessions;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{22}$' then
    return private.err('not_found');
  end if;
  if p_key is null or p_key = '' then
    return private.err('unauthorized');
  end if;
  select * into s from public.live_sessions where id = p_id for update;
  if not found or private.live_expired(s) then
    return private.err('not_found');
  end if;
  if s.key_hash <> private.hash_key(p_key) or s.ended_at is not null then
    return private.err('forbidden');
  end if;
  -- La position s'efface tout de suite ; la ligne reste une heure pour que le lecteur voie « partage terminé ».
  update public.live_sessions set
    pos_lng = null, pos_lat = null, pos_accuracy = null, pos_speed = null, pos_heading = null, pos_at = null,
    route = null, ended_at = now(), expires_at = now() + interval '1 hour'
  where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create function public.live_read(p_id text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  s public.live_sessions;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{22}$' then
    return private.err('not_found');
  end if;
  select * into s from public.live_sessions where id = p_id;
  if not found or private.live_expired(s) then
    return private.err('not_found');
  end if;
  return private.live_snapshot(s);
end $$;

-- Sortie de groupe : plusieurs partages d'un coup, null pour un partage terminé ou inconnu.
create function public.live_read_group(p_ids text[]) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_shares jsonb := '{}'::jsonb;
  v_id text;
  s public.live_sessions;
begin
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) not between 1 and 10
     or (select count(distinct x) from unnest(p_ids) as x) <> array_length(p_ids, 1)
     or exists (select 1 from unnest(p_ids) as x where x is null or x !~ '^[A-Za-z0-9_-]{22}$') then
    return private.err('invalid');
  end if;
  foreach v_id in array p_ids loop
    select * into s from public.live_sessions where id = v_id;
    v_shares := v_shares || jsonb_build_object(v_id, case when found and not private.live_expired(s) then private.live_snapshot(s) end);
  end loop;
  return jsonb_build_object('now', private.ms(now()), 'shares', v_shares);
end $$;

-- ============================================================================================================================
-- Synchronisation chiffrée (la sauvegarde est chiffrée sur l'appareil : le serveur ne garde que des octets illisibles)
-- ============================================================================================================================

create table public.sync_backups (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{22}$'),
  auth_hash text not null,
  iv text not null,
  data text not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);
comment on table public.sync_backups is 'Sauvegardes chiffrées de bout en bout. Rien n''y est lisible sans la phrase secrète de l''utilisateur.';
create index sync_backups_expires_idx on public.sync_backups (expires_at);
alter table public.sync_backups enable row level security;

create function public.sync_put(p_id text, p_auth text, p_iv text, p_data text, p_version integer default 1) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  s public.sync_backups;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{22}$' then
    return private.err('not_found');
  end if;
  if p_auth is null or p_auth = '' then
    return private.err('unauthorized');
  end if;
  if p_iv is null or p_data is null or char_length(p_iv) > 64 or p_iv !~ '^[A-Za-z0-9+/]+={0,2}$' then
    return private.err('invalid');
  end if;
  -- 8 Mo de données, en base64 (4/3 de la taille).
  if char_length(p_data) > 11184812 then
    return private.err('too_big');
  end if;
  if p_data !~ '^[A-Za-z0-9+/]+={0,2}$' then
    return private.err('invalid');
  end if;
  if not private.rate_hit('sync:' || p_id, 60, interval '1 hour') then
    return private.err('rate_limited');
  end if;

  select * into s from public.sync_backups where id = p_id for update;
  if found and s.expires_at > now() and s.auth_hash <> private.hash_key(p_auth) then
    return private.err('forbidden');
  end if;
  insert into public.sync_backups (id, auth_hash, iv, data, version, updated_at, expires_at)
  values (p_id, private.hash_key(p_auth), p_iv, p_data, coalesce(p_version, 1), now(), now() + interval '365 days')
  on conflict (id) do update
    set auth_hash = excluded.auth_hash, iv = excluded.iv, data = excluded.data, version = excluded.version,
        updated_at = excluded.updated_at, expires_at = excluded.expires_at;
  return jsonb_build_object('updatedAt', private.ms(now()));
end $$;

create function public.sync_get(p_id text, p_auth text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  s public.sync_backups;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{22}$' then
    return private.err('not_found');
  end if;
  if p_auth is null or p_auth = '' then
    return private.err('unauthorized');
  end if;
  select * into s from public.sync_backups where id = p_id;
  if not found or s.expires_at <= now() then
    return private.err('not_found');
  end if;
  if s.auth_hash <> private.hash_key(p_auth) then
    return private.err('forbidden');
  end if;
  return jsonb_build_object('iv', s.iv, 'data', s.data, 'version', s.version, 'updatedAt', private.ms(s.updated_at));
end $$;

create function public.sync_delete(p_id text, p_auth text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  s public.sync_backups;
begin
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{22}$' then
    return private.err('not_found');
  end if;
  if p_auth is null or p_auth = '' then
    return private.err('unauthorized');
  end if;
  select * into s from public.sync_backups where id = p_id for update;
  if not found or s.expires_at <= now() then
    return private.err('not_found');
  end if;
  if s.auth_hash <> private.hash_key(p_auth) then
    return private.err('forbidden');
  end if;
  delete from public.sync_backups where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================================================================================
-- Accès de l'API : seules ces fonctions sont ouvertes aux rôles anon et authenticated
-- ============================================================================================================================

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles to authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function public.submit_feedback(text, text, text, bigint, jsonb, uuid) to anon, authenticated;
grant execute on function public.log_events(uuid, text, text, jsonb) to anon, authenticated;
grant execute on function public.live_create(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.live_update(text, text, jsonb) to anon, authenticated;
grant execute on function public.live_end(text, text) to anon, authenticated;
grant execute on function public.live_read(text) to anon, authenticated;
grant execute on function public.live_read_group(text[]) to anon, authenticated;
grant execute on function public.sync_put(text, text, text, text, integer) to anon, authenticated;
grant execute on function public.sync_get(text, text) to anon, authenticated;
grant execute on function public.sync_delete(text, text) to anon, authenticated;
grant execute on function public.touch_profile(text, text, text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- ============================================================================================================================
-- Administration : vues du schéma « admin » (non exposé par l'API), à ouvrir depuis le tableau de bord Supabase
-- ============================================================================================================================

create view admin.users as
  select u.id, u.email, u.created_at, u.last_sign_in_at, p.last_seen_at, p.platform, p.app_version, p.locale
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  order by u.created_at desc;

create view admin.feedback_inbox as
  select f.id, f.created_at, f.kind, f.status, f.message, f.contact, u.email as user_email, f.tech, f.note
  from public.feedback f
  left join auth.users u on u.id = f.user_id
  order by (f.status = 'new') desc, f.created_at desc;

create view admin.daily_usage as
  select date_trunc('day', created_at)::date as day,
         count(distinct device_id) as devices,
         count(distinct user_id) as signed_in_users,
         count(*) as events
  from public.usage_events
  group by 1
  order by 1 desc;

create view admin.feature_usage as
  select name, count(*) as events, count(distinct device_id) as devices, max(created_at) as last_event
  from public.usage_events
  where created_at > now() - interval '30 days'
  group by name
  order by events desc;

create view admin.live_now as
  select id, name, started_at, updated_at, ended_at is not null as ended, pos_lat, pos_lng, pos_accuracy
  from public.live_sessions
  where expires_at > now()
  order by started_at desc;

-- Ménage à lancer de temps en temps (ou à planifier avec pg_cron, voir le README) : événements anciens, partages et sauvegardes périmés.
create function admin.purge_old_data(p_events_days integer default 400) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_events bigint;
  v_live bigint;
  v_sync bigint;
begin
  delete from public.usage_events where created_at < now() - make_interval(days => p_events_days);
  get diagnostics v_events = row_count;
  delete from public.live_sessions where expires_at < now();
  get diagnostics v_live = row_count;
  delete from public.sync_backups where expires_at < now();
  get diagnostics v_sync = row_count;
  delete from private.rate_limits where window_start < now() - interval '1 day';
  return jsonb_build_object('events', v_events, 'live', v_live, 'sync', v_sync);
end $$;
