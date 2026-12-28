import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { setVehicleXray } from './buildVehicle';

// Scène d'exposition du véhicule : éclairage de studio (environnement + lumières), plateau avec ombre douce, caméra orbitale
// à inertie, rotation automatique, déplacement animé de la caméra vers un organe, mise en valeur de l'organe choisi.

export interface Stage {
  readonly camera: THREE.PerspectiveCamera;
  setAutoRotate(on: boolean): void;
  // Amène la caméra sur l'organe (null : retour à la vue d'ensemble).
  focusOn(point: THREE.Vector3 | null): void;
  setXray(on: boolean): void;
  requestRender(): void;
  dispose(): void;
}

interface StageOptions {
  host: HTMLElement;
  model: THREE.Group;
  reduceMotion: boolean;
  // Appelé après chaque rendu : place les repères HTML sur l'image.
  onFrame: () => void;
  // L'utilisateur manipule la vue : la rotation automatique se met en pause.
  onInteract?: () => void;
}

const IDLE_BEFORE_ROTATE_MS = 6000;
const FOCUS_MS = 750;

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function cssColor(host: HTMLElement, name: string, fallback: string): THREE.Color {
  const value = getComputedStyle(host).getPropertyValue(name).trim();
  try {
    return new THREE.Color(value || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

const rgba = (color: THREE.Color, alpha: number): string => `rgba(${(color.getHex() >> 16) & 255}, ${(color.getHex() >> 8) & 255}, ${color.getHex() & 255}, ${alpha})`;

// Halo du plateau : disque dégradé à la couleur d'accent, très discret.
function glowTexture(color: THREE.Color): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, rgba(color, 0.22));
    gradient.addColorStop(0.55, rgba(color, 0.07));
    gradient.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Anneau de visée autour de l'organe choisi.
function ringTexture(color: THREE.Color): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const glow = ctx.createRadialGradient(64, 64, 30, 64, 64, 62);
    glow.addColorStop(0, rgba(color, 0.0));
    glow.addColorStop(0.5, rgba(color, 0.35));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = rgba(color, 1);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(64, 64, 38, 0, Math.PI * 2);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStage({ host, model, reduceMotion, onFrame, onInteract }: StageOptions): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Modèle et lumière fixes : l'ombre se calcule une fois (et au changement de vue technique), pas à chaque image.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Modèle 3D du véhicule : faites-le pivoter avec le doigt ou la souris, pincez pour zoomer.');
  canvas.className = 'size-full touch-none';
  host.prepend(canvas);

  const accent = cssColor(host, '--c-accent', '#ff8a1f');
  const scene = new THREE.Scene();

  // Éclairage de studio : environnement pour les reflets, lumière principale ombrée, contre-jour froid.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTarget = pmrem.fromScene(room, 0.03);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();

  scene.add(model);
  const box = new THREE.Box3().setFromObject(model);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const { center, radius } = sphere;

  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(center.x + radius * 1.5, radius * 3.2, radius * 2.2);
  key.target.position.copy(center);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -radius * 1.6, right: radius * 1.6, top: radius * 1.6, bottom: -radius * 1.6, near: 0.1, far: radius * 9 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0xbfd4ff, 1.1);
  rim.position.set(center.x - radius * 2.2, radius * 1.6, -radius * 2.2);
  rim.target.position.copy(center);
  scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight(0xffffff, 0x3a404b, 0.35));

  // Plateau : ombre douce, halo et cercles d'exposition.
  const floorR = radius * 2.4;
  const floor = new THREE.Group();
  floor.position.set(center.x, 0, 0);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(radius * 7, radius * 7), new THREE.ShadowMaterial({ opacity: 0.34 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  shadow.receiveShadow = true;
  const glowMap = glowTexture(accent);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(floorR, 64), new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.0005;
  floor.add(glow, shadow);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.4, depthWrite: false });
  for (const scale of [0.52, 0.8]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(floorR * scale, floorR * scale + radius * 0.008, 128), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.0008;
    floor.add(ring);
  }
  scene.add(floor);

  // Anneau de visée de l'organe choisi (toujours visible, pulse doucement).
  const markerMap = ringTexture(accent);
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerMap, transparent: true, depthTest: false, depthWrite: false }));
  marker.renderOrder = 10;
  marker.visible = false;
  scene.add(marker);
  const markerSize = Math.max(0.16, radius * 0.17);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, radius * 40);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  controls.enablePan = false;
  controls.enableDamping = !reduceMotion;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.85;
  controls.minPolarAngle = Math.PI * 0.1;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = 1.6;

  const home = { position: new THREE.Vector3(), target: center.clone(), distance: 1 };
  let placed = false;
  const fit = (aspect: number) => {
    const vertical = (camera.fov * Math.PI) / 180;
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
    home.distance = (radius * 0.8) / Math.sin(Math.min(vertical, horizontal) / 2);
    controls.minDistance = home.distance * 0.3;
    controls.maxDistance = home.distance * 2;
  };

  let wantAuto = !reduceMotion;
  let hold = false;
  let touched = false;
  let lastInteraction = -Infinity;
  let tween: { start: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null = null;
  let dirty = true;
  let focused = false;
  let dragging = false;
  let lastUpdate = performance.now();
  let lastRender = 0;

  const startTween = (toPos: THREE.Vector3, toTarget: THREE.Vector3) => {
    if (reduceMotion) {
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      controls.update();
      dirty = true;
      return;
    }
    tween = { start: performance.now(), fromPos: camera.position.clone(), toPos, fromTarget: controls.target.clone(), toTarget };
  };

  controls.addEventListener('start', () => {
    tween = null;
    touched = true;
    dragging = true;
    lastInteraction = performance.now();
    onInteract?.();
  });
  controls.addEventListener('end', () => {
    dragging = false;
    lastInteraction = performance.now();
  });
  controls.addEventListener('change', () => {
    dirty = true;
  });

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fit(camera.aspect);
    if (!placed || (!focused && !touched)) {
      const dir = new THREE.Vector3(0.8, 0.4, 1).normalize();
      home.position.copy(center).addScaledVector(dir, home.distance);
      camera.position.copy(home.position);
      controls.target.copy(home.target);
      controls.update();
      placed = true;
    }
    dirty = true;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  // Hors de l'écran (liste défilée plus bas), on n'use pas la batterie à dessiner.
  let visible = true;
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    dirty = true;
  });
  visibility.observe(host);

  const tick = () => {
    if (!visible) return;
    const now = performance.now();
    // Rotation seule ou anneau qui pulse : 30 images/s suffisent ; au doigt ou en déplacement, pleine cadence.
    if (!tween && !dragging && now - lastRender < 32) return;
    if (tween) {
      const k = Math.min(1, (now - tween.start) / FOCUS_MS);
      const e = easeInOut(k);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
      if (k >= 1) tween = null;
      dirty = true;
    }
    controls.autoRotate = wantAuto && !hold && !tween && now - lastInteraction > IDLE_BEFORE_ROTATE_MS;
    const moved = controls.update(Math.min(0.1, (now - lastUpdate) / 1000));
    lastUpdate = now;
    if (marker.visible) {
      const pulse = 1 + 0.12 * Math.sin(now / 220);
      marker.scale.setScalar(markerSize * pulse);
      dirty = true;
    }
    if (!moved && !dirty && !controls.autoRotate) return;
    dirty = false;
    lastRender = now;
    renderer.render(scene, camera);
    onFrame();
  };
  renderer.setAnimationLoop(tick);

  return {
    camera,
    setAutoRotate(on) {
      wantAuto = on && !reduceMotion;
      if (on) lastInteraction = -Infinity;
      dirty = true;
    },
    focusOn(point) {
      dirty = true;
      if (!point) {
        focused = false;
        hold = false;
        marker.visible = false;
        startTween(home.position.clone(), home.target.clone());
        return;
      }
      focused = true;
      hold = true;
      marker.position.copy(point);
      marker.visible = true;
      const dir = camera.position.clone().sub(controls.target).normalize();
      if (Math.abs(point.z) > 0.04 && point.z * dir.z < 0) dir.z = -dir.z;
      dir.y = THREE.MathUtils.clamp(dir.y, 0.12, 0.45);
      dir.normalize();
      const target = point.clone().lerp(center, 0.12);
      startTween(target.clone().addScaledVector(dir, THREE.MathUtils.clamp(home.distance * 0.5, controls.minDistance, controls.maxDistance)), target);
    },
    setXray(on) {
      setVehicleXray(model, on);
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    },
    requestRender() {
      dirty = true;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      visibility.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (object !== model && !model.getObjectById(object.id)) {
          mesh.geometry?.dispose();
          const material = mesh.material as THREE.Material | undefined;
          material?.dispose();
        }
      });
      glowMap.dispose();
      markerMap.dispose();
      envTarget.dispose();
      room.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
