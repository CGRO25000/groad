import * as THREE from 'three';
import { MTB_FRONT_AXLE, MTB_REAR_AXLE, MTB_WHEEL_R, type Vec3 } from './hotspots';
import type { Palette } from './materials';
import { beam, brakeDisc, disk, pipe, place, rbox, slab, smoothShape, sphere, tube } from './primitives';
import { buildWheel } from './wheels';

// VTT tout suspendu : cadre en tubes hydroformés, fourche à suspension, freins à disque, transmission.

export function buildMtb(p: Palette): THREE.Group {
  const g = new THREE.Group();
  const r = MTB_WHEEL_R;
  const [fx, fy] = MTB_FRONT_AXLE;
  const [rx, ry] = MTB_REAR_AXLE;

  const wheelOptions = { radius: r, width: 0.065, height: 0.075, rimWidth: 0.032, style: 'wire' as const, knobs: 44, knobSize: [0.022, 0.013, 0.018] as const, spokes: 32, rim: p.frame };
  const front = buildWheel(wheelOptions, p);
  front.position.set(fx, fy, 0);
  const rear = buildWheel(wheelOptions, p);
  rear.position.set(rx, ry, 0);
  g.add(front, rear);

  // ------------------------------------------------------------ Cadre
  const bb: Vec3 = [0, 0.3, 0];
  const seatTop: Vec3 = [-0.2, 0.7, 0];
  const headTop: Vec3 = [0.455, 0.8, 0];
  const headBottom: Vec3 = [0.5, 0.64, 0];
  g.add(tube(bb, seatTop, 0.0225, p.solid, 0.0225, 18));
  g.add(tube([-0.188, 0.66, 0], [0.46, 0.77, 0], 0.021, p.solid, 0.025, 18));
  g.add(tube(bb, [0.5, 0.67, 0], 0.0235, p.solid, 0.03, 18));
  g.add(tube(headBottom, headTop, 0.031, p.solid, 0.031, 18));
  for (const s of [-1, 1]) {
    g.add(tube([0, 0.3, 0.03 * s], [rx, ry, 0.065 * s], 0.0145, p.solid, 0.0105, 14));
    g.add(tube([-0.185, 0.63, 0.025 * s], [rx, ry, 0.065 * s], 0.0115, p.solid, 0.0095, 14));
  }
  g.add(rbox([0.09, 0.07, 0.1], bb, p.metal, 0, 0.02));

  // Amortisseur arrière et biellette
  g.add(tube([-0.12, 0.665, 0], [0.04, 0.42, 0], 0.022, p.trim, 0.022, 16));
  g.add(tube([-0.1, 0.63, 0], [-0.03, 0.52, 0], 0.026, p.anodized, 0.026, 16));
  g.add(beam([-0.185, 0.63, 0], [0.0, 0.5, 0], 0.016, 0.024, p.anodized, 0.006), sphere(0.017, [0.04, 0.42, 0], p.metal));

  // Fourche à suspension : couronne, plongeurs, fourreaux
  const crown: Vec3 = [0.47, 0.75, 0];
  const forkAt = (t: number, z = 0): Vec3 => [crown[0] + (fx - crown[0]) * t, crown[1] + (fy - crown[1]) * t, z];
  g.add(tube(headBottom, [0.472, 0.74, 0], 0.016, p.metal, 0.016, 12));
  g.add(rbox([0.045, 0.028, 0.13], forkAt(0.05), p.anodized, 0.1, 0.01));
  for (const s of [-1, 1]) {
    g.add(tube(forkAt(0.05, 0.045 * s), forkAt(0.5, 0.045 * s), 0.0175, p.anodized, 0.0175, 16));
    g.add(tube(forkAt(0.45, 0.045 * s), forkAt(1, 0.045 * s), 0.0215, p.trim, 0.0215, 16));
  }
  g.add(tube([fx, fy, -0.06], [fx, fy, 0.06], 0.01, p.chrome));

  // ------------------------------------------------------------ Cockpit
  g.add(rbox([0.06, 0.04, 0.05], [0.465, 0.835, 0], p.anodized, 0, 0.012));
  g.add(pipe([[0.44, 0.85, -0.38], [0.44, 0.86, -0.2], [0.44, 0.86, 0.2], [0.44, 0.85, 0.38]], 0.0115, p.metal, false, 12));
  for (const s of [-1, 1]) {
    g.add(tube([0.44, 0.85, 0.28 * s], [0.44, 0.85, 0.385 * s], 0.0165, p.rubber, 0.0165, 14));
    g.add(pipe([[0.45, 0.865, 0.25 * s], [0.5, 0.855, 0.27 * s], [0.54, 0.83, 0.285 * s]], 0.005, p.anodized));
    g.add(rbox([0.035, 0.03, 0.03], [0.44, 0.868, 0.22 * s], p.trim, 0, 0.006));
  }
  // Tige de selle, selle
  g.add(tube(seatTop, [-0.235, 0.81, 0], 0.0155, p.chrome, 0.0155, 14), tube([-0.21, 0.72, 0], [-0.21, 0.725, 0], 0.02, p.anodized, 0.02, 14));
  g.add(
    slab(
      smoothShape(
        [
          [-0.15, 0.0],
          [-0.06, 0.03],
          [0.09, 0.038],
          [0.14, 0.02],
          [0.1, -0.006],
          [-0.1, -0.012],
        ],
        8,
      ),
      0.1,
      p.seat,
      0.016,
      0,
    ).translateX(-0.255).translateY(0.825),
  );

  // ------------------------------------------------------------ Transmission
  g.add(disk(0.092, 0.006, [0, 0.3, 0.07], p.metal, 40), disk(0.06, 0.008, [0, 0.3, 0.065], p.cast, 32));
  g.add(pipe([[0, 0.3, 0.085], [-0.03, 0.17, 0.1]], 0.0125, p.metal), pipe([[0, 0.3, 0.085], [0.03, 0.43, 0.1]], 0.0125, p.metal));
  g.add(rbox([0.1, 0.012, 0.075], [-0.03, 0.165, 0.135], p.trim, 0, 0.004), rbox([0.1, 0.012, 0.075], [0.03, 0.435, 0.135], p.trim, 0, 0.004));
  for (const [radius, z] of [[0.062, 0.05], [0.047, 0.058], [0.033, 0.066]] as const) g.add(disk(radius, 0.007, [rx, ry, z], p.metal, 28));
  g.add(tube([0, 0.39, 0.07], [rx, ry + 0.055, 0.06], 0.004, p.cast, 0.004, 8), tube([0, 0.21, 0.07], [rx - 0.04, ry - 0.1, 0.062], 0.004, p.cast, 0.004, 8), tube([rx - 0.04, ry - 0.1, 0.062], [rx, ry - 0.045, 0.06], 0.004, p.cast, 0.004, 8));
  g.add(rbox([0.05, 0.09, 0.03], [rx - 0.035, ry - 0.07, 0.07], p.anodized, 0.3, 0.008));

  // ------------------------------------------------------------ Freins à disque
  g.add(place(brakeDisc(0.085, 0.045, 0.003, p.disc, 12), [fx, fy, 0.05]), place(brakeDisc(0.075, 0.04, 0.003, p.disc, 12), [rx, ry, -0.05]));
  g.add(rbox([0.05, 0.04, 0.025], [fx - 0.07, fy - 0.01, 0.055], p.trim, 0, 0.008), rbox([0.05, 0.04, 0.025], [rx + 0.06, ry - 0.01, -0.055], p.trim, 0, 0.008));
  g.add(pipe([[fx - 0.07, fy - 0.01, 0.055], forkAt(0.5, 0.06), [0.45, 0.865, 0.22]], 0.003, p.rubber));
  return g;
}
