import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Les migrations de supabase/migrations sont jouées dans PostgreSQL (PGlite) avec de faux rôles et un faux schéma « auth » à la manière de Supabase.
const migrations = import.meta.glob('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const PRELUDE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}',
    created_at timestamptz not null default now(),
    last_sign_in_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

let db: PGlite;

type Role = 'anon' | 'authenticated';
type Json = Record<string, unknown>;

interface Caller {
  role?: Role;
  sub?: string;
  ip?: string;
}

// Appelle une fonction de l'API comme le ferait PostgREST : rôle de la requête, jeton (sub) et en-têtes.
async function rpc(fn: string, args: Record<string, unknown> = {}, caller: Caller = {}): Promise<Json> {
  const role = caller.role ?? 'anon';
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)`, [caller.sub ?? '', JSON.stringify({ 'x-forwarded-for': caller.ip ?? '10.0.0.1' })]);
  await db.exec(`set role ${role}`);
  try {
    const names = Object.keys(args);
    const values = names.map((n) => (args[n] !== null && typeof args[n] === 'object' && !Array.isArray(args[n]) ? JSON.stringify(args[n]) : args[n]));
    const call = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`;
    const result = await db.query<{ r: Json }>(call, values);
    return result.rows[0].r;
  } finally {
    await db.exec('reset role');
  }
}

const admin = async <T = Json>(sql: string, params: unknown[] = []): Promise<T[]> => (await db.query<T>(sql, params)).rows;

const KEY = /^[A-Za-z0-9_-]+$/;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(PRELUDE);
  for (const file of Object.keys(migrations).sort()) await db.exec(migrations[file]);
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe('accès : les tables et les schémas internes sont fermés aux rôles de l\'API', () => {
  it.each(['anon', 'authenticated'] as const)('%s ne lit aucune table', async (role) => {
    await db.exec(`set role ${role}`);
    try {
      for (const table of ['public.feedback', 'public.usage_events', 'public.live_sessions', 'public.sync_backups', 'private.config', 'private.rate_limits', 'admin.users']) {
        await expect(db.query(`select * from ${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(db.query(`insert into public.feedback (kind, message) values ('idea', 'une idée directe')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select private.hash_key('x')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select admin.purge_old_data()`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  });

  it('les fonctions réservées aux comptes ne s\'ouvrent pas aux anonymes', async () => {
    await db.exec('set role anon');
    try {
      await expect(db.query('select public.delete_my_account()')).rejects.toThrow(/permission denied/);
      await expect(db.query('select public.touch_profile()')).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  });
});

describe('suggestions et rapports de plantage', () => {
  it('enregistre une suggestion, ne garde que les informations techniques connues et bornées', async () => {
    const reply = await rpc('submit_feedback', {
      p_kind: 'idea',
      p_message: '  Ajouter un mode nuit plus sombre\u0007  ',
      p_contact: ' moi@example.org ',
      p_created_at: 1_760_000_000_000,
      p_app: { app: '0.2.0', browser: 'x'.repeat(500), online: true, installed: 'oui', inconnu: 'secret' },
      p_device: '6f1d0e6a-6a1b-4b6a-9d55-0c2f7bd0a111',
    }, { ip: '1.1.1.1' });
    expect(reply).toEqual({ ok: true });
    const [row] = await admin<{ kind: string; message: string; contact: string; tech: Json; status: string; user_id: string | null; created: string }>(
      `select kind, message, contact, tech, status, user_id, client_created_at::text as created from public.feedback order by id desc limit 1`);
    expect(row).toMatchObject({ kind: 'idea', message: 'Ajouter un mode nuit plus sombre', contact: 'moi@example.org', status: 'new', user_id: null });
    expect(row.tech).toMatchObject({ app: '0.2.0', online: true });
    expect((row.tech.browser as string).length).toBe(300);
    expect(row.tech).not.toHaveProperty('inconnu');
    expect(row.tech).not.toHaveProperty('installed');
    expect(row.created).toContain('2025-');
  });

  it('refuse un type inconnu ou un message trop court', async () => {
    expect(await rpc('submit_feedback', { p_kind: 'spam', p_message: 'un message assez long' }, { ip: '1.1.1.2' })).toEqual({ error: 'invalid' });
    expect(await rpc('submit_feedback', { p_kind: 'idea', p_message: 'court' }, { ip: '1.1.1.2' })).toEqual({ error: 'invalid' });
    expect(await rpc('submit_feedback', { p_kind: 'idea', p_message: '          ' }, { ip: '1.1.1.2' })).toEqual({ error: 'invalid' });
  });

  it('limite à 5 messages par heure et par adresse, sans bloquer les autres', async () => {
    const send = (ip: string) => rpc('submit_feedback', { p_kind: 'problem', p_message: 'Un problème assez détaillé' }, { ip });
    for (let i = 0; i < 5; i++) expect(await send('2.2.2.2')).toEqual({ ok: true });
    expect(await send('2.2.2.2')).toEqual({ error: 'rate_limited' });
    expect(await send('2.2.2.3')).toEqual({ ok: true });
    const keys = await admin<{ bucket: string }>(`select bucket from private.rate_limits where bucket like 'fb:%'`);
    expect(keys.every((k) => !k.bucket.includes('2.2.2.2'))).toBe(true);
  });

  it('rattache la suggestion au compte connecté', async () => {
    const [{ id }] = await admin<{ id: string }>(`insert into auth.users (email) values ('fb@example.org') returning id`);
    await rpc('submit_feedback', { p_kind: 'crash', p_message: 'TypeError: x is undefined' }, { role: 'authenticated', sub: id, ip: '3.3.3.3' });
    const [row] = await admin<{ user_id: string; kind: string }>(`select user_id, kind from public.feedback where kind = 'crash' order by id desc limit 1`);
    expect(row).toEqual({ user_id: id, kind: 'crash' });
  });
});

describe('statistiques d\'usage', () => {
  const device = '0b9d3a52-7a8c-4e0b-9f0e-2f4f1f3c9a01';

  it('enregistre les événements valides et ignore les autres', async () => {
    const now = Date.now();
    const reply = await rpc('log_events', {
      p_device: device,
      p_app: '0.2.0',
      p_platform: 'android',
      p_events: [
        { name: 'app_open', at: now },
        { name: 'nav_start', at: now - 1000, props: { activity: 'moto' } },
        { name: 'Mauvais Nom', at: now },
        { name: 'trop_gros', props: { texte: 'x'.repeat(2000) } },
        { name: 'ancien', at: now - 10 * 86_400_000 },
        'pas un objet',
        { props: { sans: 'nom' } },
      ],
    }, { ip: '4.4.4.4' });
    expect(reply).toEqual({ ok: true, stored: 4 });
    const rows = await admin<{ name: string; props: Json | null; platform: string; app_version: string; user_id: string | null; recent: boolean }>(
      `select name, props, platform, app_version, user_id, created_at > now() - interval '1 minute' as recent from public.usage_events where device_id = $1 order by id`, [device]);
    expect(rows.map((r) => r.name)).toEqual(['app_open', 'nav_start', 'trop_gros', 'ancien']);
    expect(rows[1].props).toEqual({ activity: 'moto' });
    expect(rows[2].props).toBeNull();
    expect(rows[0]).toMatchObject({ platform: 'android', app_version: '0.2.0', user_id: null, recent: true });
    // Une heure très ancienne est remplacée par l'heure de réception.
    expect(rows[3].recent).toBe(true);
  });

  it('refuse un envoi vide, trop long ou sans appareil', async () => {
    expect(await rpc('log_events', { p_device: device, p_events: [] }, { ip: '4.4.4.5' })).toEqual({ error: 'invalid' });
    expect(await rpc('log_events', { p_device: device, p_events: { name: 'a' } }, { ip: '4.4.4.5' })).toEqual({ error: 'invalid' });
    expect(await rpc('log_events', { p_device: device, p_events: Array.from({ length: 51 }, () => ({ name: 'a' })) }, { ip: '4.4.4.5' })).toEqual({ error: 'invalid' });
  });

  it('limite le débit par appareil', async () => {
    const other = '7c1b5f0e-4a0d-4d5e-8a39-5b6a4a7c2b22';
    let last: Json = {};
    for (let i = 0; i < 121; i++) last = await rpc('log_events', { p_device: other, p_events: [{ name: 'tick' }] }, { ip: `5.5.${i % 200}.1` });
    expect(last).toEqual({ error: 'rate_limited' });
  }, 30_000);
});

describe('suivi en direct', () => {
  const position = (overrides: Json = {}) => ({ lng: 7.24761, lat: 47.13681, accuracy: 12.4, speed: 3.456, heading: 91.2, at: Date.now(), ...overrides });
  // Les mises à jour sont espacées d'au moins 2 s : on recule l'horloge du partage pour enchaîner les essais.
  const unthrottle = (id: string) => admin(`update public.live_sessions set last_write_at = now() - interval '1 minute' where id = $1`, [id]);

  async function create(args: Json = {}, ip = '6.6.6.6'): Promise<{ id: string; key: string }> {
    const reply = await rpc('live_create', args, { ip });
    expect(reply).toHaveProperty('id');
    return reply as { id: string; key: string };
  }

  it('crée un partage dont l\'identifiant et la clé ont la forme attendue par l\'application', async () => {
    const { id, key } = await create({ p_name: '  <b>Sortie</b>\n du  dimanche ', p_route: [[7.1, 47.2], [7.2, 47.3]] });
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(key).toMatch(KEY);
    expect(key.length).toBeGreaterThanOrEqual(16);
    expect(key.length).toBeLessThanOrEqual(128);
    expect(await create({}, '6.6.6.7')).not.toEqual({ id, key });
    const [row] = await admin<{ name: string; key_hash: string }>(`select name, key_hash from public.live_sessions where id = $1`, [id]);
    expect(row.name).toBe('b Sortie /b du dimanche');
    expect(row.key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.key_hash).not.toContain(key);
  });

  it('rend un instantané vide puis la position envoyée, arrondie', async () => {
    const { id, key } = await create({ p_name: 'Test' });
    const empty = await rpc('live_read', { p_id: id });
    expect(empty).toMatchObject({ name: 'Test', route: null, position: null, returnBy: null, ended: false, updatedAt: null });
    expect(typeof empty.now).toBe('number');

    const sent = position();
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: sent } })).toEqual({ ok: true });
    const snapshot = (await rpc('live_read', { p_id: id })) as Json & { position: Json; updatedAt: number };
    expect(snapshot.position).toEqual({ lng: 7.24761, lat: 47.13681, accuracy: 12, speed: 3.5, heading: 91, at: sent.at });
    expect(snapshot.updatedAt).toBeGreaterThan(0);
  });

  it('refuse une mauvaise clé, un partage inconnu et une position invalide', async () => {
    const { id, key } = await create();
    expect(await rpc('live_update', { p_id: id, p_key: 'autre', p_body: { position: position() } })).toEqual({ error: 'forbidden' });
    expect(await rpc('live_update', { p_id: id, p_key: '', p_body: { position: position() } })).toEqual({ error: 'unauthorized' });
    expect(await rpc('live_update', { p_id: 'A'.repeat(22), p_key: key, p_body: { position: position() } })).toEqual({ error: 'not_found' });
    expect(await rpc('live_update', { p_id: 'court', p_key: key, p_body: { position: position() } })).toEqual({ error: 'not_found' });
    for (const bad of [{ lng: 181 }, { lat: -91 }, { at: Date.now() - 3 * 86_400_000 }, { accuracy: -1 }, { speed: 500 }, { heading: 400 }, { lng: '7' }, { speed: 'vite' }]) {
      expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position(bad) } }), JSON.stringify(bad)).toEqual({ error: 'invalid' });
    }
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { route: [[1, 2]] } })).toEqual({ error: 'invalid' });
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position(), route: [[0, 0]] } })).toEqual({ error: 'invalid' });
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position(), returnBy: 'demain' } })).toEqual({ error: 'invalid' });
    expect(await rpc('live_read', { p_id: id })).toMatchObject({ position: null });
  });

  it('espace les mises à jour d\'au moins 2 secondes', async () => {
    const { id, key } = await create();
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } })).toEqual({ ok: true });
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } })).toEqual({ error: 'rate_limited' });
    await unthrottle(id);
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } })).toEqual({ ok: true });
  });

  it('garde, remplace ou efface le tracé et l\'heure de retour selon ce que contient la requête', async () => {
    const route = [[7.1, 47.2], [7.123456789, 47.3]];
    const returnBy = Date.now() + 3_600_000;
    const { id, key } = await create({ p_route: route, p_return_by: returnBy });
    const read = async () => (await rpc('live_read', { p_id: id })) as Json;

    expect(await read()).toMatchObject({ route: [[7.1, 47.2], [7.12346, 47.3]], returnBy });
    await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } });
    expect(await read()).toMatchObject({ route: [[7.1, 47.2], [7.12346, 47.3]], returnBy });

    await unthrottle(id);
    await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position(), route: null, returnBy: null } });
    expect(await read()).toMatchObject({ route: null, returnBy: null });

    await unthrottle(id);
    await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position(), route: [[8, 46], [8.5, 46.5]], returnBy: returnBy + 60_000 } });
    expect(await read()).toMatchObject({ route: [[8, 46], [8.5, 46.5]], returnBy: returnBy + 60_000 });
  });

  it('refuse un tracé ou une heure de retour invalides dès la création', async () => {
    expect(await rpc('live_create', { p_route: [[1, 2]] }, { ip: '6.6.7.1' })).toEqual({ error: 'invalid' });
    expect(await rpc('live_create', { p_route: [[7, 47], [200, 47]] }, { ip: '6.6.7.1' })).toEqual({ error: 'invalid' });
    expect(await rpc('live_create', { p_route: [[7, 47], ['a', 47]] }, { ip: '6.6.7.1' })).toEqual({ error: 'invalid' });
    expect(await rpc('live_create', { p_return_by: Date.now() + 30 * 86_400_000 }, { ip: '6.6.7.1' })).toEqual({ error: 'invalid' });
  });

  it('un partage terminé efface la position et refuse toute suite, mais reste lisible', async () => {
    const { id, key } = await create();
    await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } });
    expect(await rpc('live_end', { p_id: id, p_key: 'autre' })).toEqual({ error: 'forbidden' });
    expect(await rpc('live_end', { p_id: id, p_key: key })).toEqual({ ok: true });
    expect(await rpc('live_read', { p_id: id })).toMatchObject({ ended: true, position: null, route: null });
    await unthrottle(id);
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } })).toEqual({ error: 'forbidden' });
    expect(await rpc('live_end', { p_id: id, p_key: key })).toEqual({ error: 'forbidden' });
  });

  it('un partage périmé disparaît', async () => {
    const { id, key } = await create();
    await admin(`update public.live_sessions set expires_at = now() - interval '1 second' where id = $1`, [id]);
    expect(await rpc('live_read', { p_id: id })).toEqual({ error: 'not_found' });
    expect(await rpc('live_update', { p_id: id, p_key: key, p_body: { position: position() } })).toEqual({ error: 'not_found' });
    expect(await admin(`select 1 from public.live_sessions where id = $1`, [id])).toHaveLength(0);
  });

  it('lit un groupe : un instantané par partage, null pour un partage inconnu', async () => {
    const a = await create({ p_name: 'A' });
    const b = await create({ p_name: 'B' });
    const unknown = 'Z'.repeat(22);
    const group = (await rpc('live_read_group', { p_ids: [a.id, unknown, b.id] })) as { now: number; shares: Record<string, Json | null> };
    expect(group.now).toBeGreaterThan(0);
    expect(Object.keys(group.shares).sort()).toEqual([a.id, unknown, b.id].sort());
    expect(group.shares[a.id]).toMatchObject({ name: 'A' });
    expect(group.shares[unknown]).toBeNull();
    expect(await rpc('live_read_group', { p_ids: [a.id, a.id] })).toEqual({ error: 'invalid' });
    expect(await rpc('live_read_group', { p_ids: [] })).toEqual({ error: 'invalid' });
    expect(await rpc('live_read_group', { p_ids: ['mauvais'] })).toEqual({ error: 'invalid' });
    expect(await rpc('live_read_group', { p_ids: Array.from({ length: 11 }, (_, i) => String(i).repeat(22)) })).toEqual({ error: 'invalid' });
  });

  it('limite la création de partages par adresse', async () => {
    let last: Json = {};
    for (let i = 0; i < 21; i++) last = await rpc('live_create', {}, { ip: '9.9.9.9' });
    expect(last).toEqual({ error: 'rate_limited' });
  });
});

describe('synchronisation chiffrée', () => {
  const id = 'abcdefghijklmnopqrstuv';
  const iv = 'AAAAAAAAAAAAAAAA';
  const data = btoa('contenu chiffre');

  it('envoie, relit et efface une sauvegarde avec la bonne clé', async () => {
    const put = (await rpc('sync_put', { p_id: id, p_auth: 'cle-a', p_iv: iv, p_data: data })) as { updatedAt: number };
    expect(put.updatedAt).toBeGreaterThan(0);
    expect(await rpc('sync_get', { p_id: id, p_auth: 'cle-a' })).toMatchObject({ iv, data, version: 1, updatedAt: put.updatedAt });
    expect(await rpc('sync_get', { p_id: id, p_auth: 'cle-b' })).toEqual({ error: 'forbidden' });
    expect(await rpc('sync_put', { p_id: id, p_auth: 'cle-b', p_iv: iv, p_data: data })).toEqual({ error: 'forbidden' });
    expect(await rpc('sync_delete', { p_id: id, p_auth: 'cle-b' })).toEqual({ error: 'forbidden' });
    expect(await rpc('sync_put', { p_id: id, p_auth: 'cle-a', p_iv: iv, p_data: btoa('v2'), p_version: 2 })).toHaveProperty('updatedAt');
    expect(await rpc('sync_get', { p_id: id, p_auth: 'cle-a' })).toMatchObject({ data: btoa('v2'), version: 2 });
    expect(await rpc('sync_delete', { p_id: id, p_auth: 'cle-a' })).toEqual({ ok: true });
    expect(await rpc('sync_get', { p_id: id, p_auth: 'cle-a' })).toEqual({ error: 'not_found' });
  });

  it('ne garde que l\'empreinte de la clé, jamais la clé', async () => {
    await rpc('sync_put', { p_id: 'bbbbbbbbbbbbbbbbbbbbbb', p_auth: 'cle-secrete', p_iv: iv, p_data: data });
    const [row] = await admin<{ auth_hash: string }>(`select auth_hash from public.sync_backups where id = 'bbbbbbbbbbbbbbbbbbbbbb'`);
    expect(row.auth_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuse un identifiant, des données ou une taille invalides', async () => {
    expect(await rpc('sync_put', { p_id: 'court', p_auth: 'k', p_iv: iv, p_data: data })).toEqual({ error: 'not_found' });
    expect(await rpc('sync_put', { p_id: id, p_auth: '', p_iv: iv, p_data: data })).toEqual({ error: 'unauthorized' });
    expect(await rpc('sync_put', { p_id: id, p_auth: 'k', p_iv: 'pas du base64!', p_data: data })).toEqual({ error: 'invalid' });
    expect(await rpc('sync_put', { p_id: id, p_auth: 'k', p_iv: iv, p_data: 'pas du base64!' })).toEqual({ error: 'invalid' });
    expect(await rpc('sync_put', { p_id: id, p_auth: 'k', p_iv: iv, p_data: 'A'.repeat(11_184_813) })).toEqual({ error: 'too_big' });
    expect(await rpc('sync_get', { p_id: 'cccccccccccccccccccccc', p_auth: 'k' })).toEqual({ error: 'not_found' });
  }, 30_000);

  it('une sauvegarde périmée se remplace avec une autre clé', async () => {
    const old = 'dddddddddddddddddddddd';
    await rpc('sync_put', { p_id: old, p_auth: 'ancienne', p_iv: iv, p_data: data });
    await admin(`update public.sync_backups set expires_at = now() - interval '1 day' where id = $1`, [old]);
    expect(await rpc('sync_get', { p_id: old, p_auth: 'ancienne' })).toEqual({ error: 'not_found' });
    expect(await rpc('sync_put', { p_id: old, p_auth: 'nouvelle', p_iv: iv, p_data: data })).toHaveProperty('updatedAt');
  });
});

describe('comptes', () => {
  it('crée le profil à l\'inscription, le met à jour et le montre à son seul propriétaire', async () => {
    const [{ id }] = await admin<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ('alice@example.org', '{"name":"Alice"}') returning id`);
    const [{ id: other }] = await admin<{ id: string }>(`insert into auth.users (email) values ('bob@example.org') returning id`);
    const profiles = await admin<{ email: string; display_name: string }>(`select email, display_name from public.profiles where user_id in ($1, $2) order by email`, [id, other]);
    expect(profiles).toEqual([{ email: 'alice@example.org', display_name: 'Alice' }, { email: 'bob@example.org', display_name: 'bob' }]);

    expect(await rpc('touch_profile', { p_platform: 'android', p_app: '0.2.0', p_locale: 'fr-CH' }, { role: 'authenticated', sub: id })).toEqual({ ok: true });
    const [row] = await admin<{ platform: string; app_version: string; locale: string }>(`select platform, app_version, locale from public.profiles where user_id = $1`, [id]);
    expect(row).toEqual({ platform: 'android', app_version: '0.2.0', locale: 'fr-CH' });
    // Un appel sans valeur ne remet rien à zéro.
    await rpc('touch_profile', {}, { role: 'authenticated', sub: id });
    expect((await admin<{ platform: string }>(`select platform from public.profiles where user_id = $1`, [id]))[0].platform).toBe('android');

    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
    await db.exec('set role authenticated');
    try {
      expect((await db.query<{ email: string }>(`select email from public.profiles`)).rows).toEqual([{ email: 'alice@example.org' }]);
    } finally {
      await db.exec('reset role');
    }
  });

  it('supprime le compte, le profil et les statistiques, et garde les suggestions sans l\'identité', async () => {
    const [{ id }] = await admin<{ id: string }>(`insert into auth.users (email) values ('del@example.org') returning id`);
    const device = '2a2a2a2a-3b3b-4c4c-8d8d-9e9e9e9e9e9e';
    await rpc('log_events', { p_device: device, p_events: [{ name: 'app_open' }] }, { role: 'authenticated', sub: id, ip: '8.8.8.8' });
    await rpc('submit_feedback', { p_kind: 'idea', p_message: 'Ma dernière suggestion avant de partir' }, { role: 'authenticated', sub: id, ip: '8.8.8.8' });
    expect(await admin(`select 1 from public.usage_events where user_id = $1`, [id])).toHaveLength(1);

    expect(await rpc('delete_my_account', {}, { role: 'authenticated', sub: id })).toEqual({ ok: true });
    expect(await admin(`select 1 from auth.users where id = $1`, [id])).toHaveLength(0);
    expect(await admin(`select 1 from public.profiles where user_id = $1`, [id])).toHaveLength(0);
    expect(await admin(`select 1 from public.usage_events where device_id = $1`, [device])).toHaveLength(0);
    const [kept] = await admin<{ user_id: string | null }>(`select user_id from public.feedback where message like 'Ma dernière%'`);
    expect(kept.user_id).toBeNull();
  });

  it('refuse un appel sans compte', async () => {
    expect(await rpc('touch_profile', {}, { role: 'authenticated', sub: '' })).toEqual({ error: 'unauthorized' });
    expect(await rpc('delete_my_account', {}, { role: 'authenticated', sub: '' })).toEqual({ error: 'unauthorized' });
  });
});

describe('administration', () => {
  it('les vues du schéma admin se lisent depuis le tableau de bord', async () => {
    for (const view of ['users', 'feedback_inbox', 'daily_usage', 'feature_usage', 'live_now']) {
      await expect(db.query(`select * from admin.${view}`), view).resolves.toBeDefined();
    }
    const inbox = await admin<{ status: string }>(`select status from admin.feedback_inbox`);
    expect(inbox.length).toBeGreaterThan(0);
    expect((await admin<{ events: string }>(`select events from admin.feature_usage where name = 'app_open'`))[0]).toBeDefined();
  });

  it('le ménage supprime ce qui est périmé', async () => {
    await admin(`insert into public.usage_events (created_at, device_id, name) values (now() - interval '500 days', gen_random_uuid(), 'vieux')`);
    await admin(`update public.live_sessions set expires_at = now() - interval '1 day' where id in (select id from public.live_sessions limit 2)`);
    const reply = (await admin<{ r: { events: number; live: number; sync: number } }>(`select admin.purge_old_data() as r`))[0].r;
    expect(reply.events).toBeGreaterThanOrEqual(1);
    expect(reply.live).toBeGreaterThanOrEqual(1);
    expect(await admin(`select 1 from public.usage_events where name = 'vieux'`)).toHaveLength(0);
  });
});
