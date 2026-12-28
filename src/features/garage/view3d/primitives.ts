import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Vec2, Vec3 } from './hotspots';

// Briques de construction des modèles : tubes, profils lissés, pièces de révolution, ressorts.

export const v3 = (p: Vec3): THREE.Vector3 => new THREE.Vector3(p[0], p[1], p[2]);
const UP = new THREE.Vector3(0, 1, 0);

export function place<T extends THREE.Object3D>(object: T, position: Vec3, rotation: Vec3 = [0, 0, 0]): T {
  object.position.set(position[0], position[1], position[2]);
  object.rotation.set(rotation[0], rotation[1], rotation[2]);
  return object;
}

// Cylindre (éventuellement conique) entre deux points : rayon ra au point a, rb au point b.
export function tube(a: Vec3, b: Vec3, ra: number, material: THREE.Material, rb = ra, segments = 14): THREE.Mesh {
  const start = v3(a);
  const dir = v3(b).sub(start);
  const length = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, length, segments), material);
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

// Tube suivant une courbe lisse passant par les points.
export function pipe(points: readonly Vec3[], radius: number, material: THREE.Material, closed = false, radial = 10): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(v3), closed, 'centripetal');
  return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(12, points.length * 12), radius, radial, closed), material);
}

export function sphere(radius: number, position: Vec3, material: THREE.Material, scale: Vec3 = [1, 1, 1]): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  return mesh;
}

// Boîte aux arêtes adoucies.
export function rbox(size: Vec3, position: Vec3, material: THREE.Material, rotZ = 0, radius = 0.012): THREE.Mesh {
  const r = Math.min(radius, Math.min(size[0], size[1], size[2]) / 2 - 0.0005);
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(size[0], size[1], size[2], 3, r), material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.z = rotZ;
  return mesh;
}

// Poutre aux arêtes adoucies entre deux points du plan XY, de largeur z et d'épaisseur donnée.
export function beam(a: Vec3, b: Vec3, depth: number, width: number, material: THREE.Material, radius = 0.01): THREE.Mesh {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const length = Math.hypot(dx, dy);
  const mesh = rbox([length, depth, width], [a[0] + dx / 2, a[1] + dy / 2, a[2] + dz / 2], material, Math.atan2(dy, dx), radius);
  return mesh;
}

// Solide de révolution autour de l'axe y : profil donné en (rayon, hauteur).
export function lathe(profile: readonly Vec2[], material: THREE.Material, segments = 40): THREE.Mesh {
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  return new THREE.Mesh(geometry, material);
}

// Cylindre d'axe z (axe de roue, pignon, couvercle moteur).
export function disk(radius: number, width: number, position: Vec3, material: THREE.Material, segments = 28): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, segments), material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(position[0], position[1], position[2]);
  return mesh;
}

// Contour fermé lissé passant par les points (x, y).
export function smoothShape(points: readonly Vec2[], divisions = 8): THREE.Shape {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
    'centripetal',
  );
  const sampled = curve.getPoints(points.length * divisions);
  sampled.pop();
  return new THREE.Shape(sampled.map((p) => new THREE.Vector2(p.x, p.y)));
}

export function polygonShape(points: readonly Vec2[]): THREE.Shape {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

// Polygone aux angles arrondis (rayon maximal radius, limité à 40 % de chaque arête).
export function roundedPolygon(points: readonly Vec2[], radius: number): THREE.Shape {
  const n = points.length;
  const shape = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const prev = points[(i + n - 1) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const toPrev = new THREE.Vector2(prev[0] - cur[0], prev[1] - cur[1]);
    const toNext = new THREE.Vector2(next[0] - cur[0], next[1] - cur[1]);
    const r = Math.min(radius, toPrev.length() * 0.4, toNext.length() * 0.4);
    const [cx, cy] = cur;
    const start = toPrev.normalize().multiplyScalar(r);
    const end = toNext.normalize().multiplyScalar(r);
    if (i === 0) shape.moveTo(cx + start.x, cy + start.y);
    else shape.lineTo(cx + start.x, cy + start.y);
    shape.quadraticCurveTo(cx, cy, cx + end.x, cy + end.y);
  }
  shape.closePath();
  return shape;
}

// Tôle ou pièce moulée : un contour vu de côté, extrudé sur la largeur, aux bords biseautés, centrée sur z = zCenter.
export function slab(shape: THREE.Shape, width: number, material: THREE.Material, bevel = 0.01, zCenter = 0, curveSegments = 1): THREE.Mesh {
  const depth = Math.max(0.001, width - 2 * bevel);
  // Le biseau rentre dans le contour (bevelOffset) : la silhouette et la largeur finales sont exactement celles demandées.
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments });
  geometry.translate(0, 0, zCenter - depth / 2);
  return new THREE.Mesh(geometry, material);
}

// Secteur d'anneau extrudé (garde-boue, passage de roue), centré sur l'origine, d'axe z : de l'angle a0 à a1 (radians, depuis +x).
export function arcSlab(rIn: number, rOut: number, a0: number, a1: number, width: number, material: THREE.Material, bevel = 0.003): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, a0, a1, false);
  shape.absarc(0, 0, rIn, a1, a0, true);
  shape.closePath();
  return slab(shape, width, material, bevel, 0, 24);
}

// Ressort hélicoïdal d'axe y.
class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly radius: number,
    private readonly height: number,
    private readonly coils: number,
  ) {
    super();
  }

  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * this.coils * Math.PI * 2;
    return target.set(Math.cos(angle) * this.radius, t * this.height - this.height / 2, Math.sin(angle) * this.radius);
  }
}

// Ressort entre deux points : spires régulières autour de l'axe a -> b.
export function spring(a: Vec3, b: Vec3, radius: number, coils: number, wire: number, material: THREE.Material): THREE.Mesh {
  const start = v3(a);
  const dir = v3(b).sub(start);
  const length = dir.length();
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(new HelixCurve(radius, length, coils), coils * 12, wire, 6, false), material);
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

// Disque de frein : anneau percé, d'axe z.
export function brakeDisc(outer: number, inner: number, thickness: number, material: THREE.Material, holes = 14): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const hub = new THREE.Path();
  hub.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hub);
  const holeR = (outer - inner) * 0.14;
  const mid = (outer + inner) / 2;
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2;
    const hole = new THREE.Path();
    hole.absarc(Math.cos(a) * mid, Math.sin(a) * mid, holeR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 14 });
  geometry.translate(0, 0, -thickness / 2);
  return new THREE.Mesh(geometry, material);
}

// Répète une pièce autour d'un axe z : n instances placées par la fonction at(angle) -> matrice.
export function instances(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, at: (index: number, target: THREE.Matrix4) => void): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    at(i, matrix);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  return mesh;
}

// Matrice d'un cylindre unitaire (hauteur 1 le long de y) joignant deux points.
export function segmentMatrix(a: THREE.Vector3, b: THREE.Vector3, target: THREE.Matrix4): THREE.Matrix4 {
  const dir = b.clone().sub(a);
  const length = dir.length();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return target.compose(a.clone().addScaledVector(dir, length / 2), quaternion, new THREE.Vector3(1, length, 1));
}
