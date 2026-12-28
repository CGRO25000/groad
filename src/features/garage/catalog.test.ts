import { describe, expect, it } from 'vitest';
import { bodyKindOf, canonicalMake, catalogSize, makesFor, modelsOf, resolveModel, suggestMakes, suggestModels } from './catalog';
import { fuzzyScore } from './fuzzy';

describe('recherche tolérante', () => {
  it('ignore accents, casse, espaces et ponctuation', () => {
    expect(fuzzyScore('fe350', 'FE 350')).toBe(1);
    expect(fuzzyScore('ténéré 700', 'Tenere-700')).toBe(1);
  });

  it('tolère une faute de frappe mais pas un autre numéro de modèle', () => {
    expect(fuzzyScore('husqvarma', 'Husqvarna')).toBeGreaterThan(0.7);
    expect(fuzzyScore('fe 450', 'FE 350')).toBeLessThan(0.55);
  });
});

describe('catalogue', () => {
  it('couvre un large choix de marques et de modèles', () => {
    const size = catalogSize();
    expect(size.makes).toBeGreaterThan(120);
    expect(size.models).toBeGreaterThan(1500);
    expect(makesFor('moto')).toEqual(expect.arrayContaining(['Husqvarna', 'KTM', 'Yamaha', 'BMW']));
    expect(makesFor('4x4')).toEqual(expect.arrayContaining(['Toyota', 'Suzuki', 'Land Rover']));
    expect(makesFor('vtt')).toEqual(expect.arrayContaining(['Specialized', 'Trek']));
    expect(makesFor('rando')).toEqual([]);
  });

  it('suggère les marques malgré une faute de frappe', () => {
    expect(suggestMakes('moto', 'husqvarma')[0]).toBe('Husqvarna');
    expect(suggestMakes('moto', 'yamha')[0]).toBe('Yamaha');
    expect(suggestMakes('4x4', 'land')[0]).toBe('Land Rover');
    expect(suggestMakes('moto', '').length).toBe(6);
  });

  it('propose les modèles d’une marque, ou de toutes les marques sans marque', () => {
    expect(suggestModels('moto', 'Husqvarna', 'fe350')[0]).toMatchObject({ make: 'Husqvarna', model: 'FE 350', kind: 'enduro' });
    expect(suggestModels('moto', 'husqvarma', 'fe 350')[0].model).toBe('FE 350');
    const any = suggestModels('moto', '', 'fe 350');
    expect(any[0]).toMatchObject({ make: 'Husqvarna', model: 'FE 350' });
    expect(modelsOf('moto', 'Husqvarna').map((m) => m.model)).toContain('FE 350');
  });

  it('retrouve la marque et le modèle d’un véhicule saisi à la main', () => {
    expect(canonicalMake('moto', 'HUSQVARNA')).toBe('Husqvarna');
    expect(canonicalMake('moto', 'inconnue')).toBeNull();
    expect(resolveModel('moto', 'husqvarna', 'fe350')).toMatchObject({ make: 'Husqvarna', model: 'FE 350' });
    expect(resolveModel('moto', 'Husqvarna', 'FE 350 Rally')).toBeNull();
  });

  it('déduit le gabarit pour la vue 3D et le manuel', () => {
    expect(bodyKindOf('moto', 'Husqvarna', 'FE 350')).toBe('enduro');
    expect(bodyKindOf('moto', 'Yamaha', 'Ténéré 700')).toBe('trail');
    expect(bodyKindOf('moto', 'Yamaha', 'MT-07')).toBe('route');
    expect(bodyKindOf('4x4', 'Suzuki', 'Jimny')).toBe('suv');
    expect(bodyKindOf('4x4', 'Toyota', 'Hilux')).toBe('pickup');
    expect(bodyKindOf('4x4', 'Volkswagen', 'Transporter T6')).toBe('van');
    expect(bodyKindOf('vtt', 'Specialized', 'Stumpjumper')).toBe('vtt');
  });

  it('connaît les quads : utilitaires et sport', () => {
    expect(makesFor('quad')).toEqual(expect.arrayContaining(['Yamaha', 'Polaris', 'Can-Am', 'CFMOTO']));
    expect(bodyKindOf('quad', 'Yamaha', 'Grizzly 700')).toBe('quad');
    expect(bodyKindOf('quad', 'Yamaha', 'YFZ 450R')).toBe('quadsport');
    expect(bodyKindOf('quad', 'Can-Am', 'Outlander 850')).toBe('quad');
    expect(bodyKindOf('quad', '', '')).toBe('quad');
    expect(suggestModels('quad', 'Yamaha', 'grizzli 700')[0]).toMatchObject({ make: 'Yamaha', model: 'Grizzly 700', kind: 'quad' });
  });

  it('prend un gabarit par défaut pour un véhicule inconnu', () => {
    expect(bodyKindOf('moto', '', '')).toBe('trail');
    expect(bodyKindOf('4x4', 'Marque inconnue', 'X')).toBe('suv');
    expect(bodyKindOf('vtt', '', '')).toBe('vtt');
    expect(bodyKindOf('rando', '', '')).toBeNull();
    // Marque connue, modèle absent du catalogue : gabarit dominant de la marque.
    expect(bodyKindOf('moto', 'Husqvarna', 'FE 350 Rally')).toBe('enduro');
  });
});
