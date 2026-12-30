import { normalizeText } from '@/features/geocoding/textMatch';
import type { Activity } from '@/features/routes/types';

// Accès au manuel officiel du constructeur, sans jamais en copier un : seul un lien est construit, ouvert dans un nouvel onglet.
// Trois niveaux, du plus précis au plus général :
// - « portal » : la page « manuels » du constructeur (adresses relevées sur son site, jamais de lien direct vers un PDF inventé) ;
// - « site » : une recherche limitée au site officiel du constructeur (domaine vérifié), pour les marques sans page de manuels connue ;
// - « web » : une recherche web ciblée, pour une marque inconnue.

export type ManualLinkKind = 'portal' | 'site' | 'web';

export interface OfficialManualLink {
  url: string;
  label: string;
  // Nom du site ouvert, pour l'annoncer avant le clic.
  site: string;
  kind: ManualLinkKind;
  // Vrai : page de manuels du constructeur. Faux : recherche (sur son site ou sur le web).
  official: boolean;
}

interface Portal {
  name: string;
  url: string;
  // Types de véhicule couverts par la page : une marque d'auto (BMW, Honda…) n'envoie pas vers les manuels de ses motos.
  for: readonly Activity[];
}

const PORTALS: Record<string, Portal> = {
  ktm: { name: 'ktm.com', url: 'https://www.ktm.com/en-int/service/manuals.html', for: ['moto', 'quad'] },
  husqvarna: { name: 'husqvarna-motorcycles.com', url: 'https://www.husqvarna-motorcycles.com/en-int/service/user-manuals.html', for: ['moto'] },
  gasgas: { name: 'gasgas.com', url: 'https://www.gasgas.com/en-int/service/manuals.html', for: ['moto', 'quad'] },
  yamaha: { name: 'yamaha-motor.eu', url: 'https://www.yamaha-motor.eu/gb/en/service-support/owner-manuals/', for: ['moto', 'quad'] },
  kawasaki: { name: 'kawasaki.eu', url: 'https://www.kawasaki.eu/en/service/Useful_links.html', for: ['moto', 'quad'] },
  bmw: { name: 'manuals.bmw-motorrad.com', url: 'https://manuals.bmw-motorrad.com/', for: ['moto'] },
  bmwmotorrad: { name: 'manuals.bmw-motorrad.com', url: 'https://manuals.bmw-motorrad.com/', for: ['moto'] },
  canam: { name: 'operatorsguides.brp.com', url: 'https://www.operatorsguides.brp.com/', for: ['quad', 'moto'] },
  polaris: { name: 'polaris.com', url: 'https://www.polaris.com/en-us/owners-manuals/', for: ['quad', '4x4'] },
  cfmoto: { name: 'cfmoto.com', url: 'https://www.cfmoto.com/global/media-center/download-center.html', for: ['moto', 'quad', '4x4'] },
  beta: { name: 'betamotor.com', url: 'https://www.betamotor.com/it-it/manuali/', for: ['moto'] },
  sherco: { name: 'sherco.com', url: 'https://www.sherco.com/fr/download-documentation', for: ['moto'] },
  rieju: { name: 'rieju.com', url: 'https://rieju.com/fr/manuel-utilisateur', for: ['moto'] },
  royalenfield: { name: 'royalenfield.com', url: 'https://www.royalenfield.com/fr/fr/after-sales/owners-manual/', for: ['moto'] },
  harleydavidson: { name: 'serviceinfo.harley-davidson.com', url: 'https://serviceinfo.harley-davidson.com/lookup', for: ['moto'] },
  indian: { name: 'shop.indianmotorcycle.com', url: 'https://shop.indianmotorcycle.com/en-us/owners-manuals/', for: ['moto'] },
};

// Honda : pages différentes pour les motos et pour les quads.
const HONDA: Partial<Record<Activity, Portal>> = {
  moto: { name: 'hondamotopub.com', url: 'https://www.hondamotopub.com/HMEE', for: ['moto'] },
  quad: { name: 'powersports.honda.com', url: 'https://powersports.honda.com/downloads/owners-manuals', for: ['quad'] },
};

// Site officiel des marques sans page de manuels connue : un seul domaine pour tous les types de véhicule, ou un par type.
// Domaines relevés sur les sites des constructeurs ; une marque absente d'ici retombe sur la recherche web.
type Sites = string | Partial<Record<Activity, string>>;

const SITES: Record<string, Sites> = {
  // Motos et scooters
  tmracing: 'tm-moto.it',
  montesa: 'montesa.com',
  fantic: 'fantic.com',
  scorpa: 'scorpa.net',
  swm: 'swm-motorcycles.it',
  kove: 'kovemoto.com',
  surron: 'surron.com',
  stark: 'starkfuture.com',
  ducati: 'ducati.com',
  triumph: 'triumphmotorcycles.com',
  motoguzzi: 'motoguzzi.com',
  aprilia: 'aprilia.com',
  piaggio: 'piaggio.com',
  vespa: 'vespa.com',
  mvagusta: 'mvagusta.com',
  cagiva: 'mvagusta.com',
  benelli: 'benellimoto.com',
  voge: 'voge.com',
  mash: 'mash-motors.fr',
  brixton: 'brixton-motorcycles.com',
  zero: 'zeromotorcycles.com',
  kymco: 'kymco.com',
  peugeot: { moto: 'peugeot-motocycles.com', '4x4': 'peugeot.ch' },
  bmw: { '4x4': 'bmw.com' },
  suzuki: 'suzuki.fr',
  // Quads
  arcticcat: 'arcticcat.com',
  segway: 'segway.com',
  tgb: 'tgb.com.tw',
  hisun: 'hisunmotors.com',
  cectek: 'cectek.com',
  sym: 'sym-global.com',
  accessmotor: 'accessmotor.com',
  // 4x4 et voitures
  toyota: 'toyota-europe.com',
  jeep: 'jeep.com',
  landrover: 'landrover.com',
  mitsubishi: 'mitsubishi-motors.ch',
  nissan: 'nissan.ch',
  ford: 'ford.com',
  isuzu: 'isuzu.com',
  mercedesbenz: 'mercedes-benz.com',
  volkswagen: 'volkswagen.ch',
  dacia: 'dacia.ch',
  lada: 'lada.ru',
  ineos: 'ineosautomotive.com',
  mahindra: 'mahindra.com',
  subaru: 'subaru.ch',
  kia: 'kia.com',
  hyundai: 'hyundai.com',
  honda: { '4x4': 'honda.com' },
  mazda: 'mazda.ch',
  chevrolet: 'chevrolet.com',
  gmc: 'gmc.com',
  hummer: 'gmc.com',
  ram: 'ramtrucks.com',
  dodge: 'dodge.com',
  fiat: 'fiat.com',
  citroen: 'citroen.ch',
  renault: 'renault.ch',
  opel: 'opel.ch',
  skoda: 'skoda-auto.com',
  seat: 'seat.ch',
  cupra: 'cupraofficial.ch',
  audi: 'audi.ch',
  volvo: 'volvocars.com',
  mini: 'mini.com',
  porsche: 'porsche.com',
  tesla: 'tesla.com',
  lexus: 'lexus.ch',
  jaguar: 'jaguar.com',
  alfaromeo: 'alfaromeo.com',
  lancia: 'lancia.com',
  maserati: 'maserati.com',
  lamborghini: 'lamborghini.com',
  ferrari: 'ferrari.com',
  mg: 'mgmotor.eu',
  byd: 'byd.com',
  polestar: 'polestar.com',
  gwm: 'gwm-global.com',
  kgm: 'kgm.co.kr',
  daihatsu: 'daihatsu.com',
  tata: 'tatamotors.com',
  uaz: 'uaz.ru',
  chrysler: 'chrysler.com',
  smart: 'smart.com',
  // VTT
  specialized: 'specialized.com',
  trek: 'trekbikes.com',
  giant: 'giant-bicycles.com',
  canyon: 'canyon.com',
  santacruz: 'santacruzbicycles.com',
  cube: 'cube.eu',
  scott: 'scott-sports.com',
  cannondale: 'cannondale.com',
  orbea: 'orbea.com',
  commencal: 'commencal.com',
  lapierre: 'lapierre-bikes.com',
  merida: 'merida-bikes.com',
  yeti: 'yeticycles.com',
  pivot: 'pivotcycles.com',
  ibis: 'ibiscycles.com',
  rockymountain: 'bikes.com',
  norco: 'norco.com',
  transition: 'transitionbikes.com',
  kona: 'konaworld.com',
  marin: 'marinbikes.com',
  gt: 'gtbicycles.com',
  ghost: 'ghost-bikes.com',
  haibike: 'haibike.com',
  focus: 'focus-bikes.com',
  mondraker: 'mondraker.com',
  nukeproof: 'nukeproof.com',
  ytindustries: 'yt-industries.com',
  intense: 'intensecycles.com',
  devinci: 'devinci.com',
  decathlon: 'decathlon.ch',
  moustache: 'moustachebikes.com',
  radon: 'radon-bikes.de',
  rose: 'rosebikes.com',
  propain: 'propain-bikes.com',
  bh: 'bhbikes.com',
  bmc: 'bmc-switzerland.com',
  whyte: 'whytebikes.com',
};

const makeKey = (make: string): string => normalizeText(make).replace(/[^a-z0-9]/g, '');

function portalFor(activity: Activity, make: string): Portal | null {
  const key = makeKey(make);
  if (key === 'honda') return HONDA[activity] ?? null;
  const portal = PORTALS[key];
  return portal?.for.includes(activity) ? portal : null;
}

// Domaine du site officiel d'une marque pour ce type de véhicule, ou null.
export function officialSiteFor(activity: Activity, make: string): string | null {
  const entry = SITES[makeKey(make)];
  if (entry === undefined) return null;
  if (typeof entry === 'string') return entry;
  return entry[activity] ?? null;
}

// Marque dont un lien (page de manuels ou site officiel) est connu pour ce type de véhicule.
export const hasOfficialLink = (activity: Activity, make: string): boolean => portalFor(activity, make) !== null || officialSiteFor(activity, make) !== null;

const clean = (value: string | undefined): string => (value ?? '').trim().replace(/\s+/g, ' ');
const search = (query: string): string => `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;

export function officialManualLink(vehicle: { activity: Activity; make: string; model: string; year?: number }): OfficialManualLink | null {
  const make = clean(vehicle.make);
  const model = clean(vehicle.model);
  if (make === '') return null;
  const portal = portalFor(vehicle.activity, make);
  if (portal) return { url: portal.url, label: `Ouvrir le manuel officiel ${make}`, site: portal.name, kind: 'portal', official: true };

  const target = [make, model].filter(Boolean).join(' ');
  const words = [model, vehicle.year].filter((part) => part !== '' && part !== undefined);
  const domain = officialSiteFor(vehicle.activity, make);
  if (domain) {
    const query = [`site:${domain}`, ...words, "manuel du propriétaire owner's manual"].join(' ');
    return { url: search(query), label: `Chercher le manuel officiel ${target}`, site: domain, kind: 'site', official: false };
  }
  const query = [make, ...words, 'manuel du propriétaire officiel pdf'].join(' ');
  return { url: search(query), label: `Chercher le manuel officiel ${target}`, site: 'duckduckgo.com', kind: 'web', official: false };
}
