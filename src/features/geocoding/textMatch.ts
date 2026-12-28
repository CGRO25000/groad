// Comparaison tolérante (fautes de frappe, accents, abréviations) pour classer les lieux trouvés et proposer des noms proches.

const ABBREVIATIONS: Record<string, string> = {
  st: 'saint',
  ste: 'sainte',
  sts: 'saints',
  stes: 'saintes',
  av: 'avenue',
  ave: 'avenue',
  bd: 'boulevard',
  bld: 'boulevard',
  blvd: 'boulevard',
  ch: 'chemin',
  che: 'chemin',
  rte: 'route',
  pl: 'place',
  imp: 'impasse',
  fbg: 'faubourg',
  all: 'allee',
};

// Mots qui ne désignent pas le lieu cherché : ils ne comptent ni pour ni contre un résultat.
const IGNORED = new Set(['ch', 'suisse', 'france', 'switzerland', 'schweiz', 'svizzera', 'allemagne', 'germany', 'italie', 'italy']);

// Paires de lettres que l'on confond à l'oreille : une substitution y coûte moitié moins.
const CONFUSABLE = new Set(['sc', 'sz', 'ck', 'cq', 'kq', 'iy', 'ou', 'ae', 'dt', 'bp']);

// Minuscules sans accent ni ponctuation : « Saint-Imier » et « saint imier » se confondent.
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const expand = (token: string): string => ABBREVIATIONS[token] ?? token;
const tokensOf = (text: string): string[] => normalizeText(text).split(' ').filter(Boolean).map(expand);
const isNumber = (token: string): boolean => /^\d+[a-z]?$/.test(token);

// Mots significatifs d'une saisie : sans numéro de rue, code postal ni pays.
export function searchWords(query: string): string[] {
  const raw = normalizeText(query).split(' ').filter(Boolean);
  const words = raw.filter((token) => !isNumber(token) && !IGNORED.has(token)).map(expand);
  return words.length > 0 ? words : raw.map(expand);
}

// Distance d'édition (insertion, suppression, substitution, inversion de deux lettres) ; une confusion courante ne compte que pour une demi-faute.
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const x = a[i - 1];
      const y = b[j - 1];
      const substitution = x === y ? 0 : CONFUSABLE.has(x + y) || CONFUSABLE.has(y + x) ? 0.5 : 1;
      let value = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + substitution);
      if (i > 1 && j > 1 && x === b[j - 2] && a[i - 2] === y) value = Math.min(value, d[i - 2][j - 2] + 1);
      d[i][j] = value;
    }
  }
  return d[a.length][b.length];
}

// Ressemblance (0 à 1) d'un mot saisi avec un mot d'un lieu : identique, début de mot (saisie en cours), ou une à deux fautes selon la longueur.
function tokenScore(query: string, candidate: string): number {
  if (query === candidate) return 1;
  if (query.length >= 2 && candidate.startsWith(query)) return 0.8 + 0.15 * (query.length / candidate.length);
  const budget = query.length <= 3 ? 0 : query.length <= 5 ? 1 : 2;
  if (budget === 0) return 0;
  let best = 0;
  const full = editDistance(query, candidate);
  if (full <= budget) best = 0.85 - 0.12 * full;
  if (candidate.length > query.length) {
    const head = editDistance(query, candidate.slice(0, query.length));
    if (head <= budget) best = Math.max(best, 0.75 - 0.12 * head);
  }
  return best;
}

// Note d'un lieu pour une saisie : moyenne, mot par mot, du meilleur rapprochement avec son nom (poids plein) ou son adresse (un peu moins).
export function matchScore(words: string[], label: string, detail: string): number {
  if (words.length === 0) return 1;
  const labelTokens = tokensOf(label);
  const detailTokens = tokensOf(detail);
  let total = 0;
  for (const word of words) {
    let best = 0;
    for (const token of labelTokens) best = Math.max(best, tokenScore(word, token));
    for (const token of detailTokens) best = Math.max(best, tokenScore(word, token) * 0.9);
    total += best;
  }
  return total / words.length;
}

// Saisies de rechange quand la première ne donne rien de convaincant : abréviations développées (St → Saint), saisie sans numéro ni pays, début des mots (une faute en fin de mot, ou un mot inachevé).
export function recoveryQueries(text: string): string[] {
  const tokens = text.split(' ').filter(Boolean);
  const variants = new Set<string>();

  const words = normalizeText(text).split(' ').filter(Boolean);
  const expanded = words.map((word) => (IGNORED.has(word) ? word : expand(word)));
  if (expanded.some((word, i) => word !== words[i])) variants.add(expanded.join(' '));

  const significant = tokens.filter((token) => !isNumber(normalizeText(token)) && !IGNORED.has(normalizeText(token)));
  if (significant.length > 0 && significant.length < tokens.length) variants.add(significant.join(' '));

  const last = tokens[tokens.length - 1] ?? '';
  if (last.length >= 4) variants.add([...tokens.slice(0, -1), last.slice(0, -1)].join(' '));

  let longest = -1;
  tokens.forEach((token, i) => {
    if (token.length >= 6 && (longest < 0 || token.length > tokens[longest].length)) longest = i;
  });
  if (longest >= 0) variants.add(tokens.map((token, i) => (i === longest ? token.slice(0, Math.ceil(token.length * 0.6)) : token)).join(' '));

  variants.delete(text);
  return [...variants].filter((variant) => variant.length >= 2).slice(0, 3);
}
