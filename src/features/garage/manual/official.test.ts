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

  it('retombe sur une recherche web ciblée pour une marque sans page connue', () => {
    const link = officialManualLink({ activity: '4x4', make: 'Suzuki', model: 'Jimny', year: 2021 });
    expect(link).toMatchObject({ official: false, site: 'duckduckgo.com' });
    const url = new URL(link?.url ?? '');
    expect(url.origin).toBe('https://duckduckgo.com');
    expect(url.searchParams.get('q')).toBe('Suzuki Jimny 2021 manuel du propriétaire officiel pdf');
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