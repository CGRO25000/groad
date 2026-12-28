import * as THREE from 'three';
import type { BodyKind } from '../catalog';
import { buildCar } from './car';
import { createPalette, setXray as setShellXray, type Palette } from './materials';
import { buildMoto } from './moto';
import { buildMtb } from './mtb';
import { buildQuad } from './quad';

// Modèles 3D construits à la volée : formes détaillées aux proportions du type de véhicule, pas des plans du constructeur.

function build(kind: BodyKind, palette: Palette): THREE.Group {
  switch (kind) {
    case 'enduro':
    case 'trail':
    case 'route':
      return buildMoto(kind, palette);
    case 'quad':
    case 'quadsport':
      return buildQuad(kind, palette);
    case 'vtt':
      return buildMtb(palette);
    default:
      return buildCar(kind, palette);
  }
}

// Modèle 3D d'un gabarit de véhicule, de la couleur du véhicule. À libérer avec disposeObject.
export function buildVehicle(kind: BodyKind, color: string): THREE.Group {
  const palette = createPalette(color);
  const model = build(kind, palette);
  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  model.userData.palette = palette;
  return model;
}

// Vue technique : enveloppe translucide pour voir moteur, transmission et châssis.
export function setVehicleXray(model: THREE.Object3D, on: boolean): void {
  const palette = model.userData.palette as Palette | undefined;
  if (!palette) return;
  setShellXray(palette, on);
  const shell = new Set<THREE.Material>(palette.shell);
  model.traverse((child) => {
    const material = (child as THREE.Mesh).material as THREE.Material | undefined;
    if (material && shell.has(material)) child.castShadow = !on;
  });
}

// Libère la mémoire graphique d'un modèle construit par buildVehicle.
export function disposeObject(root: THREE.Object3D): void {
  const materialsSeen = new Set<THREE.Material>();
  const palette = root.userData.palette as Palette | undefined;
  if (palette) for (const value of Object.values(palette)) if (value instanceof THREE.Material) materialsSeen.add(value);
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((mat) => materialsSeen.add(mat));
    else if (material) materialsSeen.add(material);
  });
  materialsSeen.forEach((material) => material.dispose());
}
