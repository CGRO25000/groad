import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Palette } from './materials';
import { instances, polygonShape, segmentMatrix, slab } from './primitives';

// Roues : pneu à section réaliste (flancs, épaules), crampons, jante, moyeu et rayons ou branches moulées. Axe de la roue : z.

export interface WheelOptions {
  // Rayon extérieur (crampons compris), largeur de bande et hauteur de flanc du pneu.
  radius: number;
  width: number;
  height: number;
  // Largeur de la jante.
  rimWidth: number;
  style: 'wire' | 'cast';
  // Crampons par rangée (0 : pneu lisse) et leur taille (tangentielle, radiale, axiale).
  knobs?: number;
  knobSize?: readonly [number, number, number];
  // Rayons (roue à rayons) ou branches (roue moulée).
  spokes?: number;
  rim: THREE.MeshStandardMaterial;
}

// Section du pneu, de la talon à la bande de roulement, lissée en spline fermée.
function tireProfile(rimR: number, bodyR: number, width: number, rimWidth: number): THREE.Vector2[] {
  const h = bodyR - rimR;
  const half: [number, number][] = [
    [rimR + 0.002, rimWidth / 2 - 0.002],
    [rimR + h * 0.14, rimWidth / 2 + (width / 2 - rimWidth / 2) * 0.6],
    [rimR + h * 0.48, width / 2],
    [rimR + h * 0.8, width * 0.45],
    [bodyR - 0.003, width * 0.3],
    [bodyR, 0],
  ];
  const points: THREE.Vector3[] = [];
  for (const [r, a] of half) points.push(new THREE.Vector3(r, a, 0));
  for (let i = half.length - 2; i >= 0; i--) points.push(new THREE.Vector3(half[i][0], -half[i][1], 0));
  points.push(new THREE.Vector3(rimR - 0.004, -(rimWidth / 2 - 0.006), 0), new THREE.Vector3(rimR - 0.004, rimWidth / 2 - 0.006, 0));
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  const sampled = curve.getPoints(points.length * 6);
  sampled.pop();
  return sampled.map((p) => new THREE.Vector2(p.x, p.y));
}

export function buildWheel(o: WheelOptions, p: Palette): THREE.Group {
  const g = new THREE.Group();
  const { radius: R, width: W, height: H, rimWidth: rw } = o;
  const knobbed = (o.knobs ?? 0) > 0;
  const knobH = knobbed ? (o.knobSize?.[1] ?? 0.02) : 0;
  const rimR = R - H;
  const bodyR = R - knobH * 0.8;

  const rubber = p.rubber.clone();
  rubber.side = THREE.DoubleSide;
  const tire = new THREE.Mesh(new THREE.LatheGeometry(tireProfile(rimR, bodyR, W, rw), 80), rubber);
  tire.rotation.x = Math.PI / 2;
  g.add(tire);

  if (knobbed) {
    const count = o.knobs ?? 0;
    const [kx, ky, kz] = o.knobSize ?? [0.034, 0.02, 0.03];
    const geometry = new RoundedBoxGeometry(kx, ky, kz, 2, Math.min(kx, ky, kz) * 0.3);
    const rows: { z: number; shift: number; tilt: number }[] = [
      { z: W * 0.14, shift: 0, tilt: 0 },
      { z: -W * 0.14, shift: 0.5, tilt: 0 },
      { z: W * 0.37, shift: 0.25, tilt: -0.5 },
      { z: -W * 0.37, shift: 0.75, tilt: 0.5 },
    ];
    const total = count * rows.length;
    g.add(
      instances(geometry, rubber, total, (i, target) => {
        const row = rows[Math.floor(i / count)];
        const a = ((i % count) + row.shift) * ((Math.PI * 2) / count);
        const radial = Math.abs(row.z) > W * 0.3 ? bodyR - ky * 0.1 : bodyR + ky * 0.25;
        const position = new THREE.Vector3(Math.cos(a) * radial, Math.sin(a) * radial, row.z);
        const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(row.tilt * 0.6, 0, a - Math.PI / 2));
        target.compose(position, quaternion, new THREE.Vector3(1, 1, 1));
      }),
    );
  }

  const rim = o.rim.clone();
  rim.side = THREE.DoubleSide;
  const w = rw / 2;
  const r0 = rimR - 0.024;
  const r1 = rimR + 0.008;
  const rimRing = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        [r0, -w],
        [r1, -w],
        [r1, w],
        [r0, w],
        [r0, -w],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      72,
    ),
    rim,
  );
  rimRing.rotation.x = Math.PI / 2;
  g.add(rimRing);

  const hubR = o.style === 'cast' ? 0.045 : 0.034;
  const hubHalf = o.style === 'cast' ? 0.03 : 0.05;
  const hub = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        [0.001, -hubHalf - 0.014],
        [0.014, -hubHalf - 0.014],
        [0.014, -hubHalf],
        [hubR, -hubHalf],
        [hubR, hubHalf],
        [0.014, hubHalf],
        [0.014, hubHalf + 0.014],
        [0.001, hubHalf + 0.014],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      28,
    ),
    p.metal,
  );
  hub.rotation.x = Math.PI / 2;
  g.add(hub);

  if (o.style === 'wire') {
    const count = o.spokes ?? 36;
    const flange = hubR + 0.006;
    const geometry = new THREE.CylinderGeometry(0.0017, 0.0017, 1, 5);
    g.add(
      instances(geometry, p.metal, count, (i, target) => {
        const a = (i / count) * Math.PI * 2;
        const side = i % 2 === 0 ? 1 : -1;
        const cross = side * 0.17;
        const from = new THREE.Vector3(Math.cos(a) * flange, Math.sin(a) * flange, side * (hubHalf - 0.004));
        const to = new THREE.Vector3(Math.cos(a + cross) * (r0 + 0.002), Math.sin(a + cross) * (r0 + 0.002), side * 0.004);
        segmentMatrix(from, to, target);
      }),
    );
  } else {
    // Branches moulées : lames effilées, du moyeu au tonneau de jante.
    const count = o.spokes ?? 5;
    const inner = hubR * 0.7;
    const outer = r0 + 0.004;
    const shape = polygonShape([
      [inner, -0.028],
      [(inner + outer) * 0.5, -0.02],
      [outer, -0.032],
      [outer, 0.032],
      [(inner + outer) * 0.5, 0.02],
      [inner, 0.028],
    ]);
    const geometry = slab(shape, 0.028, rim, 0.004).geometry;
    for (let i = 0; i < count; i++) {
      const spoke = new THREE.Mesh(geometry, rim);
      spoke.rotation.z = (i / count) * Math.PI * 2 + 0.18;
      spoke.position.z = hubHalf * 0.25;
      g.add(spoke);
    }
    // Fond de jante sombre derrière les branches.
    const backing = new THREE.Mesh(new THREE.CircleGeometry(r0, 40), p.trim);
    backing.position.z = -0.002;
    g.add(backing);
  }
  return g;
}
