import * as THREE from 'three';

// Matériaux des modèles 3D : peinture vernie, plastiques, métaux et caoutchouc réalistes (PBR), éclairés par l'environnement de la scène.

export interface Palette {
  // Carrosserie à la couleur du véhicule, et sa teinte sombre.
  paint: THREE.MeshPhysicalMaterial;
  paintDark: THREE.MeshPhysicalMaterial;
  // Peinture qui reste opaque en vue technique (cadre de vélo).
  solid: THREE.MeshPhysicalMaterial;
  // Plastiques de carrosserie, noirs et mats (rendus translucides en vue technique).
  plastic: THREE.MeshStandardMaterial;
  // Plastiques et pièces noires qui restent visibles en vue technique.
  trim: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  anodized: THREE.MeshStandardMaterial;
  cast: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
  disc: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  lamp: THREE.MeshStandardMaterial;
  tail: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  // Couleur d'accent (pièces anodisées, ressorts), complémentaire de la peinture.
  accent: THREE.Color;
  // Matériaux de l'enveloppe : ils deviennent translucides en vue technique pour montrer l'intérieur.
  shell: THREE.Material[];
}

const SHELL_OPACITY = 'baseOpacity';

export function createPalette(color: string): Palette {
  const base = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const accent = hsl.s < 0.25 ? new THREE.Color(0xf59e0b) : new THREE.Color().setHSL((hsl.h + 0.5) % 1, 0.8, 0.52);
  const standard = (c: THREE.ColorRepresentation, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color: c, roughness, metalness });
  const lacquer = (c: THREE.ColorRepresentation) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06 });

  const paint = lacquer(base);
  const paintDark = lacquer(base.clone().multiplyScalar(0.5));
  const plastic = standard(0x1b1e24, 0.6, 0.05);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0d1620, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.62, clearcoat: 1 });
  glass.userData[SHELL_OPACITY] = 0.62;
  const white = standard(0xe9edf2, 0.5, 0.05);

  return {
    paint,
    paintDark,
    solid: lacquer(base),
    plastic,
    trim: standard(0x111316, 0.7, 0.05),
    frame: standard(0x2a2f36, 0.45, 0.7),
    metal: standard(0xb7bcc4, 0.38, 1),
    chrome: standard(0xe8ecf1, 0.12, 1),
    anodized: standard(accent, 0.4, 0.6),
    cast: standard(0x4b5058, 0.48, 0.85),
    rubber: standard(0x131313, 0.92, 0),
    seat: standard(0x0e1013, 0.85, 0),
    disc: new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.32, metalness: 1, side: THREE.DoubleSide }),
    glass,
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xfff1c0, emissiveIntensity: 0.9, roughness: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xdc2626, emissiveIntensity: 0.7, roughness: 0.3 }),
    white,
    accent,
    shell: [paint, paintDark, plastic, glass, white],
  };
}

// Vue technique : l'enveloppe devient presque transparente et laisse voir moteur, transmission et châssis.
export function setXray(palette: Palette, on: boolean): void {
  for (const material of palette.shell) {
    const opacity = (material.userData[SHELL_OPACITY] as number | undefined) ?? 1;
    material.transparent = on || opacity < 1;
    material.opacity = on ? 0.12 : opacity;
    material.depthWrite = !on;
    material.needsUpdate = true;
  }
}
