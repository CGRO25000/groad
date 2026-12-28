import * as THREE from 'three';
import { quadLayout, type QuadKind, type Vec3 } from './hotspots';
import type { Palette } from './materials';
import { arcSlab, beam, brakeDisc, disk, pipe, place, rbox, slab, smoothShape, sphere, spring, tube } from './primitives';
import { finnedBarrel } from './moto';
import { buildWheel } from './wheels';

// Quad : utilitaire (4x4, CVT, racks) ou sport (chaîne, bras oscillant). Cotes issues de quadLayout.

const SIDES = [-1, 1] as const;

export function buildQuad(kind: QuadKind, p: Palette): THREE.Group {
  const L = quadLayout(kind);
  const g = new THREE.Group();
  const { r, tireW, xF, xR, zF, zR, seatY: sy, bar, stem, engine } = L;
  const utility = kind === 'quad';
  const [bx, by] = bar;

  // ------------------------------------------------------------ Roues, moyeux, freins
  const wheelOptions = {
    radius: r,
    width: tireW,
    height: r * 0.5,
    rimWidth: tireW * 0.78,
    style: 'cast' as const,
    knobs: 22,
    knobSize: [0.05, 0.034, 0.05] as const,
    spokes: utility ? 6 : 5,
    rim: utility ? p.metal : p.frame,
  };
  const corner = (x0: number, z0: number, side: number, front: boolean, suspension: boolean) => {
    const wheel = buildWheel(wheelOptions, p);
    wheel.position.set(x0, r, side * z0);
    if (side < 0) wheel.rotation.y = Math.PI;
    g.add(wheel);
    const hubZ = side * (z0 - tireW * 0.3);
    if (!suspension) return;
    g.add(place(brakeDisc(r * 0.36, r * 0.2, 0.005, p.disc, 12), [x0, r, side * z0 + side * 0.004]));
    g.add(rbox([0.07, 0.05, 0.035], [x0 + 0.075, r + 0.01, side * z0 - side * 0.012], p.trim, 0, 0.008));
    // Triangles de suspension (bras inférieur et supérieur) et moyeu
    const inner = side * 0.17;
    g.add(tube([x0, 0.24, hubZ], [x0 + 0.15, 0.28, inner], 0.0135, p.frame), tube([x0, 0.24, hubZ], [x0 - 0.15, 0.28, inner], 0.0135, p.frame));
    g.add(tube([x0, 0.4, hubZ * 0.96], [x0 + 0.12, 0.5, inner], 0.012, p.frame), tube([x0, 0.4, hubZ * 0.96], [x0 - 0.12, 0.5, inner], 0.012, p.frame));
    g.add(tube([x0, 0.24, hubZ], [x0, 0.4, hubZ * 0.96], 0.02, p.cast, 0.02, 12));
    g.add(tube([x0, r, side * 0.2], [x0, r, side * (z0 + tireW * 0.38)], 0.014, p.chrome));
    // Amortisseur : corps, ressort, chape
    const bottom: Vec3 = [x0, 0.27, side * 0.3];
    const top: Vec3 = [x0 - 0.04, 0.72, side * 0.2];
    g.add(tube(bottom, top, 0.02, p.trim, 0.02, 14));
    const along = (t: number): Vec3 => [bottom[0] + (top[0] - bottom[0]) * t, bottom[1] + (top[1] - bottom[1]) * t, bottom[2] + (top[2] - bottom[2]) * t];
    g.add(spring(along(0.2), along(0.9), 0.034, 8, 0.0055, p.anodized));
    g.add(tube([x0 - 0.04, 0.5, inner], top, 0.014, p.frame));
    if (front) {
      // Biellette de direction
      g.add(tube([stem[0], 0.3, side * 0.06], [x0 + 0.07, r + 0.04, hubZ], 0.008, p.metal));
    }
    if (utility) {
      // Arbre de transmission à soufflets
      const diff: Vec3 = [x0, 0.3, 0];
      const shaftEnd: Vec3 = [x0, r, hubZ];
      g.add(tube(diff, shaftEnd, 0.012, p.metal));
      g.add(tube([x0, 0.3, side * 0.1], [x0, 0.31, side * 0.2], 0.034, p.rubber, 0.022, 14), tube([x0, 0.34, side * 0.28], [x0, r - 0.02, side * 0.38], 0.022, p.rubber, 0.032, 14));
    }
  };
  for (const s of SIDES) {
    corner(xF, zF, s, true, true);
    corner(xR, zR, s, false, utility);
  }

  // ------------------------------------------------------------ Châssis tubulaire
  for (const s of SIDES) {
    g.add(pipe([[xF - 0.02, 0.5, 0.17 * s], [0.4, 0.56, 0.16 * s], [0.1, 0.5, 0.18 * s], [-0.25, 0.5, 0.18 * s], [xR + 0.05, 0.48, 0.17 * s]], 0.0165, p.frame, false, 10));
    g.add(pipe([[xF - 0.08, 0.3, 0.17 * s], [0.25, 0.26, 0.18 * s], [-0.3, 0.26, 0.18 * s], [xR + 0.05, 0.3, 0.17 * s]], 0.015, p.frame, false, 10));
    g.add(tube([0.4, 0.56, 0.16 * s], [0.34, 0.27, 0.18 * s], 0.014, p.frame), tube([-0.2, 0.5, 0.18 * s], [-0.25, 0.27, 0.18 * s], 0.014, p.frame));
  }
  g.add(tube([0.4, 0.56, -0.16], [0.4, 0.56, 0.16], 0.014, p.frame), tube([-0.25, 0.5, -0.18], [-0.25, 0.5, 0.18], 0.014, p.frame), tube([xF - 0.02, 0.5, -0.17], [xF - 0.02, 0.5, 0.17], 0.014, p.frame));
  g.add(rbox([0.95, 0.02, 0.4], [0.1, 0.2, 0], p.metal, 0.02, 0.008));

  // Colonne de direction, guidon, leviers, compteur
  g.add(tube([stem[0], 0.5, 0], [bx - 0.035, by - 0.03, 0], 0.02, p.metal, 0.02, 14));
  const barPath: Vec3[] = [
    [bx - 0.02, by, -0.4],
    [bx, by + 0.02, -0.3],
    [bx + 0.01, by + 0.03, -0.15],
    [bx + 0.01, by + 0.03, 0.15],
    [bx, by + 0.02, 0.3],
    [bx - 0.02, by, 0.4],
  ];
  g.add(pipe(barPath, 0.0115, p.metal, false, 12));
  if (utility) g.add(tube([bx + 0.01, by + 0.09, -0.2], [bx + 0.01, by + 0.09, 0.2], 0.007, p.metal), tube([bx + 0.01, by + 0.03, -0.2], [bx + 0.01, by + 0.09, -0.2], 0.007, p.metal), tube([bx + 0.01, by + 0.03, 0.2], [bx + 0.01, by + 0.09, 0.2], 0.007, p.metal));
  for (const s of SIDES) {
    g.add(tube([bx - 0.015, by + 0.005, 0.3 * s], [bx - 0.02, by, 0.43 * s], 0.0165, p.rubber, 0.0165, 16));
    g.add(pipe([[bx + 0.0, by + 0.02, 0.27 * s], [bx + 0.07, by + 0.005, 0.3 * s], [bx + 0.13, by - 0.03, 0.33 * s]], 0.0055, p.anodized));
    g.add(rbox([0.05, 0.04, 0.04], [bx, by + 0.025, 0.21 * s], p.trim, 0, 0.008));
    g.add(
      pipe(
        [
          [bx - 0.02, by + 0.05, 0.31 * s],
          [bx + 0.06, by + 0.1, 0.35 * s],
          [bx + 0.1, by + 0.06, 0.4 * s],
          [bx + 0.05, by - 0.0, 0.42 * s],
        ],
        0.007,
        p.plastic,
      ),
    );
  }
  g.add(rbox([0.1, 0.05, 0.14], [bx - 0.01, by + 0.06, 0], p.trim, -0.2, 0.014), rbox([0.02, 0.035, 0.1], [bx + 0.0, by + 0.085, 0], p.glass, -0.35, 0.006));

  // ------------------------------------------------------------ Moteur
  g.add(
    slab(
      smoothShape(
        [
          [engine[0] - 0.2, engine[1] + 0.08],
          [engine[0] - 0.03, engine[1] + 0.2],
          [engine[0] + 0.17, engine[1] + 0.14],
          [engine[0] + 0.22, engine[1] - 0.02],
          [engine[0] + 0.12, engine[1] - 0.16],
          [engine[0] - 0.08, engine[1] - 0.18],
          [engine[0] - 0.22, engine[1] - 0.08],
        ],
        8,
      ),
      0.34,
      p.cast,
      0.03,
    ),
  );
  const lean = 0.35;
  const barrel = place(finnedBarrel(0.2, 0.05, p.cast), [0.05, 0.52, 0], [0, 0, -lean]);
  g.add(barrel);
  const headCenter: Vec3 = [0.05 + Math.sin(lean) * 0.23, 0.52 + Math.cos(lean) * 0.23, 0];
  g.add(rbox([0.14, 0.1, 0.16], headCenter, p.cast, -lean, 0.02), rbox([0.12, 0.04, 0.12], [headCenter[0] + 0.01, headCenter[1] + 0.06, 0], p.anodized, -lean, 0.01));
  g.add(tube([headCenter[0] + 0.0, headCenter[1] + 0.04, 0.08], [headCenter[0] + 0.01, headCenter[1] + 0.13, 0.08], 0.0135, p.trim, 0.0135, 12));
  if (utility) {
    // Carter de variateur (CVT) côté visible
    g.add(disk(0.135, 0.045, [engine[0], 0.45, 0.185], p.cast, 40), disk(0.09, 0.02, [engine[0], 0.45, 0.21], p.metal, 32), disk(0.035, 0.02, [engine[0], 0.45, 0.225], p.chrome, 20));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.add(sphere(0.007, [engine[0] + Math.cos(a) * 0.115, 0.45 + Math.sin(a) * 0.115, 0.21], p.chrome));
    }
  } else {
    g.add(disk(0.095, 0.03, [engine[0] - 0.06, engine[1] + 0.03, 0.18], p.cast, 32), disk(0.06, 0.016, [engine[0] - 0.06, engine[1] + 0.03, 0.2], p.metal, 28));
  }
  g.add(tube([engine[0] - 0.1, 0.25, 0.19], [engine[0] - 0.02, 0.25, 0.19], 0.012, p.anodized, 0.012, 10));

  // Radiateur, boîte à air, batterie
  g.add(rbox([0.07, 0.26, 0.42], [0.5, 0.6, 0], p.metal, 0.05, 0.01));
  g.add(pipe([[0.46, 0.7, 0.14], [0.3, 0.78, 0.12], [0.16, 0.75, 0.08]], 0.0125, p.rubber, false, 8));
  g.add(rbox([0.3, 0.16, 0.28], [-0.3, sy - 0.12, 0], p.trim, 0, 0.02), rbox([0.1, 0.1, 0.07], [-0.05, sy - 0.2, -0.12], p.trim, 0, 0.01));

  // ------------------------------------------------------------ Carrosserie
  const frontWidth = utility ? 0.76 : 0.56;
  g.add(
    slab(
      smoothShape(
        [
          [0.26, 0.64],
          [0.28, 0.78],
          [0.5, 0.84],
          [0.78, 0.8],
          [0.93, 0.72],
          [0.93, 0.62],
          [0.7, 0.56],
          [0.3, 0.57],
        ],
        8,
      ),
      frontWidth,
      p.paint,
      0.05,
    ),
  );
  g.add(
    slab(
      smoothShape(
        [
          [0.1, 0.62],
          [0.14, 0.82],
          [0.3, 0.9],
          [0.43, 0.82],
          [0.46, 0.62],
        ],
        8,
      ),
      0.36,
      p.paint,
      0.05,
    ),
  );
  for (const s of SIDES) {
    g.add(place(arcSlab(r + 0.03, r + 0.04, (22 * Math.PI) / 180, (158 * Math.PI) / 180, tireW + 0.06, p.paint, 0.003), [xF, r, zF * s]));
    if (utility) g.add(place(arcSlab(r + 0.03, r + 0.04, (22 * Math.PI) / 180, (158 * Math.PI) / 180, tireW + 0.06, p.paint, 0.003), [xR, r, zR * s]));
    // Marchepieds
    g.add(rbox([0.52, 0.022, 0.16], [-0.03, 0.3, 0.3 * s], p.trim, 0, 0.008), rbox([0.5, 0.05, 0.02], [-0.03, 0.33, 0.385 * s], p.paintDark, 0, 0.008));
    // Phares
    g.add(rbox([0.03, 0.08, 0.17], [0.935, 0.7, 0.2 * s], p.lamp, 0, 0.01), rbox([0.02, 0.09, 0.19], [0.925, 0.7, 0.2 * s], p.chrome, 0, 0.01));
  }
  // Selle et garde-boue arrière
  g.add(
    slab(
      smoothShape(
        [
          [-0.44, sy - 0.02],
          [-0.42, sy + 0.04],
          [-0.2, sy + 0.06],
          [0.0, sy + 0.05],
          [0.12, sy + 0.02],
          [0.1, sy - 0.06],
          [-0.4, sy - 0.08],
        ],
        8,
      ),
      0.36,
      p.seat,
      0.05,
    ),
  );
  g.add(
    slab(
      smoothShape(
        [
          [-0.42, sy - 0.12],
          [-0.45, sy - 0.02],
          [-0.74, sy + (utility ? 0 : 0.05)],
          [-0.86, sy - 0.06],
          [-0.8, sy - 0.22],
          [-0.45, sy - 0.2],
        ],
        8,
      ),
      utility ? 0.7 : 0.44,
      p.paint,
      0.04,
    ),
  );
  g.add(rbox([0.03, 0.04, 0.12], [-0.865, sy - 0.07, 0], p.tail, 0, 0.01));
  if (utility) {
    // Porte-bagages avant et arrière
    const rack = (x0: number, x1: number, y: number) => {
      for (const z of [-0.3, -0.15, 0, 0.15, 0.3]) g.add(tube([x0, y, z], [x1, y, z], 0.0085, p.metal, 0.0085, 8));
      for (const x of [x0, (x0 + x1) / 2, x1]) g.add(tube([x, y, -0.3], [x, y, 0.3], 0.0085, p.metal, 0.0085, 8));
    };
    rack(0.36, 0.8, 0.86);
    rack(-0.8, -0.45, sy + 0.04);
  }

  // ------------------------------------------------------------ Échappement et transmission
  g.add(
    pipe(
      [
        [0.18, 0.66, 0.06],
        [0.26, 0.55, 0.12],
        [0.25, 0.34, 0.22],
        [-0.1, 0.3, 0.26],
        [-0.4, 0.4, 0.28],
      ],
      0.022,
      p.chrome,
      false,
      14,
    ),
  );
  g.add(tube([-0.4, 0.4, 0.28], [-0.84, 0.5, 0.3], 0.056, p.metal, 0.05, 24), tube([-0.84, 0.5, 0.3], [-0.88, 0.51, 0.3], 0.052, p.trim, 0.052, 24));

  if (utility) {
    // Différentiels
    g.add(rbox([0.16, 0.14, 0.2], [xF, 0.3, 0], p.cast, 0, 0.03), rbox([0.16, 0.14, 0.2], [xR, 0.3, 0], p.cast, 0, 0.03));
    g.add(tube([xF, 0.3, 0], [xR, 0.3, 0], 0.016, p.metal));
  } else {
    // Bras oscillant, amortisseur central, pignon, couronne et chaîne
    for (const s of SIDES) g.add(beam([xR + 0.32, 0.3, 0.2 * s], [xR, r, 0.2 * s], 0.05, 0.034, p.metal, 0.012));
    g.add(tube([xR + 0.32, 0.3, -0.22], [xR + 0.32, 0.3, 0.22], 0.016, p.chrome), tube([xR, r, -zR - tireW * 0.4], [xR, r, zR + tireW * 0.4], 0.02, p.metal));
    const shockTop: Vec3 = [xR + 0.38, 0.72, 0];
    const shockBottom: Vec3 = [xR + 0.2, 0.34, 0];
    g.add(tube(shockTop, shockBottom, 0.02, p.trim, 0.02, 14), spring([xR + 0.37, 0.69, 0], [xR + 0.22, 0.38, 0], 0.036, 9, 0.0058, p.anodized));
    g.add(disk(0.1, 0.01, [xR, r, 0.2], p.metal, 40), disk(0.04, 0.012, [-0.25, 0.32, 0.22], p.metal, 24));
    g.add(tube([-0.25, 0.36, 0.22], [xR, r + 0.1, 0.2], 0.007, p.cast, 0.007, 8), tube([-0.25, 0.28, 0.22], [xR, r - 0.1, 0.2], 0.007, p.cast, 0.007, 8));
  }
  return g;
}
