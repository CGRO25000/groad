-- Groad : comptes détaillés, consentements, offres et abonnements.
--
-- Suite de 20261230090000_groad_init.sql (une migration déjà appliquée ne se modifie jamais).
-- Tout passe encore par des fonctions (« RPC ») ; les tables restent fermées aux rôles anon et authenticated.
--
--  * profiles       : profil détaillé facultatif (âge, genre, pays, usages), qui n'existe que si la personne a donné son accord.
--  * consents       : registre horodaté et versionné des accords (conditions, confidentialité, âge, statistiques, profil détaillé, nouveautés).
--  * plans, subscriptions, entitlement_grants, billing_events : de quoi faire payer plus tard sans refaire la base.
--    Rien n'est payant aujourd'hui : le plan « free » donne déjà toutes les fonctions.

-- ============================================================================================================================
-- Profil détaillé
-- ============================================================================================================================

alter table public.profiles
  add column if not exists birth_year smallint check (birth_year between 1900 and 2100),
  add column if not exists gender text check (gender in ('female', 'male', 'non_binary', 'other', 'undisclosed')),
  add column if not exists country text check (country ~ '^[A-Z]{2}$'),
  add column if not exists activities text[] check (activities <@ array['4x4', 'moto', 'quad', 'vtt', 'rando']::text[] and cardinality(activities) between 1 and 5),
  add column if not exists riding_frequency text check (riding_frequency in ('rarely', 'monthly', 'weekly', 'daily')),
  add column if not exists purposes text[] check (purposes <@ array['leisure', 'sport', 'touring', 'work', 'training', 'safety']::text[] and cardinality(purposes) between 1 and 6),
  add column if not exists terms_version text,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists privacy_version text,
  add column if not exists privacy_accepted_at timestamptz,
  add column if not exists age_confirmed_at timestamptz,
  add column if not exists analytics_opt_in boolean not null default false,
  add column if not exists demographics_opt_in boolean not null default false,
  add column if not exists marketing_opt_in boolean not null default false,
  add column if not exists active_days integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

comment on column public.profiles.birth_year is 'Année de naissance (facultatif, 16 ans minimum). Jamais la date complète.';
comment on column public.profiles.demographics_opt_in is 'Accord pour le profil détaillé : sans lui, les colonnes âge, genre, pays, usages restent vides (contrainte ci-dessous).';
comment on column public.profiles.active_days is 'Nombre de jours distincts où l''application a été ouverte avec ce compte.';

-- Aucune donnée détaillée sans accord, même par une écriture directe depuis le tableau de bord.
alter table public.profiles drop constraint if exists profiles_details_need_consent;
alter table public.profiles add constraint profiles_details_need_consent check (
  demographics_opt_in
  or (birth_year is null and gender is null and country is null and activities is null and riding_frequency is null and purposes is null));

-- Nom affiché : borné et nettoyé même quand il vient des métadonnées d'inscription.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into public.profiles (user_id, email, display_name)
  values (
    new.id, new.email,
    coalesce(nullif(private.clean_name(new.raw_user_meta_data ->> 'name'), ''), nullif(private.clean_name(split_part(coalesce(new.email, ''), '@', 1)), '')))
  on conflict (user_id) do nothing;
  return new;
end $$;

-- L'adresse du profil suit celle du compte quand elle change.
create or replace function private.sync_profile_email() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  update public.profiles set email = new.email, updated_at = now() where user_id = new.id;
  return new;
end $$;

drop trigger if exists groad_on_auth_user_email_changed on auth.users;
create trigger groad_on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function private.sync_profile_email();

-- Tranche d'âge pour les statistiques (jamais l'âge exact).
create or replace function private.age_band(p_birth_year smallint) returns text
language sql stable as $$
  select case
    when p_birth_year is null then null
    when extract(year from now())::integer - p_birth_year < 18 then '16-17'
    when extract(year from now())::integer - p_birth_year < 25 then '18-24'
    when extract(year from now())::integer - p_birth_year < 35 then '25-34'
    when extract(year from now())::integer - p_birth_year < 45 then '35-44'
    when extract(year from now())::integer - p_birth_year < 55 then '45-54'
    when extract(year from now())::integer - p_birth_year < 65 then '55-64'
    else '65+'
  end
$$;

-- ============================================================================================================================
-- Consentements
-- ============================================================================================================================

create table if not exists public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('terms', 'privacy', 'age', 'analytics', 'demographics', 'marketing')),
  version text not null check (version ~ '^[A-Za-z0-9._-]{1,32}$'),
  granted boolean not null,
  -- Empreinte salée de l'adresse IP : preuve de l'accord sans garder l'adresse.
  client_key text,
  created_at timestamptz not null default now()
);
comment on table public.consents is 'Registre des accords : une ligne par décision, jamais modifiée. La dernière ligne de chaque type fait foi.';
create index if not exists consents_user_idx on public.consents (user_id, kind, created_at desc);
alter table public.consents enable row level security;

-- Enregistre un accord (ou son retrait) et met le profil à jour. Retirer le profil détaillé efface les données concernées.
create or replace function public.record_consent(p_kind text, p_version text, p_granted boolean) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
  v_version text := private.clean_text(p_version, 32);
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  if p_kind is null or p_kind not in ('terms', 'privacy', 'age', 'analytics', 'demographics', 'marketing')
     or p_granted is null or v_version !~ '^[A-Za-z0-9._-]{1,32}$' then
    return private.err('invalid');
  end if;
  -- Conditions, confidentialité et âge ne se retirent pas : on ferme le compte.
  if p_kind in ('terms', 'privacy', 'age') and not p_granted then
    return private.err('invalid');
  end if;
  if not private.rate_hit('consent:' || v_uid::text, 60, interval '1 hour') then
    return private.err('rate_limited');
  end if;

  insert into public.profiles (user_id, email)
  select id, email from auth.users where id = v_uid
  on conflict (user_id) do nothing;

  insert into public.consents (user_id, kind, version, granted, client_key)
  values (v_uid, p_kind, v_version, p_granted, private.client_key());

  update public.profiles set
    terms_version = case when p_kind = 'terms' then v_version else terms_version end,
    terms_accepted_at = case when p_kind = 'terms' then now() else terms_accepted_at end,
    privacy_version = case when p_kind = 'privacy' then v_version else privacy_version end,
    privacy_accepted_at = case when p_kind = 'privacy' then now() else privacy_accepted_at end,
    age_confirmed_at = case when p_kind = 'age' then now() else age_confirmed_at end,
    analytics_opt_in = case when p_kind = 'analytics' then p_granted else analytics_opt_in end,
    demographics_opt_in = case when p_kind = 'demographics' then p_granted else demographics_opt_in end,
    marketing_opt_in = case when p_kind = 'marketing' then p_granted else marketing_opt_in end,
    birth_year = case when p_kind = 'demographics' and not p_granted then null else birth_year end,
    gender = case when p_kind = 'demographics' and not p_granted then null else gender end,
    country = case when p_kind = 'demographics' and not p_granted then null else country end,
    activities = case when p_kind = 'demographics' and not p_granted then null else activities end,
    riding_frequency = case when p_kind = 'demographics' and not p_granted then null else riding_frequency end,
    purposes = case when p_kind = 'demographics' and not p_granted then null else purposes end,
    updated_at = now()
  where user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================================================================================
-- Offres et abonnements (rien n'est payant aujourd'hui)
-- ============================================================================================================================

create table if not exists public.plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null,
  -- Plus le rang est haut, plus l'offre donne de droits : c'est la meilleure offre en cours qui s'applique.
  rank smallint not null default 0,
  -- Identifiants des fonctions incluses, « * » pour toutes. Changer cette liste change les droits sans publier l'application.
  features jsonb not null default '["*"]' check (jsonb_typeof(features) = 'array'),
  created_at timestamptz not null default now()
);
comment on table public.plans is 'Catalogue des offres. « free » est l''offre de départ de tout le monde ; elle inclut aujourd''hui toutes les fonctions.';
alter table public.plans enable row level security;
insert into public.plans (id, name, rank, features) values ('free', 'Gratuit', 0, '["*"]'), ('pro', 'Pro', 10, '["*"]')
on conflict (id) do nothing;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  -- Reste en place sans identité à la suppression du compte : les écritures comptables se conservent.
  user_id uuid references auth.users (id) on delete set null,
  plan_id text not null references public.plans (id),
  status text not null check (status in ('trialing', 'active', 'past_due', 'paused', 'canceled', 'expired')),
  provider text not null check (provider in ('google_play', 'app_store', 'stripe', 'manual')),
  provider_ref text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_end timestamptz,
  cancel_at_period_end boolean not null default false,
  grace_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.subscriptions is 'Abonnements, écrits par le service de paiement (Google Play, App Store, Stripe) via une fonction serveur ; jamais par l''application.';
create unique index if not exists subscriptions_provider_ref_idx on public.subscriptions (provider, provider_ref) where provider_ref is not null;
create index if not exists subscriptions_user_idx on public.subscriptions (user_id);
alter table public.subscriptions enable row level security;

-- Droits accordés à la main : membres fondateurs, essais, offres promotionnelles, geste commercial.
create table if not exists public.entitlement_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id),
  reason text not null check (reason in ('founder', 'promo', 'beta', 'support', 'other')),
  note text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists entitlement_grants_user_idx on public.entitlement_grants (user_id);
alter table public.entitlement_grants enable row level security;

-- Évènements reçus des services de paiement : l'identifiant de l'évènement évite de traiter deux fois le même.
create table if not exists public.billing_events (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('google_play', 'app_store', 'stripe')),
  event_id text not null,
  type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (provider, event_id)
);
alter table public.billing_events enable row level security;

-- Offre qui s'applique à une personne (ou à tout le monde si p_uid est nul) : abonnement en cours, sinon droit accordé, sinon « free ».
create or replace function private.entitlements_for(p_uid uuid) returns jsonb
language sql stable set search_path = public, private as $$
  select jsonb_build_object(
    'plan', c.id,
    'name', c.name,
    'status', c.status,
    'source', c.source,
    'validUntil', private.ms(c.valid_until),
    'cancelAtPeriodEnd', c.cancel_at_period_end,
    'features', c.features)
  from (
    select pl.id, pl.name, pl.rank, pl.features, s.status::text as status, 'subscription'::text as source, 1 as pref,
           case when s.status = 'past_due' then coalesce(s.grace_until, s.current_period_end) else coalesce(s.current_period_end, s.trial_end) end as valid_until,
           s.cancel_at_period_end
    from public.subscriptions s
    join public.plans pl on pl.id = s.plan_id
    where p_uid is not null and s.user_id = p_uid and (
      (s.status in ('active', 'trialing') and (coalesce(s.current_period_end, s.trial_end) is null or coalesce(s.current_period_end, s.trial_end) > now()))
      or (s.status = 'past_due' and coalesce(s.grace_until, s.current_period_end) > now()))
    union all
    select pl.id, pl.name, pl.rank, pl.features, 'active'::text, 'grant'::text, 2, g.ends_at, false
    from public.entitlement_grants g
    join public.plans pl on pl.id = g.plan_id
    where p_uid is not null and g.user_id = p_uid and g.starts_at <= now() and (g.ends_at is null or g.ends_at > now())
    union all
    select pl.id, pl.name, pl.rank, pl.features, 'active'::text, 'default'::text, 3, null::timestamptz, false
    from public.plans pl
    where pl.id = 'free'
  ) c
  order by c.rank desc, c.pref asc
  limit 1
$$;

-- Droits de la personne connectée, ou ceux de l'offre gratuite sans compte : l'application s'en sert pour savoir quelles fonctions ouvrir.
create or replace function public.my_entitlements() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select private.entitlements_for(auth.uid())
$$;

-- ============================================================================================================================
-- Profil : lecture, modification, export
-- ============================================================================================================================

-- Modifie le profil. p_patch ne contient que ce qui change ; null efface. Les champs détaillés exigent l'accord « demographics ».
create or replace function public.update_my_profile(p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
  p public.profiles;
  v_this_year integer := extract(year from now())::integer;
  v_name text;
  v_birth smallint;
  v_gender text;
  v_country text;
  v_activities text[];
  v_frequency text;
  v_purposes text[];
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  if jsonb_typeof(p_patch) is distinct from 'object' then
    return private.err('invalid');
  end if;
  if not private.rate_hit('prof:' || v_uid::text, 30, interval '1 hour') then
    return private.err('rate_limited');
  end if;
  select * into p from public.profiles where user_id = v_uid for update;
  if not found then
    return private.err('not_found');
  end if;

  v_name := p.display_name;
  v_birth := p.birth_year;
  v_gender := p.gender;
  v_country := p.country;
  v_activities := p.activities;
  v_frequency := p.riding_frequency;
  v_purposes := p.purposes;

  if p_patch ? 'display_name' then
    if jsonb_typeof(p_patch -> 'display_name') <> 'string' then
      return private.err('invalid');
    end if;
    v_name := private.clean_name(p_patch ->> 'display_name');
    if v_name = '' then
      return private.err('invalid');
    end if;
  end if;

  if p_patch ? 'birth_year' then
    if jsonb_typeof(p_patch -> 'birth_year') = 'null' then
      v_birth := null;
    elsif jsonb_typeof(p_patch -> 'birth_year') = 'number' and (p_patch ->> 'birth_year') ~ '^[0-9]{4}$' then
      v_birth := (p_patch ->> 'birth_year')::smallint;
      if v_birth < 1900 then
        return private.err('invalid');
      end if;
      if v_birth > v_this_year - 16 then
        return private.err('too_young');
      end if;
    else
      return private.err('invalid');
    end if;
  end if;

  if p_patch ? 'gender' then
    if jsonb_typeof(p_patch -> 'gender') = 'null' then
      v_gender := null;
    elsif jsonb_typeof(p_patch -> 'gender') = 'string' and (p_patch ->> 'gender') in ('female', 'male', 'non_binary', 'other', 'undisclosed') then
      v_gender := p_patch ->> 'gender';
    else
      return private.err('invalid');
    end if;
  end if;

  if p_patch ? 'country' then
    if jsonb_typeof(p_patch -> 'country') = 'null' then
      v_country := null;
    elsif jsonb_typeof(p_patch -> 'country') = 'string' and (p_patch ->> 'country') ~ '^[A-Za-z]{2}$' then
      v_country := upper(p_patch ->> 'country');
    else
      return private.err('invalid');
    end if;
  end if;

  if p_patch ? 'activities' then
    if jsonb_typeof(p_patch -> 'activities') = 'null' then
      v_activities := null;
    elsif jsonb_typeof(p_patch -> 'activities') = 'array' and jsonb_array_length(p_patch -> 'activities') <= 5 then
      select array_agg(distinct e order by e) into v_activities from jsonb_array_elements_text(p_patch -> 'activities') as t (e);
      if v_activities is not null and not (v_activities <@ array['4x4', 'moto', 'quad', 'vtt', 'rando']::text[]) then
        return private.err('invalid');
      end if;
    else
      return private.err('invalid');
    end if;
  end if;

  if p_patch ? 'riding_frequency' then
    if jsonb_typeof(p_patch -> 'riding_frequency') = 'null' then
      v_frequency := null;
    elsif jsonb_typeof(p_patch -> 'riding_frequency') = 'string' and (p_patch ->> 'riding_frequency') in ('rarely', 'monthly', 'weekly', 'daily') then
      v_frequency := p_patch ->> 'riding_frequency';
    else
      return private.err('invalid');
    end if;
  end if;

  if p_patch ? 'purposes' then
    if jsonb_typeof(p_patch -> 'purposes') = 'null' then
      v_purposes := null;
    elsif jsonb_typeof(p_patch -> 'purposes') = 'array' and jsonb_array_length(p_patch -> 'purposes') <= 6 then
      select array_agg(distinct e order by e) into v_purposes from jsonb_array_elements_text(p_patch -> 'purposes') as t (e);
      if v_purposes is not null and not (v_purposes <@ array['leisure', 'sport', 'touring', 'work', 'training', 'safety']::text[]) then
        return private.err('invalid');
      end if;
    else
      return private.err('invalid');
    end if;
  end if;

  if not p.demographics_opt_in
     and (v_birth is not null or v_gender is not null or v_country is not null or v_activities is not null or v_frequency is not null or v_purposes is not null) then
    return private.err('consent_required');
  end if;

  update public.profiles set
    display_name = v_name, birth_year = v_birth, gender = v_gender, country = v_country,
    activities = v_activities, riding_frequency = v_frequency, purposes = v_purposes, updated_at = now()
  where user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- Tout ce que l'application affiche du compte : profil, accords en vigueur et offre.
create or replace function public.get_my_profile() returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
  p public.profiles;
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  select * into p from public.profiles where user_id = v_uid;
  if not found then
    return private.err('not_found');
  end if;
  return jsonb_build_object(
    'email', p.email,
    'displayName', p.display_name,
    'createdAt', private.ms(p.created_at),
    'details', jsonb_build_object(
      'birthYear', p.birth_year,
      'gender', p.gender,
      'country', p.country,
      'activities', coalesce(to_jsonb(p.activities), '[]'::jsonb),
      'ridingFrequency', p.riding_frequency,
      'purposes', coalesce(to_jsonb(p.purposes), '[]'::jsonb)),
    'consents', jsonb_build_object(
      'terms', case when p.terms_version is null then null else jsonb_build_object('version', p.terms_version, 'at', private.ms(p.terms_accepted_at)) end,
      'privacy', case when p.privacy_version is null then null else jsonb_build_object('version', p.privacy_version, 'at', private.ms(p.privacy_accepted_at)) end,
      'age', case when p.age_confirmed_at is null then null else jsonb_build_object('at', private.ms(p.age_confirmed_at)) end,
      'analytics', p.analytics_opt_in,
      'demographics', p.demographics_opt_in,
      'marketing', p.marketing_opt_in),
    'entitlements', private.entitlements_for(v_uid));
end $$;

-- Droit à la portabilité : tout ce que le service garde sur la personne, dans un seul document.
create or replace function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  if not private.rate_hit('export:' || v_uid::text, 5, interval '1 day') then
    return private.err('rate_limited');
  end if;
  return jsonb_build_object(
    'exportedAt', private.ms(now()),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'createdAt', private.ms(u.created_at)) from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(p) - 'user_id' from public.profiles p where p.user_id = v_uid),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'version', c.version, 'granted', c.granted, 'at', private.ms(c.created_at)) order by c.id)
                          from public.consents c where c.user_id = v_uid), '[]'::jsonb),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('plan', s.plan_id, 'status', s.status, 'provider', s.provider, 'periodEnd', private.ms(s.current_period_end), 'cancelAtPeriodEnd', s.cancel_at_period_end, 'createdAt', private.ms(s.created_at)) order by s.created_at)
                               from public.subscriptions s where s.user_id = v_uid), '[]'::jsonb),
    'grants', coalesce((select jsonb_agg(jsonb_build_object('plan', g.plan_id, 'reason', g.reason, 'from', private.ms(g.starts_at), 'until', private.ms(g.ends_at)) order by g.created_at)
                        from public.entitlement_grants g where g.user_id = v_uid), '[]'::jsonb),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('kind', f.kind, 'message', f.message, 'status', f.status, 'at', private.ms(f.created_at)) order by f.id)
                          from public.feedback f where f.user_id = v_uid), '[]'::jsonb),
    'usageEvents', coalesce((select jsonb_agg(jsonb_build_object('name', e.name, 'props', e.props, 'at', private.ms(e.created_at)) order by e.id)
                             from (select * from public.usage_events where user_id = v_uid order by id desc limit 5000) e), '[]'::jsonb));
end $$;

-- Activité : un jour de plus à chaque nouveau jour d'ouverture.
create or replace function public.touch_profile(p_platform text default null, p_app text default null, p_locale text default null) returns jsonb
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
    set active_days = public.profiles.active_days + case when public.profiles.last_seen_at::date < now()::date then 1 else 0 end,
        last_seen_at = now(),
        platform = coalesce(excluded.platform, public.profiles.platform),
        app_version = coalesce(excluded.app_version, public.profiles.app_version),
        locale = coalesce(excluded.locale, public.profiles.locale);
  return jsonb_build_object('ok', true);
end $$;

-- Suppression demandée par la personne : refusée tant qu'un abonnement payant se renouvelle (le résilier d'abord), sinon tout disparaît
-- sauf les écritures de paiement, qui perdent seulement leur identité.
create or replace function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return private.err('unauthorized');
  end if;
  if exists (
    select 1 from public.subscriptions s
    where s.user_id = v_uid and s.provider <> 'manual' and s.status in ('active', 'trialing', 'past_due') and not s.cancel_at_period_end) then
    return private.err('active_subscription');
  end if;
  delete from public.usage_events where user_id = v_uid;
  update public.feedback set user_id = null where user_id = v_uid;
  delete from auth.users where id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================================================================================
-- Accès de l'API
-- ============================================================================================================================

revoke all on table public.consents, public.plans, public.subscriptions, public.entitlement_grants, public.billing_events from anon, authenticated;

revoke all on function public.record_consent(text, text, boolean), public.update_my_profile(jsonb), public.get_my_profile(), public.export_my_data(), public.my_entitlements() from public, anon, authenticated;
grant execute on function public.record_consent(text, text, boolean) to authenticated;
grant execute on function public.update_my_profile(jsonb) to authenticated;
grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.my_entitlements() to anon, authenticated;

-- ============================================================================================================================
-- Administration (schéma « admin », non exposé par l'API)
-- ============================================================================================================================

-- Mêmes colonnes qu'avant, suivies des nouvelles.
create or replace view admin.users as
  select u.id, u.email, u.created_at, u.last_sign_in_at, p.last_seen_at, p.platform, p.app_version, p.locale,
         p.display_name, p.active_days, private.age_band(p.birth_year) as age_band, p.birth_year, p.gender, p.country,
         p.activities, p.riding_frequency, p.purposes, p.terms_version,
         p.analytics_opt_in, p.demographics_opt_in, p.marketing_opt_in,
         private.entitlements_for(u.id) ->> 'plan' as plan
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  order by u.created_at desc;

-- Répartition des profils détaillés (seulement les personnes qui ont donné leur accord). Avant de la partager hors du projet, masquer les groupes de moins de 5.
create or replace view admin.demographics as
  select 'age'::text as dimension, private.age_band(birth_year) as value, count(*) as users
    from public.profiles where demographics_opt_in and birth_year is not null group by 2
  union all
  select 'gender', gender, count(*) from public.profiles where demographics_opt_in and gender is not null group by 2
  union all
  select 'country', country, count(*) from public.profiles where demographics_opt_in and country is not null group by 2
  union all
  select 'activity', a, count(*) from public.profiles, unnest(activities) as a where demographics_opt_in group by 2
  union all
  select 'frequency', riding_frequency, count(*) from public.profiles where demographics_opt_in and riding_frequency is not null group by 2
  union all
  select 'purpose', x, count(*) from public.profiles, unnest(purposes) as x where demographics_opt_in group by 2;

create or replace view admin.consents_summary as
  select count(*) as accounts,
         count(*) filter (where terms_version is not null) as accepted_terms,
         count(*) filter (where analytics_opt_in) as analytics,
         count(*) filter (where demographics_opt_in) as demographics,
         count(*) filter (where marketing_opt_in) as marketing
  from public.profiles;

create or replace view admin.signups_daily as
  select created_at::date as day, count(*) as signups from auth.users group by 1 order by 1 desc;

create or replace view admin.plan_summary as
  select private.entitlements_for(u.id) ->> 'plan' as plan, private.entitlements_for(u.id) ->> 'source' as source, count(*) as users
  from auth.users u group by 1, 2 order by users desc;

create or replace view admin.subscriptions_overview as
  select s.id, u.email, s.plan_id, s.status, s.provider, s.current_period_end, s.cancel_at_period_end, s.created_at
  from public.subscriptions s left join auth.users u on u.id = s.user_id
  order by s.created_at desc;

-- Accorde une offre à la main : select admin.grant_plan('<id du compte>', 'pro', 30, 'promo', 'essai gratuit'); sans durée, le droit ne se termine pas.
create or replace function admin.grant_plan(p_user uuid, p_plan text, p_days integer default null, p_reason text default 'other', p_note text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'Compte inconnu : %', p_user;
  end if;
  insert into public.entitlement_grants (user_id, plan_id, reason, note, ends_at)
  values (p_user, p_plan, p_reason, p_note, case when p_days is null then null else now() + make_interval(days => p_days) end)
  returning id into v_id;
  return v_id;
end $$;
