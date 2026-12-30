// Types partagés par les fonctions : une requête et une réponse HTTP réduites à ce dont la logique a besoin, pour la tester sans Azure.
export interface ApiRequest {
  method: string;
  // Identifiant dans l'adresse (/live/{id}).
  id: string | null;
  query: Record<string, string>;
  headers: Record<string, string>;
  // Corps JSON déjà lu ; undefined si absent, null s'il est illisible.
  body: unknown;
  // Taille brute du corps (octets), pour refuser avant d'analyser.
  bodyBytes: number;
  // Adresse IP du client, pour limiter le débit (jamais stockée en clair).
  ip: string;
}

export interface ApiResponse {
  status: number;
  body?: unknown;
}

export const json = (status: number, body?: unknown): ApiResponse => ({ status, body });
export const error = (status: number, message: string): ApiResponse => ({ status, body: { error: message } });

export const bearer = (headers: Record<string, string>): string | null => {
  const value = headers['authorization'] ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]{16,128})$/.exec(value);
  return match ? (match[1] ?? null) : null;
};

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
