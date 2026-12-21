import { describe, expect, it } from 'vitest';
import type { LngLat } from '@/lib/geo';
import { cumulativeM } from '@/lib/geo';
import { forecastUrl, parseForecast, WeatherError, type Hourly } from './openMeteo';
import { alertsOf, describeCode, readingAt, sampleDistances, type Sample } from './plan';
import { lightAlong, sunElevationDeg, sunTimes } from './sun';

const SONCEBOZ: LngLat = [7.18, 47.19];
const min = (ms: number) => ms / 60_000;

describe('lever et coucher du soleil', () => {
  it('donne les heures de juin (Jura bernois) à quelques minutes près', () => {
    const { sunrise, sunset, polar } = sunTimes(Date.UTC(2025, 5, 21, 10), SONCEBOZ[1], SONCEBOZ[0]);
    expect(polar).toBeNull();
    // 05:30 et 21:29 à l'heure d'été (UTC+2).
    expect(Math.abs(min(sunrise! - Date.UTC(2025, 5, 21, 3, 30)))).toBeLessThan(6);
    expect(Math.abs(min(sunset! - Date.UTC(2025, 5, 21, 19, 29)))).toBeLessThan(6);
  });

  it('donne les heures de décembre', () => {
    const { sunrise, sunset } = sunTimes(Date.UTC(2025, 11, 21, 10), SONCEBOZ[1], SONCEBOZ[0]);
    // 08:16 et 16:45 à l'heure d'hiver (UTC+1).
    expect(Math.abs(min(sunrise! - Date.UTC(2025, 11, 21, 7, 16)))).toBeLessThan(6);
    expect(Math.abs(min(sunset! - Date.UTC(2025, 11, 21, 15, 45)))).toBeLessThan(6);
  });

  it('reconnaît jour et nuit polaires', () => {
    expect(sunTimes(Date.UTC(2025, 5, 21, 12), 69.65, 18.96).polar).toBe('day');
    expect(sunTimes(Date.UTC(2025, 11, 21, 12), 69.65, 18.96).polar).toBe('night');
  });

  it('place le soleil haut à midi solaire et sous l’horizon à minuit', () => {
    expect(sunElevationDeg(Date.UTC(2025, 5, 21, 11, 0), 47.19, 7.18)).toBeGreaterThan(60);
    expect(sunElevationDeg(Date.UTC(2025, 5, 21, 23, 30), 47.19, 7.18)).toBeLessThan(-10);
  });

  it('annonce une arrivée de nuit et l’endroit où la nuit tombe', () => {
    const line: LngLat[] = [SONCEBOZ, [7.3, 47.19]];
    const cum = cumulativeM(line);
    // Départ à 20:00 (UTC+2), 3 h de route : coucher vers 21:29, arrivée à 23:00.
    const report = lightAlong(line, cum, Date.UTC(2025, 5, 21, 18), 3 * 3_600_000);
    expect(report.startsAtNight).toBe(false);
    expect(report.finishesAtNight).toBe(true);
    expect(report.events).toHaveLength(1);
    expect(report.events[0].kind).toBe('sunset');
    expect(Math.abs(min(report.events[0].ms - Date.UTC(2025, 5, 21, 19, 29)))).toBeLessThan(6);
    expect(report.events[0].alongM / cum[1]).toBeGreaterThan(0.4);
    expect(report.events[0].alongM / cum[1]).toBeLessThan(0.6);
  });

  it('ne signale rien pour un parcours en plein jour', () => {
    const line: LngLat[] = [SONCEBOZ, [7.3, 47.19]];
    const report = lightAlong(line, cumulativeM(line), Date.UTC(2025, 5, 21, 7), 4 * 3_600_000);
    expect(report).toMatchObject({ startsAtNight: false, finishesAtNight: false, events: [] });
  });

  it('annonce un départ avant le lever du soleil', () => {
    const line: LngLat[] = [SONCEBOZ, [7.3, 47.19]];
    const report = lightAlong(line, cumulativeM(line), Date.UTC(2025, 5, 21, 2), 3 * 3_600_000);
    expect(report.startsAtNight).toBe(true);
    expect(report.finishesAtNight).toBe(false);
    expect(report.events.map((e) => e.kind)).toEqual(['sunrise']);
  });
});

describe('prévisions', () => {
  const hour = 3600;
  const base = Date.UTC(2025, 5, 21, 0) / 1000;
  const item = (offset = 0) => ({
    hourly: {
      time: [base, base + hour, base + 2 * hour],
      temperature_2m: [10 + offset, 11, null],
      precipitation: [0, 1.2, 0],
      precipitation_probability: [0, 80, null],
      wind_speed_10m: [5, 45, 10],
      wind_gusts_10m: [8, 70, 15],
      weather_code: [0, 63, 3],
    },
  });

  it("n'envoie que des coordonnées arrondies à 0,01° et les variables météo", () => {
    const url = forecastUrl([[7.1853, 47.19761], [7.3, 47.3]]);
    expect(url.startsWith('https://api.open-meteo.com/v1/forecast?')).toBe(true);
    expect(url).toContain('latitude=47.20,47.30');
    expect(url).toContain('longitude=7.19,7.30');
    expect(url).not.toMatch(/7\.1853|47\.1976/);
    expect(new URL(url).searchParams.get('timezone')).toBe('GMT');
  });

  it('lit un ou plusieurs points et refuse une réponse inattendue', () => {
    const [one] = parseForecast(item(), 1);
    expect(one.times[0]).toBe(base * 1000);
    expect(one.tempC).toEqual([10, 11, null]);
    expect(parseForecast([item(), item(2)], 2)).toHaveLength(2);
    expect(() => parseForecast([item()], 2)).toThrow(WeatherError);
    expect(() => parseForecast({ hourly: { time: [1, 2] } }, 1)).toThrow(WeatherError);
    expect(() => parseForecast({ hourly: { time: ['x'] } }, 1)).toThrow(WeatherError);
    expect(() => parseForecast('nope', 1)).toThrow(WeatherError);
  });

  it("prend l'heure la plus proche et refuse un instant hors période", () => {
    const [h] = parseForecast(item(), 1);
    expect(readingAt(h, (base + hour + 600) * 1000)?.precipMm).toBe(1.2);
    expect(readingAt(h, (base + 10 * hour) * 1000)).toBeNull();
  });

  it('répartit les points de prévision le long du parcours', () => {
    expect(sampleDistances(10_000)).toEqual([0, 10_000]);
    expect(sampleDistances(90_000)).toEqual([0, 30_000, 60_000, 90_000]);
    expect(sampleDistances(900_000)).toHaveLength(8);
  });

  const sample = (alongM: number, patch: Partial<NonNullable<Sample['reading']>>): Sample => ({
    alongM,
    ms: alongM,
    lngLat: [0, 0],
    reading: { tempC: 15, precipMm: 0, precipProb: 0, windKmh: 10, gustKmh: 20, code: 1, ...patch },
  });

  it('relève le pire passage de pluie, de vent, de gel et de chaleur', () => {
    const hourly = (alongM: number, patch = {}) => sample(alongM, patch);
    const alerts = alertsOf([
      hourly(0, {}),
      hourly(30, { precipMm: 0.6, tempC: -2 }),
      hourly(60, { precipMm: 2.5, gustKmh: 75 }),
      hourly(90, { tempC: 33 }),
    ]);
    const by = Object.fromEntries(alerts.map((a) => [a.kind, a.sample.alongM]));
    expect(by).toEqual({ rain: 60, wind: 60, cold: 30, heat: 90 });
  });

  it("signale l'orage et ne crie pas au loup par temps calme", () => {
    expect(alertsOf([sample(0, {}), sample(1, { tempC: 20 })])).toEqual([]);
    expect(alertsOf([sample(0, { code: 96 })]).map((a) => a.kind)).toEqual(['storm']);
    expect(alertsOf([sample(0, { precipProb: 70, precipMm: 0.2 })]).map((a) => a.kind)).toEqual(['rain']);
    expect(alertsOf([{ alongM: 0, ms: 0, lngLat: [0, 0], reading: null }])).toEqual([]);
  });

  it('décrit les codes météo', () => {
    expect(describeCode(0)).toBe('Dégagé');
    expect(describeCode(63)).toBe('Pluie');
    expect(describeCode(95)).toBe('Orage');
    expect(describeCode(null)).toBe('—');
  });
});

export type { Hourly };
