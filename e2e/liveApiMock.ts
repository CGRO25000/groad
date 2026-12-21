import type { Page } from '@playwright/test';

export const LIVE_ID = 'AbCdEfGhIjKlMnOpQrStUv';
export const LIVE_KEY = 'k'.repeat(32);

export interface LiveBody {
  position?: { lng: number; lat: number; accuracy: number; speed: number | null; heading: number | null; at: number };
  route?: [number, number][] | null;
}

// État du faux service de suivi : ce qu'il a reçu, et ce qu'il répond.
export interface LiveApi {
  created: { name: string; route: [number, number][] | null }[];
  puts: { auth: string | null; body: LiveBody }[];
  deletes: { auth: string | null }[];
  position: NonNullable<LiveBody['position']> | null;
  route: [number, number][] | null;
  name: string;
  ended: boolean;
  // Âge de la dernière position à la lecture (ms).
  ageMs: number;
  // Réponses imposées : null = comportement normal.
  createStatus: number | null;
  putStatus: number | null;
  getStatus: number | null;
}

// Faux service de suivi en direct (POST /api/live, PUT/GET/DELETE /api/live/{id}) : aucun vrai serveur n'est nécessaire.
export async function mockLiveApi(page: Page): Promise<LiveApi> {
  const api: LiveApi = { created: [], puts: [], deletes: [], position: null, route: null, name: '', ended: false, ageMs: 3_000, createStatus: null, putStatus: null, getStatus: null };

  await page.route('**/api/live', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    if (api.createStatus) return route.fulfill({ status: api.createStatus, json: {} });
    const body = request.postDataJSON() as LiveApi['created'][number];
    api.created.push(body);
    api.name = body.name;
    api.route = body.route;
    return route.fulfill({ status: 201, json: { id: LIVE_ID, key: LIVE_KEY } });
  });

  await page.route(`**/api/live/${LIVE_ID}`, async (route) => {
    const request = route.request();
    const auth = request.headers()['authorization'] ?? null;
    switch (request.method()) {
      case 'PUT': {
        if (api.putStatus) return route.fulfill({ status: api.putStatus, json: {} });
        const body = request.postDataJSON() as LiveBody;
        api.puts.push({ auth, body });
        if (body.position) api.position = body.position;
        if (body.route !== undefined) api.route = body.route;
        return route.fulfill({ status: 204 });
      }
      case 'DELETE':
        api.deletes.push({ auth });
        api.ended = true;
        api.position = null;
        api.route = null;
        return route.fulfill({ status: 204 });
      case 'GET': {
        if (api.getStatus) return route.fulfill({ status: api.getStatus, json: {} });
        const now = Date.now();
        return route.fulfill({
          json: { name: api.name, route: api.route, position: api.position, ended: api.ended, startedAt: now - 60_000, updatedAt: api.position ? now - api.ageMs : null, now },
        });
      }
      default:
        return route.fallback();
    }
  });

  return api;
}

// Position simulée près de Bienne, avec presse-papiers espion (window.copied).
export const FIX = { lat: 47.1368, lng: 7.2476 };

export async function mockGps(page: Page): Promise<void> {
  await page.addInitScript(({ lat, lng }) => {
    const position = () => ({ coords: { latitude: lat, longitude: lng, accuracy: 8, altitude: 430, altitudeAccuracy: 5, heading: 90, speed: 12 }, timestamp: Date.now() }) as unknown as GeolocationPosition;
    navigator.geolocation.watchPosition = (ok) => {
      setTimeout(() => ok(position()), 30);
      window.setInterval(() => ok(position()), 1000);
      return 1;
    };
    navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position()), 30);
    navigator.geolocation.clearWatch = () => {};
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => ((window as unknown as { copied?: string }).copied = text, Promise.resolve()) }, configurable: true });
  }, FIX);
}
