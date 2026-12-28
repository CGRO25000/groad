import type { Map as MapLibreMap } from 'maplibre-gl';
import type { VehicleIcon } from './garageStore';

const SIZE = 80;
const DARK = '#111827';

type Paint = (ctx: CanvasRenderingContext2D, color: string) => void;

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Remplit une forme puis la cerne de blanc, pour qu'elle reste lisible sur tous les fonds de carte.
function solid(ctx: CanvasRenderingContext2D, color: string) {
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

function wheel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  rounded(ctx, x, y, w, h, 3);
  solid(ctx, DARK);
}

function line(ctx: CanvasRenderingContext2D, points: [number, number][], width: number, color: string) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.stroke();
}

// Vues de dessus, l'avant vers le haut : le véhicule tourne avec le cap.
const PAINT: Record<VehicleIcon, Paint> = {
  arrow: (ctx, color) => {
    ctx.beginPath();
    ctx.moveTo(40, 8);
    ctx.lineTo(62, 66);
    ctx.lineTo(40, 54);
    ctx.lineTo(18, 66);
    ctx.closePath();
    solid(ctx, color);
  },
  car: (ctx, color) => {
    for (const [x, y] of [[23, 16], [51, 16], [23, 48], [51, 48]]) wheel(ctx, x, y, 6, 15);
    rounded(ctx, 27, 8, 26, 64, 10);
    solid(ctx, color);
    rounded(ctx, 31, 22, 18, 11, 3);
    ctx.fillStyle = DARK;
    ctx.fill();
    rounded(ctx, 31, 50, 18, 8, 3);
    ctx.fill();
  },
  suv: (ctx, color) => {
    for (const [x, y] of [[20, 14], [52, 14], [20, 48], [52, 48]]) wheel(ctx, x, y, 8, 18);
    rounded(ctx, 25, 8, 30, 64, 7);
    solid(ctx, color);
    rounded(ctx, 29, 20, 22, 11, 3);
    ctx.fillStyle = DARK;
    ctx.fill();
    line(ctx, [[30, 38], [30, 62]], 2.5, '#ffffff');
    line(ctx, [[50, 38], [50, 62]], 2.5, '#ffffff');
    line(ctx, [[30, 44], [50, 44]], 2.5, '#ffffff');
  },
  moto: (ctx, color) => {
    wheel(ctx, 37, 6, 6, 18);
    wheel(ctx, 37, 54, 6, 20);
    rounded(ctx, 34, 20, 12, 46, 6);
    solid(ctx, color);
    line(ctx, [[24, 26], [56, 26]], 5, DARK);
    ctx.beginPath();
    ctx.arc(40, 42, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  },
  quad: (ctx, color) => {
    for (const [x, y] of [[16, 10], [54, 10], [16, 46], [54, 46]]) wheel(ctx, x, y, 10, 22);
    line(ctx, [[26, 20], [54, 20]], 4, DARK);
    line(ctx, [[26, 56], [54, 56]], 4, DARK);
    rounded(ctx, 29, 12, 22, 56, 9);
    solid(ctx, color);
    rounded(ctx, 33, 38, 14, 20, 4);
    ctx.fillStyle = DARK;
    ctx.fill();
    line(ctx, [[22, 26], [58, 26]], 5, DARK);
    ctx.beginPath();
    ctx.arc(40, 30, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  },
  bike: (ctx, color) => {
    wheel(ctx, 38, 6, 4, 22);
    wheel(ctx, 38, 52, 4, 22);
    line(ctx, [[40, 24], [40, 58]], 7, '#ffffff');
    line(ctx, [[40, 24], [40, 58]], 4, color);
    line(ctx, [[28, 28], [52, 28]], 4, DARK);
    ctx.beginPath();
    ctx.arc(40, 44, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  },
};

function canvasFor(icon: VehicleIcon, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  PAINT[icon](ctx, color);
  return canvas;
}

function render(icon: VehicleIcon, color: string): ImageData {
  return canvasFor(icon, color).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, SIZE, SIZE);
}

const previews = new Map<string, string>();

// Aperçu du véhicule pour les fiches du garage (image PNG en data URL).
export function vehiclePreview(icon: VehicleIcon, color: string): string {
  const key = `${icon}:${color}`;
  let url = previews.get(key);
  if (!url) {
    url = canvasFor(icon, color).toDataURL('image/png');
    previews.set(key, url);
  }
  return url;
}

// Ajoute à la demande l'image du véhicule (forme + couleur) et renvoie son identifiant.
export function ensureVehicleImage(map: MapLibreMap, icon: VehicleIcon, color: string): string {
  const id = `vehicle:${icon}:${color}`;
  if (!map.hasImage(id)) map.addImage(id, render(icon, color), { pixelRatio: 2 });
  return id;
}
