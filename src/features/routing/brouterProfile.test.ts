import { describe, expect, it } from 'vitest';
import { motorProfile } from './brouterProfile';

describe('motorProfile', () => {
  it('règle les surcoûts selon la préférence terrain', () => {
    const roads = motorProfile('car', 0);
    expect(roads).toContain('multiply 1 classfactor');
    expect(roads).toContain('multiply 5 gradefactor');

    const terrain = motorProfile('car', 100);
    expect(terrain).toContain('multiply 5 classfactor');
    expect(terrain).toContain('multiply 1 gradefactor');

    const neutral = motorProfile('car', 50);
    expect(neutral).toContain('multiply 3 classfactor');
    expect(neutral).toContain('multiply 3 gradefactor');
  });

  it('borne la préférence à 0–100', () => {
    expect(motorProfile('car', -40)).toBe(motorProfile('car', 0));
    expect(motorProfile('car', 400)).toBe(motorProfile('car', 100));
  });

  it('choisit le tag d’accès selon le véhicule', () => {
    expect(motorProfile('car', 50)).toContain('motorcar=');
    expect(motorProfile('car', 50)).not.toContain('motorcycle=');
    expect(motorProfile('moto', 50)).toContain('motorcycle=');
    expect(motorProfile('moto', 50)).not.toContain('motorcar=');
  });

  it('décrit les contextes global, way et node avec des parenthèses équilibrées', () => {
    const text = motorProfile('moto', 70);
    for (const context of ['---context:global', '---context:way', '---context:node']) expect(text).toContain(context);
    expect([...text].filter((c) => c === '(').length).toBe([...text].filter((c) => c === ')').length);
    expect(text).not.toMatch(/undefined|NaN/);
  });

  it('réserve les sentiers aux véhicules explicitement autorisés, par leur tag ou à défaut par motor_vehicle', () => {
    const text = motorProfile('moto', 70);
    expect(text).toMatch(/and highway=path\|bridleway\s+\( switch motorcycle=\s+motor_vehicle=yes\|designated\|permissive\s+motorcycle=yes\|designated\|permissive \)/);
    // Un tag propre au véhicule l'emporte sur motor_vehicle : motorcycle=no n'est pas contourné.
    expect(motorProfile('car', 70)).toMatch(/switch motorcar=\s+motor_vehicle=yes/);
  });
});
