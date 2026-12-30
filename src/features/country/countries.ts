import type { Language } from '@/i18n/i18n';
import type { Currency } from '@/features/trips/types';
import type { LngLat } from '@/lib/geo';

// Pays proposés à l'accueil et dans les Réglages : ils règlent les numéros d'urgence, la devise des voyages et le point de départ de la carte.
export interface EmergencyNumber {
  number: string;
  // Texte français passé à t() à l'affichage.
  label: string;
}

export interface Country {
  // Code ISO 3166-1 alpha-2.
  code: string;
  // Numéro principal, cité dans le message d'alerte.
  main: string;
  numbers: EmergencyNumber[];
  currency: Currency;
  // Indicatif téléphonique international, sans « + ».
  dial: string;
  center: LngLat;
  zoom: number;
}

const EUROPE: EmergencyNumber = { number: '112', label: 'Urgences (Europe)' };
const AMBULANCE = (number: string): EmergencyNumber => ({ number, label: 'Ambulance' });
const POLICE = (number: string): EmergencyNumber => ({ number, label: 'Police' });
const FIRE = (number: string): EmergencyNumber => ({ number, label: 'Pompiers' });

// Numéros d'urgence relevés dans les services officiels de chaque pays ; le 112 fonctionne dans toute l'Union européenne et en Suisse.
export const COUNTRIES: Country[] = [
  { code: 'CH', main: '112', numbers: [EUROPE, AMBULANCE('144'), POLICE('117'), FIRE('118'), { number: '1414', label: 'Rega, secours aérien (Suisse)' }], currency: 'CHF', dial: '41', center: [8.23, 46.8], zoom: 7 },
  { code: 'LI', main: '112', numbers: [EUROPE, AMBULANCE('144'), POLICE('117'), FIRE('118')], currency: 'CHF', dial: '423', center: [9.55, 47.16], zoom: 9 },
  { code: 'FR', main: '112', numbers: [EUROPE, { number: '15', label: 'SAMU (France)' }, POLICE('17'), FIRE('18')], currency: 'EUR', dial: '33', center: [2.4, 46.6], zoom: 5.2 },
  { code: 'DE', main: '112', numbers: [EUROPE, POLICE('110')], currency: 'EUR', dial: '49', center: [10.4, 51.1], zoom: 5.5 },
  { code: 'AT', main: '112', numbers: [EUROPE, AMBULANCE('144'), POLICE('133'), FIRE('122'), { number: '140', label: 'Secours en montagne' }], currency: 'EUR', dial: '43', center: [14.1, 47.6], zoom: 6.5 },
  { code: 'IT', main: '112', numbers: [EUROPE, AMBULANCE('118'), POLICE('113'), FIRE('115')], currency: 'EUR', dial: '39', center: [12.5, 42.2], zoom: 5 },
  { code: 'BE', main: '112', numbers: [EUROPE, { number: '100', label: 'Ambulance et pompiers' }, POLICE('101')], currency: 'EUR', dial: '32', center: [4.5, 50.6], zoom: 7 },
  { code: 'LU', main: '112', numbers: [EUROPE, POLICE('113')], currency: 'EUR', dial: '352', center: [6.13, 49.8], zoom: 8.5 },
  { code: 'NL', main: '112', numbers: [EUROPE], currency: 'EUR', dial: '31', center: [5.3, 52.2], zoom: 6.5 },
  { code: 'ES', main: '112', numbers: [EUROPE, { number: '061', label: 'Urgences médicales' }, { number: '062', label: 'Guardia Civil' }, { number: '091', label: 'Police nationale' }], currency: 'EUR', dial: '34', center: [-3.7, 40.2], zoom: 5.2 },
  { code: 'PT', main: '112', numbers: [EUROPE], currency: 'EUR', dial: '351', center: [-8, 39.6], zoom: 6 },
  { code: 'GB', main: '999', numbers: [{ number: '999', label: 'Urgences' }, EUROPE], currency: 'GBP', dial: '44', center: [-2.5, 54], zoom: 5 },
  { code: 'IE', main: '112', numbers: [EUROPE, { number: '999', label: 'Urgences' }], currency: 'EUR', dial: '353', center: [-8, 53.3], zoom: 6.5 },
  { code: 'US', main: '911', numbers: [{ number: '911', label: 'Urgences' }], currency: 'USD', dial: '1', center: [-98, 39], zoom: 3.2 },
];

// Sans pays choisi : le 112, qui fonctionne dans toute l'Europe et sur la plupart des réseaux mobiles du monde.
const FALLBACK_NUMBERS: EmergencyNumber[] = [EUROPE];
export const DEFAULT_CURRENCY: Currency = 'CHF';

export const COUNTRY_CODES: string[] = COUNTRIES.map((c) => c.code);

export const countryOf = (code: string | null | undefined): Country | null => COUNTRIES.find((c) => c.code === code) ?? null;

export const emergencyNumbersFor = (code: string | null | undefined): EmergencyNumber[] => countryOf(code)?.numbers ?? FALLBACK_NUMBERS;

export const mainEmergencyNumber = (code: string | null | undefined): string => countryOf(code)?.main ?? EUROPE.number;

export const currencyFor = (code: string | null | undefined): Currency => countryOf(code)?.currency ?? DEFAULT_CURRENCY;

// Exemple de numéro de contact avec l'indicatif du pays.
export function phonePlaceholder(code: string | null | undefined): string {
  const country = countryOf(code);
  if (!country || country.code === 'CH') return '+41 79 123 45 67';
  return `+${country.dial} 123 456 789`;
}

// Textes à traduire : ils sont passés à t() par une variable.
export const EMERGENCY_LABELS: string[] = [...new Set([...COUNTRIES.flatMap((c) => c.numbers.map((n) => n.label)), ...FALLBACK_NUMBERS.map((n) => n.label)])];

// Nom du pays dans la langue de l'interface (fourni par le navigateur).
export function countryName(code: string, language: Language): string {
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

// Pays à proposer dans une liste, triés par nom dans la langue de l'interface.
export function countryOptions(language: Language): { code: string; name: string }[] {
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, language) })).sort((a, b) => a.name.localeCompare(b.name, language));
}

// Pays déduit de la langue du navigateur (« fr-CH » donne CH) quand il fait partie de la liste ; null sinon.
export function guessCountry(languageTag: string | undefined): string | null {
  const region = /^[a-z]{2,3}[-_]([A-Za-z]{2})\b/.exec(languageTag ?? '')?.[1]?.toUpperCase();
  return region && countryOf(region) ? region : null;
}
