import { describe, expect, it } from 'vitest';
import { OVERPASS_HOST } from '@/features/analysis/endpoint';
import { EXACT_GEOCODER_HOST, FALLBACK_GEOCODER_HOST, GEOCODER_HOST } from '@/features/geocoding/photon';
import { DEFAULT_ROUTER_URL } from '@/features/routing/brouter';
import { WEATHER_HOST } from '@/features/weather/openMeteo';
import { SERVICE_HOSTS } from './services';

describe("services affichés à l'accueil", () => {
  it('correspondent aux adresses réellement interrogées', () => {
    expect(SERVICE_HOSTS.routing).toBe(new URL(DEFAULT_ROUTER_URL).host);
    expect(SERVICE_HOSTS.geocoding).toBe(GEOCODER_HOST);
    expect(SERVICE_HOSTS.geocodingExact).toBe(EXACT_GEOCODER_HOST);
    expect(SERVICE_HOSTS.geocodingFallback).toBe(FALLBACK_GEOCODER_HOST);
    expect(SERVICE_HOSTS.osm).toBe(OVERPASS_HOST);
    expect(SERVICE_HOSTS.weather).toBe(WEATHER_HOST);
  });
});
