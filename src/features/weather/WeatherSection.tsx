import { CloudRain, MoonStar, RefreshCw, Sunrise, Sunset, TriangleAlert, Wind } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useOnlineStatus } from '@/app/useOnlineStatus';
import { useDurationFactor } from '@/features/calibration/useCalibration';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { useSettingsStore } from '@/features/settings/settingsStore';
import { formatDistance, formatDuration } from '@/lib/format';
import { cumulativeM, interpolateAlong, type LngLat } from '@/lib/geo';
import { fetchForecast, WEATHER_HOST, WeatherError, type Hourly } from './openMeteo';
import { type Along } from './animation';
import { WeatherPlayer } from './WeatherPlayer';
import { alertsOf, describeCode, readingAt, sampleDistances, THRESHOLDS, type Sample } from './plan';
import { alertText, clock, km, num } from './format';
import { lightAlong, sunTimes } from './sun';

const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

const pad = (n: number) => String(n).padStart(2, '0');

// Valeur d'un champ datetime-local (heure de l'appareil).
function toInputValue(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultDeparture(): string {
  const half = 30 * 60_000;
  return toInputValue(Math.ceil(Date.now() / half) * half);
}

const dayClock = (ms: number, ref: number) =>
  new Date(ms).toDateString() === new Date(ref).toDateString()
    ? clock(ms)
    : `${new Date(ms).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })} ${clock(ms)}`;

interface Forecast {
  hourly: Hourly[];
  distances: number[];
  points: LngLat[];
  at: number;
}

// Météo et lumière du jour à l'heure de passage prévue. La lumière se calcule sur l'appareil ; la météo demande l'accord de l'utilisateur.
export function WeatherSection({ route }: { route: Route }) {
  const consent = useSettingsStore((s) => s.weatherConsent);
  const setConsent = useSettingsStore((s) => s.setWeatherConsent);
  const online = useOnlineStatus();
  const durationCal = useDurationFactor(route.activity);
  const [depart, setDepart] = useState(defaultDeparture);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const line = useMemo(() => routePath(route), [route]);
  const cum = useMemo(() => cumulativeM(line), [line]);
  const totalM = cum.at(-1) ?? 0;
  const durationMs = route.stats.durationS * 1000 * durationCal.factor;
  const depMs = Date.parse(depart);
  const valid = Number.isFinite(depMs) && line.length >= 2 && durationMs > 0;

  const light = useMemo(() => (valid ? lightAlong(line, cum, depMs, durationMs) : null), [valid, line, cum, depMs, durationMs]);
  const startSun = useMemo(() => (valid ? sunTimes(depMs, line[0][1], line[0][0]) : null), [valid, line, depMs]);
  const endSun = useMemo(() => {
    if (!valid || !light) return null;
    const end = line[line.length - 1];
    return sunTimes(light.arrivalMs, end[1], end[0]);
  }, [valid, line, light]);

  const samples = useMemo((): Sample[] | null => {
    if (!valid || !forecast) return null;
    return forecast.points.map((lngLat, i) => {
      const alongM = forecast.distances[i];
      const ms = depMs + durationMs * (totalM > 0 ? alongM / totalM : 0);
      return { alongM, ms, lngLat, reading: readingAt(forecast.hourly[i], ms) };
    });
  }, [valid, forecast, depMs, durationMs, totalM]);
  const alerts = useMemo(() => (samples ? alertsOf(samples) : []), [samples]);
  const along = useMemo((): Along | null => (forecast ? { hourly: forecast.hourly, distances: forecast.distances } : null), [forecast]);

  const load = async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    setError(null);
    try {
      const distances = sampleDistances(totalM);
      const points = distances.map((d) => interpolateAlong(line, cum, d));
      const hourly = await fetchForecast(points, abort.signal);
      setForecast({ hourly, distances, points, at: Date.now() });
    } catch (e) {
      if (!abort.signal.aborted) setError(e instanceof WeatherError ? e.message : 'Impossible de récupérer la météo.');
    } finally {
      if (!abort.signal.aborted) setLoading(false);
    }
  };

  if (line.length < 2) return null;

  const margin = light && endSun?.sunset && !light.finishesAtNight ? endSun.sunset - light.arrivalMs : null;
  const outOfRange = samples !== null && samples.every((s) => s.reading === null);

  return (
    <div className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Heure de départ</span>
        <input
          type="datetime-local"
          value={depart}
          onChange={(e) => setDepart(e.target.value)}
          className="min-h-11 w-full rounded-2xl bg-surface-2 px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </label>

      {!valid || !light ? (
        <p className="text-sm text-muted">{durationMs > 0 ? 'Indiquez une date et une heure de départ.' : 'Durée du parcours inconnue.'}</p>
      ) : (
        <div className="space-y-2">
          <p className="text-sm tabular-nums">
            Arrivée estimée {dayClock(light.arrivalMs, depMs)} (durée {formatDuration(durationMs / 1000)}{durationCal.factor !== 1 ? ', ajustée à vos traces' : ''}, {formatDistance(totalM)}).
          </p>
          {startSun?.polar ? (
            <p className="text-sm">{startSun.polar === 'day' ? 'Soleil de minuit : il ne se couche pas ce jour-là.' : 'Nuit polaire : le soleil ne se lève pas ce jour-là.'}</p>
          ) : (
            startSun && (
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm tabular-nums text-muted">
                <span className="flex items-center gap-1.5">
                  <Sunrise className="size-4" aria-hidden="true" />
                  Lever {startSun.sunrise ? clock(startSun.sunrise) : '—'}
                </span>
                <span className="flex items-center gap-1.5">
                  <Sunset className="size-4" aria-hidden="true" />
                  Coucher {startSun.sunset ? clock(startSun.sunset) : '—'}
                </span>
                <span>au départ</span>
              </p>
            )
          )}

          {light.startsAtNight && light.finishesAtNight && light.events.length === 0 && (
            <div role="alert" className="flex gap-2 rounded-2xl bg-danger/15 p-3 text-sm ring-1 ring-danger">
              <MoonStar className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
              <div>
                <div className="font-semibold">Tout le parcours se fait de nuit</div>
                <div>
                  Le soleil est couché à l'heure du départ ({clock(depMs)}) comme à l'arrivée ({clock(light.arrivalMs)}).
                </div>
              </div>
            </div>
          )}
          {light.finishesAtNight && !(light.startsAtNight && light.events.length === 0) && (
            <div role="alert" className="flex gap-2 rounded-2xl bg-danger/15 p-3 text-sm ring-1 ring-danger">
              <MoonStar className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
              <div>
                <div className="font-semibold">Vous finirez de nuit</div>
                {(() => {
                  const dusk = light.events.find((e) => e.kind === 'sunset');
                  return dusk ? (
                    <div>
                      Coucher du soleil vers {clock(dusk.ms)} ({km(dusk.alongM)}), arrivée vers {clock(light.arrivalMs)}.
                    </div>
                  ) : (
                    <div>Arrivée vers {clock(light.arrivalMs)}, après le coucher du soleil.</div>
                  );
                })()}
              </div>
            </div>
          )}
          {light.startsAtNight && !(light.finishesAtNight && light.events.length === 0) && (
            <div role="alert" className="flex gap-2 rounded-2xl bg-danger/15 p-3 text-sm ring-1 ring-danger">
              <MoonStar className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
              <div>
                <div className="font-semibold">Vous partirez de nuit</div>
                {(() => {
                  const dawn = light.events.find((e) => e.kind === 'sunrise');
                  return <div>{dawn ? `Lever du soleil vers ${clock(dawn.ms)} (${km(dawn.alongM)}).` : 'Il fera nuit sur tout le parcours.'}</div>;
                })()}
              </div>
            </div>
          )}
          {!light.finishesAtNight && !light.startsAtNight && margin !== null && (
            <p role="status" className="rounded-2xl bg-surface-2 p-3 text-sm">
              Vous finirez de jour : arrivée vers {clock(light.arrivalMs)}, soit {formatDuration(Math.max(0, margin / 1000))} avant le coucher du soleil.
            </p>
          )}
          <p className="text-xs text-muted">
            Heures de passage estimées avec la durée estimée du parcours, sans pauses ni arrêts : gardez de la marge. Heures affichées dans le fuseau de cet appareil ; le crépuscule laisse encore un peu de lumière après le coucher.
          </p>
        </div>
      )}

      {valid && !consent && (
        <div className="space-y-3 rounded-2xl bg-surface-2 p-3 text-sm">
          <p>
            Pour la pluie, le vent et la température, quelques coordonnées du parcours (arrondies à 1 km environ, sans nom ni horaires) sont envoyées à <strong>{WEATHER_HOST}</strong> (Open-Meteo). Aucune autre donnée n'est transmise.
          </p>
          <button type="button" onClick={() => setConsent(true)} className={`${BUTTON} w-full bg-accent font-semibold text-accent-fg`}>
            Autoriser la météo en ligne
          </button>
        </div>
      )}

      {valid && consent && (
        <div className="space-y-2">
          <button type="button" onClick={() => void load()} disabled={loading || !online} className={`${BUTTON} w-full bg-accent font-semibold text-accent-fg disabled:opacity-50`}>
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {loading ? 'Chargement…' : forecast ? 'Actualiser la météo' : 'Voir la météo sur le parcours'}
          </button>
          {!online && <p className="text-xs text-danger">Hors connexion : la météo demande Internet.</p>}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}

      {samples && (
        <div className="space-y-2">
          {outOfRange ? (
            <p className="text-sm text-muted">Cette date est hors de la période couverte par les prévisions (7 jours).</p>
          ) : (
            <>
              {alerts.length === 0 ? (
                <p role="status" className="rounded-2xl bg-surface-2 p-3 text-sm">
                  Rien de notable : pas de pluie marquée, de vent fort, de gel ni de forte chaleur prévus aux points consultés.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {alerts.map((a) => (
                    <div key={a.kind} role="alert" className="flex gap-2 rounded-2xl bg-danger/15 p-3 text-sm ring-1 ring-danger">
                      {a.kind === 'rain' || a.kind === 'storm' ? (
                        <CloudRain className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                      ) : a.kind === 'wind' ? (
                        <Wind className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                      ) : (
                        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                      )}
                      <span>{alertText(a)}</span>
                    </div>
                  ))}
                </div>
              )}
              {along && <WeatherPlayer route={route} forecast={along} line={line} cum={cum} depMs={depMs} durationMs={durationMs} />}
              <ul className="space-y-1" aria-label="Météo aux points consultés">
                {samples.map((s) => (
                  <li key={s.alongM} className="flex items-baseline gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs tabular-nums">
                    <span className="w-20 shrink-0 font-medium">
                      {km(s.alongM)} · {clock(s.ms)}
                    </span>
                    {s.reading ? (
                      <span className="min-w-0 flex-1">
                        {describeCode(s.reading.code)} · {num(s.reading.tempC)} °C · pluie {num(s.reading.precipMm, 1)} mm/h · vent {num(s.reading.windKmh)} km/h (raf. {num(s.reading.gustKmh)})
                      </span>
                    ) : (
                      <span className="text-muted">hors période de prévision</span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="text-xs text-muted">
            Prévisions indicatives (seuils d'alerte : pluie {String(THRESHOLDS.rainMm).replace('.', ',')} mm/h, rafales {THRESHOLDS.gustKmh} km/h, gel 0 °C, chaleur {THRESHOLDS.heatC} °C), moins sûres au-delà de 2 à 3 jours et en montagne.
            {forecast && ` Consultées à ${clock(forecast.at)}.`} Données météo : <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">Open-Meteo.com</a> (CC BY 4.0).
          </p>
        </div>
      )}
    </div>
  );
}
