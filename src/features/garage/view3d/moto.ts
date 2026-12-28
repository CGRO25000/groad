import * as THREE from 'three';
import { forkPoint, motoLayout, type MotoKind, type Vec3 } from './hotspots';
import type { Palette } from './materials';
import { arcSlab, beam, brakeDisc, disk, lathe, pipe, place, rbox, slab, smoothShape, sphere, spring, tube } from './primitives';
import { buildWheel } from './wheels';

// Moto : enduro, trail ou routière. Cotes issues de motoLayout (les mêmes que les repères).

const SIDES = [-1, 1] as const;

// Cylindre moteur à ailettes, d'axe y.
export function finnedBarrel(length: number, radius: number, material: THREE.Material): THREE.Mesh {
  const profile: [number, number][] = [[0.001, 0], [radius + 0.006, 0], [radius + 0.006, 0.022], [radius - 0.006, 0.022]];
  const fins = 7;
  for (let i = 0; i < fins; i++) {
    const y = 0.03 + (i * (length - 0.06)) / fins;
    profile.push([radius - 0.006, y], [radius + 0.004, y], [radius + 0.004, y + 0.008], [radius - 0.006, y + 0.008]);
  }
  profile.push([radius - 0.004, length], [0.001, length]);
  return lathe(profile, material, 28);
}

export function buildMoto(kind: MotoKind, p: Palette): THREE.Group {
  const L = motoLayout(kind);
  const g = new THREE.Group();
  const { rf, rr, seatY: sy, fx, rx, fork, pivot, crank, head, bar, shock, rake } = L;
  const enduro = kind === 'enduro';
  const trail = kind === 'trail';
  const route = kind === 'route';
  const len = fork.len;
  const fp = (t: number, z = 0) => forkPoint(L, t, z);

  // ------------------------------------------------------------ Roues et freins
  const wheelFront = buildWheel(
    {
      radius: rf,
      width: enduro ? 0.09 : trail ? 0.1 : 0.12,
      height: enduro ? 0.085 : trail ? 0.09 : 0.075,
      rimWidth: enduro ? 0.04 : trail ? 0.045 : 0.07,
      style: route ? 'cast' : 'wire',
      knobs: route ? 0 : enduro ? 28 : 22,
      knobSize: enduro ? [0.036, 0.022, 0.03] : [0.03, 0.014, 0.026],
      spokes: route ? 5 : 36,
      rim: enduro ? p.frame : p.metal,
    },
    p,
  );
  place(wheelFront, [fx, rf, 0]);
  const wheelRear = buildWheel(
    {
      radius: rr,
      width: enduro ? 0.12 : trail ? 0.14 : 0.18,
      height: enduro ? 0.095 : trail ? 0.1 : 0.09,
      rimWidth: enduro ? 0.055 : trail ? 0.06 : 0.09,
      style: route ? 'cast' : 'wire',
      knobs: route ? 0 : enduro ? 26 : 22,
      knobSize: enduro ? [0.04, 0.024, 0.034] : [0.032, 0.015, 0.03],
      spokes: route ? 5 : 36,
      rim: enduro ? p.frame : p.metal,
    },
    p,
  );
  place(wheelRear, [rx, rr, 0]);
  g.add(wheelFront, wheelRear);

  g.add(place(brakeDisc(route ? 0.15 : 0.13, 0.07, 0.005, p.disc), [fx, rf, 0.07]));
  g.add(place(brakeDisc(route ? 0.13 : 0.1, 0.06, 0.005, p.disc), [rx, rr, -0.07]));
  g.add(rbox([0.07, 0.055, 0.035], L.caliperF, p.trim, rake * 0.5), rbox([0.018, 0.018, 0.04], [L.caliperF[0] - 0.02, L.caliperF[1] + 0.012, L.caliperF[2] + 0.02], p.anodized, 0, 0.004));
  g.add(rbox([0.065, 0.05, 0.035], [rx + 0.1, rr - 0.005, -0.075], p.trim), rbox([0.018, 0.018, 0.04], [rx + 0.1, rr + 0.012, -0.09], p.anodized, 0, 0.004));
  g.add(tube([fx, rf, -0.11], [fx, rf, 0.11], 0.012, p.chrome), tube([rx, rr, -0.13], [rx, rr, 0.13], 0.014, p.chrome));

  // ------------------------------------------------------------ Fourche, tés et guidon
  const stanchion = enduro ? p.anodized : p.chrome;
  for (const s of SIDES) {
    const z = 0.092 * s;
    g.add(tube(fp(0, z), fp(len * 0.47, z), enduro ? 0.03 : 0.032, enduro ? p.trim : p.cast, enduro ? 0.03 : 0.032, 20));
    g.add(tube(fp(len * 0.44, z), fp(len * 0.97, z), enduro ? 0.0245 : 0.0195, stanchion, enduro ? 0.0245 : 0.0195, 20));
    g.add(rbox([0.045, 0.045, 0.028], fp(0.035, z + 0.012 * s), p.metal, rake));
  }
  // Tés de fourche et colonne de direction
  g.add(tube(fp(len - 0.2), fp(len + 0.03), 0.026, p.frame, 0.026, 18));
  g.add(rbox([0.05, 0.034, 0.23], fp(len * 0.86), enduro ? p.anodized : p.cast, rake, 0.012));
  g.add(rbox([0.05, 0.034, 0.23], fp(len * 0.99), enduro ? p.anodized : p.cast, rake, 0.012));
  g.add(tube(fp(len * 0.99, -0.07), fp(len * 0.99, 0.07), 0.009, p.trim, 0.009, 8));

  // Guidon : tube plié, poignées, leviers, maître-cylindre
  const [bx, by] = bar;
  const barPath: Vec3[] = [
    [bx, by, -0.42],
    [bx + 0.006, by + 0.013, -0.32],
    [bx + 0.016, by + 0.03, -0.2],
    [bx + 0.016, by + 0.03, 0.2],
    [bx + 0.006, by + 0.013, 0.32],
    [bx, by, 0.42],
  ];
  g.add(pipe(barPath, 0.0112, enduro ? p.anodized : p.metal, false, 12));
  if (enduro) g.add(tube([bx + 0.016, by + 0.07, -0.2], [bx + 0.016, by + 0.07, 0.2], 0.0065, p.metal), tube([bx + 0.016, by + 0.03, -0.17], [bx + 0.016, by + 0.07, -0.17], 0.0065, p.metal), tube([bx + 0.016, by + 0.03, 0.17], [bx + 0.016, by + 0.07, 0.17], 0.0065, p.metal));
  for (const s of SIDES) {
    g.add(tube([bx, by, 0.3 * s], [bx, by, 0.43 * s], 0.0168, p.rubber, 0.0168, 16));
    g.add(tube([bx + 0.006, by + 0.013, 0.285 * s], [bx + 0.006, by + 0.013, 0.3 * s], 0.019, p.trim));
    // Levier de frein (droite) et d'embrayage (gauche)
    g.add(pipe([[bx + 0.01, by - 0.015, 0.27 * s], [bx + 0.08, by - 0.03, 0.3 * s], [bx + 0.15, by - 0.06, 0.32 * s]], 0.0055, p.anodized));
    g.add(rbox([0.05, 0.04, 0.04], [bx + 0.0, by + 0.0, 0.22 * s], p.trim, 0, 0.008));
    g.add(tube([bx - 0.01, by + 0.02, 0.215 * s], [bx - 0.01, by + 0.05, 0.215 * s], 0.014, p.trim, 0.014, 12));
    if (enduro) {
      // Protège-mains
      g.add(pipe([[bx - 0.005, by + 0.025, 0.31 * s], [bx + 0.065, by + 0.075, 0.345 * s], [bx + 0.12, by + 0.05, 0.38 * s], [bx + 0.07, by - 0.02, 0.4 * s]], 0.0065, p.plastic));
    }
  }
  // Durite du frein avant
  g.add(pipe([L.caliperF, fp(len * 0.25, 0.1), fp(len * 0.65, 0.1), [bx + 0.0, by + 0.0, 0.22]], 0.0045, p.rubber));

  // Éclairage et plaque
  const topFork = fp(len);
  if (enduro) {
    g.add(rbox([0.02, 0.2, 0.26], [topFork[0] + 0.07, topFork[1] + 0.02, 0], p.white, rake, 0.025));
    g.add(rbox([0.022, 0.06, 0.1], [topFork[0] + 0.075, topFork[1] + 0.03, 0], p.lamp, rake, 0.012));
  } else {
    const lamp = place(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.01, 12, 32), p.chrome), [topFork[0] + 0.11, topFork[1] - 0.02, 0], [0, Math.PI / 2, 0]);
    g.add(lamp, sphere(0.082, [topFork[0] + 0.1, topFork[1] - 0.02, 0], p.lamp, [0.5, 1, 1]));
    if (trail) {
      const screen = slab(smoothShape([[0, 0], [0.08, 0.22], [0.06, 0.26], [-0.01, 0.14]]), 0.3, p.glass, 0.004);
      g.add(place(screen, [topFork[0] + 0.02, topFork[1] + 0.02, 0]));
    }
  }

  // ------------------------------------------------------------ Cadre
  const sparHead = fp(len - 0.06);
  const spar = (side: number): Vec3[] => [
    [sparHead[0], sparHead[1], 0.035 * side],
    [0.3, sy - 0.07, 0.085 * side],
    [0.08, sy - 0.1, 0.09 * side],
    [-0.14, sy - 0.1, 0.09 * side],
    [pivot[0] + 0.02, pivot[1] + 0.16, 0.09 * side],
  ];
  for (const s of SIDES) {
    g.add(pipe(spar(s), 0.0145, p.frame, false, 10));
    const hd = fp(len - 0.19);
    g.add(pipe([[hd[0], hd[1], 0.035 * s], [0.38, 0.5 + (route ? -0.06 : 0), 0.08 * s], [0.3, 0.27, 0.085 * s], [0.08, crank[1] - 0.14, 0.09 * s], [-0.14, crank[1] - 0.12, 0.09 * s], [pivot[0] + 0.01, pivot[1] - 0.1, 0.09 * s]], 0.0125, p.frame, false, 10));
    g.add(pipe([[-0.14, sy - 0.1, 0.09 * s], [-0.45, sy - 0.1, 0.08 * s], [-0.76, sy + 0.0, 0.07 * s]], 0.0125, p.frame, false, 8));
    g.add(pipe([[pivot[0] + 0.01, pivot[1] + 0.15, 0.09 * s], [-0.45, sy - 0.1, 0.08 * s]], 0.011, p.frame, false, 8));
    g.add(rbox([0.07, 0.3, 0.02], [pivot[0] + 0.02, pivot[1] + 0.02, 0.105 * s], p.frame, 0.05, 0.008));
  }
  g.add(tube([-0.45, sy - 0.1, -0.08], [-0.45, sy - 0.1, 0.08], 0.011, p.frame));
  g.add(tube([0.3, sy - 0.07, -0.085], [0.3, sy - 0.07, 0.085], 0.012, p.frame));

  // ------------------------------------------------------------ Moteur
  const cases = slab(
    smoothShape(
      [
        [-0.17, crank[1] + 0.12],
        [0.0, crank[1] + 0.17],
        [0.17, crank[1] + 0.11],
        [0.23, crank[1] - 0.03],
        [0.14, crank[1] - 0.16],
        [-0.05, crank[1] - 0.17],
        [-0.2, crank[1] - 0.08],
        [-0.21, crank[1] + 0.02],
      ],
      8,
    ),
    0.25,
    p.cast,
    0.03,
  );
  g.add(cases);
  g.add(disk(0.1, 0.022, [crank[0] - 0.06, crank[1] + 0.02, 0.14], p.cast, 36), disk(0.07, 0.014, [crank[0] - 0.06, crank[1] + 0.02, 0.155], p.metal, 36));
  g.add(disk(0.036, 0.018, [crank[0] - 0.06, crank[1] + 0.02, 0.165], p.chrome, 20), disk(0.075, 0.02, [crank[0] + 0.02, crank[1] + 0.03, -0.14], p.cast, 32));
  g.add(tube([crank[0] - 0.1, crank[1] - 0.12, 0.14], [crank[0] - 0.02, crank[1] - 0.12, 0.14], 0.012, p.anodized, 0.012, 10));
  const barrel = place(finnedBarrel(0.3, 0.056, p.cast), L.cylinder.base, [0, 0, -Math.atan2(L.cylinder.dir[0], L.cylinder.dir[1])]);
  g.add(barrel);
  const headBlock = rbox([0.15, 0.1, 0.17], head, p.cast, -Math.atan2(L.cylinder.dir[0], L.cylinder.dir[1]), 0.02);
  g.add(headBlock, rbox([0.13, 0.04, 0.12], [head[0] + 0.012, head[1] + 0.06, 0], p.anodized, -0.3, 0.01));
  g.add(tube([head[0] + 0.03, head[1] + 0.03, 0.085], [head[0] + 0.04, head[1] + 0.12, 0.085], 0.0135, p.trim, 0.0135, 12));
  g.add(rbox([0.14, 0.18, 0.04], [head[0] + 0.0, head[1] - 0.04, 0.095], p.cast, -0.3, 0.01));

  // Radiateurs, durites, boîte à air, batterie, sabot
  for (const s of SIDES) g.add(rbox([0.1, 0.27, 0.035], [0.34, sy - 0.17, 0.13 * s], p.metal, 0.05, 0.008));
  g.add(pipe([[0.3, sy - 0.1, 0.12], [0.24, sy - 0.06, 0.11], [head[0] + 0.05, head[1] + 0.03, 0.07]], 0.0125, p.rubber, false, 8));
  g.add(pipe([[0.32, sy - 0.3, 0.12], [0.25, 0.43 + (route ? -0.08 : 0), 0.12], [0.2, crank[1] + 0.12, 0.1]], 0.0125, p.rubber, false, 8));
  g.add(rbox([0.3, 0.17, 0.19], [-0.25, sy - 0.14, 0], p.trim, 0, 0.02));
  g.add(rbox([0.1, 0.1, 0.07], [-0.12, sy - 0.3, 0], p.trim, 0, 0.01));
  if (!route) g.add(rbox([0.56, 0.022, 0.2], [0.08, crank[1] - 0.15, 0], p.metal, 0.06, 0.008));

  // ------------------------------------------------------------ Carrosserie
  const tankTop = route ? 0.15 : 0.12;
  const tank = slab(
    smoothShape(
      [
        [0.4, sy + 0.0],
        [0.37, sy + tankTop - 0.05],
        [0.28, sy + tankTop],
        [0.1, sy + tankTop],
        [-0.04, sy + tankTop - 0.05],
        [-0.06, sy + 0.0],
        [0.0, sy - 0.1],
        [0.16, sy - 0.17],
        [0.32, sy - 0.17],
        [0.4, sy - 0.1],
      ],
      8,
    ),
    route ? 0.3 : 0.22,
    p.paint,
    route ? 0.06 : 0.04,
  );
  g.add(tank);
  if (!route) {
    for (const s of SIDES) {
      const shroud = slab(
        smoothShape(
          [
            [0.44, sy - 0.01],
            [0.37, sy + 0.07],
            [0.2, sy + 0.1],
            [0.05, sy + 0.06],
            [0.02, sy - 0.04],
            [0.12, sy - 0.13],
            [0.26, sy - 0.24],
            [0.4, sy - 0.27],
            [0.45, sy - 0.17],
          ],
          8,
        ),
        0.04,
        p.paint,
        0.014,
        0.145 * s,
      );
      g.add(shroud);
    }
  } else {
    // Flancs du réservoir et carénage de tête
    for (const s of SIDES) g.add(rbox([0.26, 0.16, 0.03], [0.22, sy - 0.1, 0.15 * s], p.paintDark, 0, 0.012));
  }
  // Selle
  const seat = slab(
    smoothShape(
      [
        [0.03, sy + 0.0],
        [-0.1, sy + 0.035],
        [-0.5, sy + 0.035],
        [-0.64, sy + 0.07],
        [-0.67, sy + 0.01],
        [-0.6, sy - 0.04],
        [-0.1, sy - 0.05],
      ],
      8,
    ),
    route ? 0.26 : 0.2,
    p.seat,
    0.03,
  );
  g.add(seat);
  // Garde-boue arrière, flancs de selle (boîte à air), feu
  g.add(
    slab(
      smoothShape(
        [
          [-0.28, sy - 0.05],
          [-0.55, sy - 0.03],
          [-0.86, sy + 0.1],
          [-0.9, sy + 0.07],
          [-0.62, sy - 0.1],
          [-0.3, sy - 0.12],
        ],
        8,
      ),
      0.13,
      p.paint,
      0.012,
    ),
  );
  for (const s of SIDES) {
    g.add(
      slab(
        smoothShape(
          [
            [-0.12, sy - 0.04],
            [-0.6, sy - 0.02],
            [-0.58, sy - 0.2],
            [-0.18, sy - 0.22],
          ],
          6,
        ),
        0.025,
        enduro ? p.paint : p.paintDark,
        0.008,
        0.1 * s,
      ),
    );
  }
  g.add(rbox([0.06, 0.035, 0.11], [-0.9, sy + 0.08, 0], p.tail, 0.4, 0.01));

  // Garde-boue avant
  const fender = arcSlab(rf + 0.022, rf + 0.03, (45 * Math.PI) / 180, (150 * Math.PI) / 180, 0.11, p.paint, 0.003);
  g.add(place(fender, [fx, rf, 0]));

  // ------------------------------------------------------------ Échappement
  g.add(
    pipe(
      [
        [head[0] + 0.07, head[1] - 0.07, 0.07],
        [head[0] + 0.12, head[1] - 0.2, 0.11],
        [0.3, 0.46 + (route ? -0.08 : 0), 0.15],
        [0.22, 0.26, 0.18],
        [-0.04, 0.2, 0.2],
        [-0.3, 0.3, 0.21],
        [-0.4, sy - 0.3, 0.21],
      ],
      0.02,
      p.chrome,
      false,
      14,
    ),
  );
  g.add(tube([-0.38, sy - 0.3, 0.2], [-0.8, sy - 0.12, 0.2], 0.05, p.metal, 0.044, 24));
  g.add(tube([-0.8, sy - 0.12, 0.2], [-0.84, sy - 0.1, 0.2], 0.046, p.trim, 0.046, 24));

  // ------------------------------------------------------------ Suspension arrière
  g.add(tube(shock.top, shock.bottom, 0.021, p.trim, 0.021, 16));
  const along = (t: number): Vec3 => [shock.top[0] + (shock.bottom[0] - shock.top[0]) * t, shock.top[1] + (shock.bottom[1] - shock.top[1]) * t, 0];
  g.add(spring(along(0.18), along(0.86), 0.036, 9, 0.0058, p.anodized));
  g.add(tube([shock.top[0] + 0.03, shock.top[1] - 0.04, 0.05], [shock.top[0] + 0.05, shock.top[1] - 0.14, 0.05], 0.017, p.anodized, 0.017, 14));
  g.add(sphere(0.026, shock.top, p.metal));
  for (const s of SIDES) g.add(beam([pivot[0], pivot[1], 0.1 * s], [rx, rr, 0.1 * s], 0.05, 0.034, p.metal, 0.012));
  g.add(tube([pivot[0], pivot[1], -0.13], [pivot[0], pivot[1], 0.13], 0.018, p.chrome));
  g.add(rbox([0.03, 0.04, 0.2], [-0.5, pivot[1] - 0.03 - (pivot[1] - rr) * 0.3, 0], p.metal, 0, 0.01));
  const linkA: Vec3 = [pivot[0] + 0.02, pivot[1] - 0.12, 0.03];
  g.add(beam(linkA, [linkA[0] + 0.12, linkA[1] - 0.06, 0.03], 0.03, 0.03, p.metal), beam([linkA[0] + 0.12, linkA[1] - 0.06, 0.03], [pivot[0] + 0.28, pivot[1] - 0.04, 0.03], 0.024, 0.03, p.metal), beam([pivot[0] + 0.02, pivot[1] - 0.11, -0.03], [pivot[0] + 0.14, pivot[1] - 0.17, -0.03], 0.03, 0.03, p.metal));

  // ------------------------------------------------------------ Transmission secondaire
  const sf = L.sprocketF;
  g.add(disk(0.04, 0.012, [sf[0], sf[1], 0.15], p.metal, 24));
  const rearSprocket = disk(0.095, 0.01, [rx, rr, 0.15], p.metal, 40);
  g.add(rearSprocket, disk(0.07, 0.012, [rx, rr, 0.145], p.cast, 32));
  g.add(tube([sf[0], sf[1] + 0.04, 0.15], [rx, rr + 0.095, 0.15], 0.007, p.cast, 0.007, 8), tube([sf[0], sf[1] - 0.04, 0.15], [rx, rr - 0.095, 0.15], 0.007, p.cast, 0.007, 8));
  g.add(beam([sf[0] - 0.02, sf[1] + 0.055, 0.15], [rx + 0.12, rr + 0.11, 0.15], 0.012, 0.03, p.trim, 0.004));

  // Repose-pieds
  for (const s of SIDES) {
    g.add(tube([-0.04, crank[1] - 0.06, 0.12 * s], [-0.04, crank[1] - 0.06, 0.29 * s], 0.009, p.metal, 0.009, 10));
    g.add(rbox([0.1, 0.014, 0.05], [-0.04, crank[1] - 0.05, 0.29 * s], p.metal, 0, 0.005));
  }
  return g;
}
