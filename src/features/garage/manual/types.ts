// Manuel d'entretien simplifié : tâches par organe, avec fréquence et instructions. Résumé pratique, pas une reproduction du manuel du constructeur.

export const PART_IDS = [
  // Moteur et admission
  'engine-oil',
  'air-filter',
  'spark-plug',
  'valves',
  'piston',
  'coolant',
  'exhaust',
  'timing-belt',
  'fuel-filter',
  'cabin-filter',
  'battery',
  'throttle',
  // Transmission
  'clutch',
  'chain',
  'sprockets',
  'gearbox',
  'transfer',
  'diff-front',
  'diff-rear',
  'driveshaft',
  'bottom-bracket',
  // Quads
  'cvt',
  'arms',
  // Freins, suspensions, roues
  'brake-front',
  'brake-rear',
  'brake-fluid',
  'fork',
  'shock',
  'linkage',
  'steering',
  'wheel-front',
  'wheel-rear',
  'seatpost',
  // Divers
  'frame',
  'wipers',
] as const;

export type PartId = (typeof PART_IDS)[number];

export const PART_LABEL: Record<PartId, string> = {
  'engine-oil': 'Huile moteur',
  'air-filter': 'Filtre à air',
  'spark-plug': 'Bougie',
  valves: 'Soupapes',
  piston: 'Piston et cylindre',
  coolant: 'Refroidissement',
  exhaust: 'Échappement',
  'timing-belt': 'Distribution',
  'fuel-filter': 'Filtre à carburant',
  'cabin-filter': 'Filtre d’habitacle',
  battery: 'Batterie',
  throttle: 'Câble d’accélérateur',
  clutch: 'Embrayage',
  chain: 'Chaîne',
  sprockets: 'Pignon et couronne',
  gearbox: 'Boîte de vitesses',
  transfer: 'Boîte de transfert',
  'diff-front': 'Pont avant',
  'diff-rear': 'Pont arrière',
  driveshaft: 'Arbres de transmission',
  'bottom-bracket': 'Boîtier de pédalier',
  cvt: 'Variateur et courroie',
  arms: 'Triangles et rotules',
  'brake-front': 'Frein avant',
  'brake-rear': 'Frein arrière',
  'brake-fluid': 'Liquide de frein',
  fork: 'Fourche',
  shock: 'Amortisseur',
  linkage: 'Biellettes de suspension',
  steering: 'Direction',
  'wheel-front': 'Roue avant',
  'wheel-rear': 'Roue arrière',
  seatpost: 'Tige de selle',
  frame: 'Cadre et visserie',
  wipers: 'Essuie-glaces',
};

export type Difficulty = 'facile' | 'moyen' | 'atelier';

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  facile: 'Facile',
  moyen: 'Moyen, un peu d’outillage',
  atelier: 'Atelier conseillé',
};

export interface ManualTask {
  // Identifiant stable, repris par le rappel d'entretien créé à partir de la tâche.
  id: string;
  name: string;
  part: PartId;
  // Fréquences : le premier seuil atteint déclenche le rappel. Sans fréquence, la tâche est un contrôle à faire à chaque sortie.
  intervalKm?: number;
  intervalHours?: number;
  intervalMonths?: number;
  // Précision de la fréquence : « 10 h en compétition », « premier entretien à 1 h »…
  intervalNote?: string;
  // 'constructeur' : fréquence du carnet d'entretien du constructeur ; 'indicatif' : usage courant à confirmer dans le manuel.
  source: 'constructeur' | 'indicatif';
  difficulty: Difficulty;
  summary: string;
  steps: string[];
  // Consommables et outils à prévoir.
  supplies?: string[];
  warnings?: string[];
  // Mots que l'on peut taper pour retrouver la tâche (synonymes, anciens noms).
  keywords: string[];
}

export interface ManualSpec {
  label: string;
  value: string;
}

export interface ManualSource {
  label: string;
  url?: string;
}

export interface Manual {
  id: string;
  title: string;
  // true : manuel de gabarit (indicatif), pas celui du modèle précis.
  generic: boolean;
  intro: string;
  specs: ManualSpec[];
  tasks: ManualTask[];
  sources: ManualSource[];
}

export const MANUAL_DISCLAIMER =
  'Résumé simplifié à titre indicatif. Le manuel du constructeur et votre atelier font foi : couples de serrage, quantités et références y sont donnés précisément. Groad ne remplace pas un contrôle par un professionnel pour les organes de sécurité (freins, direction, roues).';

// Vrai si la tâche a au moins une fréquence : elle peut alors devenir un rappel d'entretien.
export const hasInterval = (task: ManualTask): boolean => task.intervalKm !== undefined || task.intervalHours !== undefined || task.intervalMonths !== undefined;
