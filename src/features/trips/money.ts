import type { Currency } from './types';

// Montant dans la devise du voyage, sans décimales au-delà de 100 (« 1 234 CHF », « 42,50 CHF »).
export function formatMoney(amount: number, currency: Currency): string {
  const digits = Math.abs(amount) >= 100 ? 0 : 2;
  return `${amount.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`;
}
