import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BodyKind } from '../catalog';
import { fe350Manual } from '../manual/fe350';
import { genericManual } from '../manual/generic';
import { buildVehicle, disposeObject, setVehicleXray } from './buildVehicle';
import { hotspotsFor, motoLayout, quadLayout } from './hotspots';

const KINDS: BodyKind[] = ['enduro', 'trail', 'route', 'quad', 'quadsport', 'suv', 'pickup', 'car', 'van', 'vtt'];

describe('vue 3D', () => {
  it.each(KINDS)('%s : un modèle non vide aux cotes finies', (kind) => {
    const model = buildVehicle(kind, '#3b82f6');
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    for (const value of [size.x, size.y, size.z, box.min.x, box.max.y]) expect(Number.isFinite(value)).toBe(true);
    expect(size.x).toBeGreaterThan(1.2);
    expect(size.y).toBeGreaterThan(0.7);
    expect(size.z).toBeGreaterThan(0.1);
    disposeObject(model);
  });

  it.each(KINDS)('%s : les repères tombent sur le modèle', (kind) => {
    const model = buildVehicle(kind, '#3b82f6');
    const box = new THREE.Box3().setFromObject(model).expandByScalar(0.4);
    for (const [part, position] of Object.entries(hotspotsFor(kind))) {
      expect(box.containsPoint(new THREE.Vector3(...position)), `${kind} / ${part}`).toBe(true);
    }
    disposeObject(model);
  });

  it.each(KINDS)('%s : chaque organe du manuel générique a son repère', (kind) => {
    const spots = hotspotsFor(kind);
    for (const task of genericManual(kind).tasks) expect(spots[task.part], `${kind} / ${task.id} (${task.part})`).toBeDefined();
  });

  it('chaque organe du manuel du FE 350 a son repère sur la moto tout-terrain', () => {
    const spots = hotspotsFor('enduro');
    for (const task of fe350Manual(2023).tasks) expect(spots[task.part], `${task.id} (${task.part})`).toBeDefined();
  });

  it.each(KINDS)('%s : modèle détaillé mais léger', (kind) => {
    const model = buildVehicle(kind, '#3b82f6');
    let meshes = 0;
    let triangles = 0;
    model.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes++;
      const count = mesh.geometry.index ? mesh.geometry.index.count / 3 : (mesh.geometry.attributes.position?.count ?? 0) / 3;
      triangles += count * ((mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1);
    });
    expect(meshes).toBeGreaterThan(25);
    expect(meshes).toBeLessThan(700);
    expect(triangles).toBeLessThan(1_500_000);
    disposeObject(model);
  });

  it('la vue technique rend l’enveloppe translucide sans toucher au châssis', () => {
    const model = buildVehicle('enduro', '#3b82f6');
    const materials = new Set<THREE.Material>();
    model.traverse((child) => {
      const material = (child as THREE.Mesh).material as THREE.Material | undefined;
      if (material) materials.add(material);
    });
    const opaque = [...materials].filter((m) => !m.transparent);
    expect(opaque.length).toBeGreaterThan(5);
    setVehicleXray(model, true);
    const ghosted = [...materials].filter((m) => m.transparent && m.opacity < 0.2);
    expect(ghosted.length).toBeGreaterThanOrEqual(2);
    expect([...materials].some((m) => !m.transparent && m.opacity === 1)).toBe(true);
    setVehicleXray(model, false);
    expect([...materials].filter((m) => m.opacity < 0.2)).toHaveLength(0);
    disposeObject(model);
  });

  it('les cotes des motos et des quads sont cohérentes', () => {
    for (const kind of ['enduro', 'trail', 'route'] as const) {
      const l = motoLayout(kind);
      expect(l.fork.top[1]).toBeGreaterThan(l.seatY - 0.1);
      expect(l.head[1]).toBeLessThan(l.seatY);
      expect(l.pivot[0]).toBeLessThan(l.crank[0]);
    }
    for (const kind of ['quad', 'quadsport'] as const) {
      const l = quadLayout(kind);
      expect(l.xF).toBeGreaterThan(0);
      expect(l.xR).toBeLessThan(0);
      expect(l.bar[1]).toBeGreaterThan(l.seatY);
    }
    // Les quads utilitaires ont CVT et différentiels ; les quads sport, chaîne et couronne.
    expect(hotspotsFor('quad').cvt).toBeDefined();
    expect(hotspotsFor('quad').chain).toBeUndefined();
    expect(hotspotsFor('quadsport').chain).toBeDefined();
    expect(hotspotsFor('quadsport').cvt).toBeUndefined();
  });
  it('prend la couleur du véhicule', () => {
    const model = buildVehicle('enduro', '#ff0000');
    const colors = new Set<number>();
    model.traverse((child) => {
      const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (material?.color) colors.add(material.color.getHex());
    });
    expect(colors.has(0xff0000)).toBe(true);
    disposeObject(model);
  });
});
