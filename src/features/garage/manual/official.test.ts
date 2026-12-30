import { describe, expect, it } from 'vitest';
import { officialManualLink } from './official';

describe('manuel officiel du constructeur', () => {
  it('ouvre la page des manuels du constructeur quand elle est connue', () => {
    expect(officialManualLink({ activity: 'moto', make: 'Husqvarna', model: 'FE 350', year: 2023 })).toMatchObject({ official: true, url: 'https://www.husqvarna-motorcycles.com/en-int/service/user-manuals.html', label: 'Ouvrir le manuel officiel Husqvarna' });
    expect(officialManualLink({ activity: 'moto', make: 'ktm', model: '300 EXC' })?.url).toBe('https://www.ktm.com/en-int/service/manuals.html');
    expect(officialManualLink({ activity: 'moto', make: 'GAS GAS', model: 'EC 300' })?.url).toBe('https://www.gasgas.com/en-int/service/manuals.html');
    expect(officialManualLink({ activity: 'quad', make: 'Can-Am', model: 'Outlander 850' })?.url).toBe('https://www.operatorsguides.brp.com/');
    expect(officialManualLink({ activity: 'quad', make: 'CF Moto', model: 'CFORCE 520' })?.official).toBe(true);
  });

  it('distingue les motos et les quads Honda', () => {
    expect(officialManualLink({ activity: 'moto', make: 'Honda', model: 'CRF 450' })?.url).toBe('https://www.hondamotopub.com/HMEE');
    expect(officialManualLink({ activity: 'quad', make: 'Honda', model: 'TRX 420 Rancher' })?.url).toBe('https://powersports.honda.com/downloads/owners-manuals');
  });

  it('ne mélange pas les manuels d’une marque d’autos et de motos', () => {
    expect(officialManualLink({ activity: '4x4', make: 'BMW', model: 'X5' })).toMatchObject({ official: false });
    expect(officialManualLink({ activity: 'moto', make: 'BMW', model: 'R 1250 GS' })?.official).toBe(true);
    expect(officialManualLink({ activity: '4x4', make: 'Honda', model: 'CR-V' })?.official).toBe(false);
  });

  it('limite la recherche au site officiel du constructeur quand on connaît son domaine', () => {
    const link = officialManualLink({ activity: '4x4', make: 'Suzuki', model: 'Jimny', year: 2021 });
    expect(link).toMatchObject({ kind: 'site', official: false, site: 'suzuki.fr', label: 'Chercher le manuel officiel Suzuki Jimny' });
    const url = new URL(link?.url ?? '');
    expect(url.origin).toBe('https://duckduckgo.com');
    expect(url.searchParams.get('q')).toBe("site:suzuki.fr Jimny 2021 manuel du propriétaire owner's manual");
  });

  it('choisit le domaine selon le type de véhicule d\'une marque présente dans plusieurs', () => {
    expect(officialManualLink({ activity: 'moto', make: 'Peugeot', model: 'XPS 50' })?.site).toBe('peugeot-motocycles.com');
    expect(officialManualLink({ activity: '4x4', make: 'Peugeot', model: '3008' })?.site).toBe('peugeot.ch');
    expect(officialManualLink({ activity: '4x4', make: 'BMW', model: 'X5' })).toMatchObject({ kind: 'site', site: 'bmw.com' });
    expect(officialManualLink({ activity: '4x4', make: 'Honda', model: 'CR-V' })).toMatchObject({ kind: 'site', site: 'honda.com' });
    expect(officialManualLink({ activity: 'vtt', make: 'Honda', model: 'x' })?.kind).toBe('web');
  });

  it('ouvre la page des manuels des marques de motos qui en ont une', () => {
    expect(officialManualLink({ activity: 'moto', make: 'Beta', model: 'RR 300' })).toMatchObject({ kind: 'portal', official: true, url: 'https://www.betamotor.com/it-it/manuali/' });
    expect(officialManualLink({ activity: 'moto', make: 'Harley-Davidson', model: 'Sportster' })?.url).toBe('https://serviceinfo.harley-davidson.com/lookup');
    expect(officialManualLink({ activity: 'moto', make: 'Royal Enfield', model: 'Himalayan' })?.kind).toBe('portal');
    expect(officialManualLink({ activity: 'moto', make: 'Sherco', model: 'SEF 300' })?.kind).toBe('portal');
  });

  it('retombe sur une recherche web ciblée pour une marque inconnue', () => {
    const link = officialManualLink({ activity: '4x4', make: 'Marque Inconnue', model: 'Modèle X', year: 2021 });
    expect(link).toMatchObject({ kind: 'web', official: false, site: 'duckduckgo.com' });
    const url = new URL(link?.url ?? '');
    expect(url.origin).toBe('https://duckduckgo.com');
    expect(url.searchParams.get('q')).toBe('Marque Inconnue Modèle X 2021 manuel du propriétaire officiel pdf');
  });

  it('n’échappe pas la saisie dans l’adresse et ignore les espaces superflus', () => {
    const link = officialManualLink({ activity: '4x4', make: '  Mon & Marque ', model: 'x=1&y=2 #z' });
    expect(new URL(link?.url ?? '').searchParams.get('q')).toBe('Mon & Marque x=1&y=2 #z manuel du propriétaire officiel pdf');
    expect(link?.url.startsWith('https://')).toBe(true);
  });

  it('ne propose rien sans marque', () => {
    expect(officialManualLink({ activity: 'moto', make: '', model: '' })).toBeNull();
    expect(officialManualLink({ activity: 'moto', make: '   ', model: 'FE 350' })).toBeNull();
  });
});