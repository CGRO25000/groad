import { currencyFor } from '@/features/country/countries';
import { useSettingsStore } from '@/features/settings/settingsStore';
import type { Currency, Trip } from './types';

// Devise d'un voyage : la sienne, sinon celle du pays choisi dans les Réglages.
export const tripCurrency = (trip: Pick<Trip, 'currency'>): Currency => trip.currency ?? currencyFor(useSettingsStore.getState().country);

// Montant dans la devise du voyage, sans décimales au-delà de 100 (« 1 234 CHF », « 42,50 CHF »).
export function formatMoney(amount: number, currency: Currency): string {
  const digits = Math.abs(amount) >= 100 ? 0 : 2;
  return `${amount.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`;
}
