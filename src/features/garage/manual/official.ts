import { normalizeText } from '@/features/geocoding/textMatch';
import type { Activity } from '@/features/routes/types';

// Accès au manuel officiel du constructeur : page « manuels » de son site quand elle est connue, sinon une recherche web ciblée.
// Les pages ci-dessous sont les portails officiels de téléchargement (vérifiés) ; on n'invente jamais de lien direct vers un PDF.

export interface OfficialManualLink {
  url: string;
  label: string;
  // Nom du site ouvert, pour l'annoncer avant le clic.
  site: string;
  // Vrai : portail du constructeur. Faux : simple recherche web.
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
};

// Honda : pages différentes pour les motos et pour les quads.
const HONDA: Partial<Record<Activity, Portal>> = {
  moto: { name: 'hondamotopub.com', url: 'https://www.hondamotopub.com/HMEE', for: ['moto'] },
  quad: { name: 'powersports.honda.com', url: 'https://powersports.honda.com/downloads/owners-manuals', for: ['quad'] },
};

function portalFor(activity: Activity, make: string): Portal | null {
  const key = normalizeText(make).replace(/[^a-z0-9]/g, '');
  if (key === 'honda') return HONDA[activity] ?? null;
  const portal = PORTALS[key];
  return portal?.for.includes(activity) ? portal : null;
}

const clean = (value: string | undefined): string => (value ?? '').trim().replace(/\s+/g, ' ');

export function officialManualLink(vehicle: { activity: Activity; make: string; model: string; year?: number }): OfficialManualLink | null {
  const make = clean(vehicle.make);
  const model = clean(vehicle.model);
  if (make === '') return null;
  const portal = portalFor(vehicle.activity, make);
  if (portal) return { url: portal.url, label: `Ouvrir le manuel officiel ${make}`, site: portal.name, official: true };
  const query = [make, model, vehicle.year, 'manuel du propriétaire officiel pdf'].filter((part) => part !== '' && part !== undefined).join(' ');
  return { url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`, label: `Chercher le manuel officiel ${[make, model].filter(Boolean).join(' ')}`, site: 'duckduckgo.com', official: false };
}
