import * as THREE from 'three';
import { carSpec, type CarKind, type Vec3 } from './hotspots';
import type { Palette } from './materials';
import { arcSlab, pipe, place, rbox, roundedPolygon, slab, spring, tube } from './primitives';
import { buildWheel } from './wheels';

// 4x4, voiture, pick-up ou utilitaire : caisse aux angles adoucis, vitrage, feux, roues, et en dessous (visible en vue technique) moteur, boîte, transmissions et échappement.

export function buildCar(kind: CarKind, p: Palette): THREE.Group {
  const s = carSpec(kind);
  const { length: L, height: H, width: W, wheelR: r } = s;
  const g = new THREE.Group();
  const x = (u: number) => (u - 0.5) * L;
  const bodyW = W * 0.88;
  const half = bodyW / 2;
  const off = kind === 'suv' || kind === 'pickup';
  const xF = x(s.uFront);
  const xR = x(s.uRear);
  const wheelZ = half - 0.03;
  const outline = (list: CarSpecPoints) => list.map(([u, v]) => [x(u), v * H] as const);

  // ------------------------------------------------------------ Caisse et vitrage
  g.add(slab(roundedPolygon(outline(s.profile), 0.1), bodyW, p.paint, 0.07));
  g.add(slab(roundedPolygon(outline(s.glass), 0.05), W * 0.9, p.glass, 0.012));
  // Montants, ligne de ceinture et portières
  for (const z of [-1, 1]) {
    const side = (half + 0.004) * z;
    const doorTop = H * (kind === 'van' ? 0.9 : 0.66);
    for (const u of kind === 'van' ? [0.36, 0.6] : [0.34, 0.58]) g.add(rbox([0.008, doorTop - H * 0.26, 0.006], [x(u), (doorTop + H * 0.26) / 2, side], p.trim, 0, 0.002));
    g.add(rbox([L * 0.7, 0.012, 0.006], [x(0.5), H * 0.4, side], p.trim, 0, 0.002));
    g.add(rbox([0.12, 0.018, 0.012], [x(0.4), H * 0.46, side + 0.004 * z], p.chrome, 0, 0.005), rbox([0.12, 0.018, 0.012], [x(0.64), H * 0.46, side + 0.004 * z], p.chrome, 0, 0.005));
    // Rétroviseurs
    g.add(rbox([0.12, 0.08, 0.06], [x(0.71), H * (kind === 'van' ? 0.76 : 0.7), (half + 0.04) * z], p.paintDark, 0, 0.02));
  }

  // ------------------------------------------------------------ Roues, passages de roue
  const wheelOptions = {
    radius: r,
    width: off ? 0.26 : kind === 'van' ? 0.2 : 0.21,
    height: r * (off ? 0.46 : 0.38),
    rimWidth: off ? 0.19 : 0.16,
    style: 'cast' as const,
    knobs: off ? 26 : 0,
    knobSize: [0.045, 0.026, 0.04] as const,
    spokes: off ? 6 : 5,
    rim: kind === 'car' ? p.metal : p.frame,
  };
  for (const u of [s.uRear, s.uFront]) {
    for (const z of [-1, 1]) {
      const wheel = buildWheel(wheelOptions, p);
      wheel.position.set(x(u), r, z * wheelZ);
      if (z < 0) wheel.rotation.y = Math.PI;
      g.add(wheel);
      g.add(place(arcSlab(r + 0.012, r + 0.07, 0, Math.PI, 0.07, p.trim, 0.012), [x(u), r, z * (half + 0.006)]));
    }
  }

  // ------------------------------------------------------------ Feux, calandre, pare-chocs
  for (const z of [-1, 1]) {
    g.add(rbox([0.05, 0.1, 0.32], [x(1) - 0.01, H * 0.52, z * W * 0.3], p.lamp, 0, 0.02));
    g.add(rbox([0.045, 0.02, 0.34], [x(1) - 0.012, H * 0.52 + 0.07, z * W * 0.3], p.chrome, 0, 0.008));
    g.add(rbox([0.04, 0.1, 0.22], [x(0) + 0.01, H * (kind === 'van' ? 0.7 : 0.52), z * W * 0.34], p.tail, 0, 0.02));
  }
  g.add(rbox([0.05, H * 0.1, W * 0.4], [x(1) - 0.008, H * 0.43, 0], p.trim, 0, 0.012));
  for (let i = 0; i < 4; i++) g.add(rbox([0.06, 0.012, W * 0.38], [x(1) + 0.002, H * 0.4 + i * 0.03, 0], p.chrome, 0, 0.004));
  g.add(rbox([0.2, 0.17, W * 0.92], [x(1) - 0.04, H * 0.26, 0], off ? p.trim : p.paintDark, 0, 0.05), rbox([0.2, 0.17, W * 0.92], [x(0) + 0.04, H * 0.26, 0], off ? p.trim : p.paintDark, 0, 0.05));
  if (kind === 'pickup') {
    g.add(rbox([L * 0.37, 0.02, W * 0.74], [x(0.2), H * 0.6 + 0.005, 0], p.trim, 0, 0.005));
    for (const z of [-1, 1]) g.add(rbox([L * 0.38, 0.045, 0.05], [x(0.2), H * 0.6 + 0.02, z * (half - 0.03)], p.trim, 0, 0.015));
  }
  if (kind === 'suv') {
    // Galerie de toit et roue de secours
    for (const z of [-1, 1]) g.add(tube([x(0.14), H + 0.045, z * 0.62], [x(0.56), H + 0.045, z * 0.62], 0.014, p.metal));
    for (const u of [0.2, 0.36, 0.5]) g.add(tube([x(u), H + 0.045, -0.62], [x(u), H + 0.045, 0.62], 0.012, p.metal));
    const spare = buildWheel({ ...wheelOptions, radius: r * 0.96, height: r * 0.44 }, p);
    g.add(place(spare, [x(0) - 0.14, H * 0.5, 0], [0, -Math.PI / 2, 0]));
  }

  // ------------------------------------------------------------ Dessous : châssis, moteur, transmission, échappement
  for (const z of [-1, 1]) g.add(tube([x(0.04), H * 0.2 - 0.04, 0.42 * z], [x(0.97), H * 0.2 - 0.04, 0.42 * z], 0.04, p.frame, 0.04, 12));
  g.add(rbox([0.78, 0.5, 0.62], [x(0.88), H * 0.4, 0], p.cast, 0, 0.05));
  g.add(rbox([0.5, 0.06, 0.5], [x(0.89), H * 0.4 + 0.28, 0], p.metal, 0, 0.02));
  g.add(rbox([0.06, H * 0.2, W * 0.5], [x(0.975), H * 0.45, 0], p.metal, 0, 0.01));
  g.add(tube([x(0.76), H * 0.2, 0], [x(0.58), H * 0.2, 0], 0.13, p.cast, 0.1, 20));
  if (off) g.add(rbox([0.3, 0.3, 0.34], [x(0.55), H * 0.2, 0], p.cast, 0, 0.04));
  g.add(tube([x(off ? 0.52 : 0.58), H * 0.2, 0], [xR, r * 0.9, 0], 0.04, p.metal, 0.04, 12));
  g.add(rbox([0.3, 0.26, 0.3], [xF, r * 0.9, 0], p.cast, 0, 0.06), rbox([0.3, 0.26, 0.3], [xR, r * 0.9, 0], p.cast, 0, 0.06));
  g.add(tube([xF, r, -wheelZ], [xF, r, wheelZ], 0.03, p.metal), tube([xR, r, -wheelZ], [xR, r, wheelZ], 0.03, p.metal));
  g.add(rbox([0.8, 0.22, 0.8], [x(0.33), H * 0.2, 0], p.trim, 0, 0.04));
  g.add(pipe([[x(0.92), H * 0.2, 0.25], [x(0.7), H * 0.17, 0.3], [x(0.35), H * 0.16, 0.3], [x(0.1), H * 0.18, 0.3]], 0.035, p.metal, false, 12));
  g.add(tube([x(0.1), H * 0.18, 0.3], [x(0.01), H * 0.2, 0.3], 0.1, p.metal, 0.1, 20));
  for (const z of [-1, 1]) {
    const spot: Vec3 = [xR, r * 1.1, z * (half - 0.25)];
    g.add(spring(spot, [spot[0], 2 * r + 0.1, spot[2]], 0.055, 7, 0.011, p.anodized), tube(spot, [spot[0], 2 * r + 0.1, spot[2]], 0.025, p.trim, 0.025, 12));
    g.add(spring([xF, r * 1.1, z * (half - 0.4)], [xF, 2 * r + 0.1, z * (half - 0.4)], 0.055, 7, 0.011, p.anodized));
  }
  // Habitacle : sièges, planche de bord, volant
  for (const z of [-1, 1]) {
    g.add(rbox([0.5, 0.12, 0.5], [x(0.45), H * 0.34, z * 0.4], p.seat, 0, 0.04), rbox([0.12, H * 0.28, 0.5], [x(0.38), H * 0.48, z * 0.4], p.seat, 0.1, 0.04));
  }
  g.add(rbox([0.3, 0.2, W * 0.7], [x(0.78), H * 0.56, 0], p.trim, 0, 0.05));
  g.add(place(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 10, 28), p.trim), [x(0.7), H * 0.62, -0.4], [0, 1.1, 0]));
  return g;
}

type CarSpecPoints = readonly (readonly [number, number])[];
