import type { Map as MapLibreMap } from 'maplibre-gl';

export const HEADING_ARROW = 'heading-arrow';
export const ROUTE_CHEVRON = 'route-chevron';

function draw(size: number, paint: (ctx: CanvasRenderingContext2D) => void, height = size): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  paint(ctx);
  return ctx.getImageData(0, 0, size, height);
}

// Flèche de cap : la pointe dépasse du disque de position, l'image est centrée pour tourner autour de lui.
const headingArrow = () =>
  draw(80, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(40, 3);
    ctx.lineTo(54, 24);
    ctx.lineTo(26, 24);
    ctx.closePath();
    ctx.fillStyle = '#1f7aec';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  });

// Chevron orienté vers la droite, aligné sur le sens de la ligne.
const routeChevron = () =>
  draw(32, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(10, 7);
    ctx.lineTo(22, 16);
    ctx.lineTo(10, 25);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(10,20,25,0.85)';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
  });

export function registerMapImages(map: MapLibreMap): void {
  if (!map.hasImage(HEADING_ARROW)) map.addImage(HEADING_ARROW, headingArrow(), { pixelRatio: 2 });
  if (!map.hasImage(ROUTE_CHEVRON)) map.addImage(ROUTE_CHEVRON, routeChevron(), { pixelRatio: 2 });
  if (!map.hasImage(FLY_SIGN)) map.addImage(FLY_SIGN, flySign(), { pixelRatio: 2, stretchX: [[10, 22]], stretchY: [[10, 22]], content: [10, 10, 22, 22] });
}

export const FLY_SIGN = 'fly-sign';

// Pancarte de localité : un cadre blanc aux angles arrondis qui s'étire autour du nom.
const flySign = () =>
  draw(32, (ctx) => {
    ctx.beginPath();
    ctx.roundRect(2, 2, 28, 28, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#111827';
    ctx.stroke();
  });

// Angle (degrés, sens horaire depuis le haut) de la flèche de chaque direction.
const TURN_ANGLE: Record<string, number> = {
  straight: 0,
  beeline: 0,
  'slight-right': 40,
  'keep-right': 25,
  'exit-right': 40,
  right: 90,
  'sharp-right': 135,
  'u-turn': 180,
  'slight-left': -40,
  'keep-left': -25,
  'exit-left': -40,
  left: -90,
  'sharp-left': -135,
};

// Pastille blanche portant une flèche dans le sens de la direction (anneau fléché pour un rond-point).
function turnIcon(turn: string): ImageData {
  return draw(64, (ctx) => {
    ctx.beginPath();
    ctx.arc(32, 32, 29, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#111827';
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#111827';
    if (turn === 'roundabout' || turn === 'roundabout-left') {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(32, 34, 12, Math.PI * 0.6, Math.PI * 2.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(40, 14);
      ctx.lineTo(51, 24);
      ctx.lineTo(36, 26);
      ctx.closePath();
      ctx.fill();
      return;
    }
    ctx.translate(32, 32);
    ctx.rotate(((TURN_ANGLE[turn] ?? 0) * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(13, -4);
    ctx.lineTo(6, -4);
    ctx.lineTo(6, 16);
    ctx.lineTo(-6, 16);
    ctx.lineTo(-6, -4);
    ctx.lineTo(-13, -4);
    ctx.closePath();
    ctx.fill();
  });
}

// Image de la flèche d'une direction, ajoutée à la demande ; renvoie son identifiant.
export function ensureTurnIcon(map: MapLibreMap, turn: string): string {
  const id = `turn:${turn}`;
  if (!map.hasImage(id)) map.addImage(id, turnIcon(turn), { pixelRatio: 2 });
  return id;
}

// Contenu d'une pastille : symbole vectoriel (chemin SVG 24 × 24), texte ou emoji, ou image.
export type BadgeContent = { path: string } | { glyph: string } | { image: CanvasImageSource };

// Pastille ronde de la couleur d'un parcours, avec son symbole en blanc.
function badge(color: string, content: BadgeContent): ImageData {
  return draw(72, (ctx) => {
    ctx.beginPath();
    ctx.arc(36, 36, 33, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(36, 36, 28, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.save();
    if ('path' in content) {
      ctx.translate(36 - 15, 36 - 15);
      ctx.scale(30 / 24, 30 / 24);
      ctx.fillStyle = '#ffffff';
      ctx.fill(new Path2D(content.path));
    } else if ('glyph' in content) {
      ctx.font = '600 28px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(content.glyph, 36, 38);
    } else {
      ctx.beginPath();
      ctx.arc(36, 36, 28, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(content.image, 8, 8, 56, 56);
    }
    ctx.restore();
  });
}

// Ajoute à la demande l'image d'une pastille (couleur + dessin) et renvoie son identifiant ; key identifie le dessin.
export function ensureBadge(map: MapLibreMap, color: string, key: string, content: BadgeContent): string {
  const id = `badge:${color}:${key}`;
  if (!map.hasImage(id)) map.addImage(id, badge(color, content), { pixelRatio: 2 });
  return id;
}

// Repère en goutte pour les lieux : la couleur de la catégorie autour d'un disque blanc qui porte le symbole, la pointe sur le lieu.
// Sa forme le distingue des pastilles rondes des parcours, des photos et des repères.
// Le damier est le disque de l'arrivée.
export type PinContent = BadgeContent | { checker: true };

function pin(color: string, content: PinContent): ImageData {
  return draw(
    72,
    (ctx) => {
      const shape = () => {
        ctx.beginPath();
        ctx.moveTo(36, 88);
        ctx.bezierCurveTo(30, 78, 6, 54, 6, 34);
        ctx.arc(36, 34, 30, Math.PI, 2 * Math.PI);
        ctx.bezierCurveTo(66, 54, 42, 78, 36, 88);
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      shape();
      ctx.strokeStyle = 'rgba(10,20,25,0.45)';
      ctx.lineWidth = 11;
      ctx.stroke();
      shape();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(36, 34, 21, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if ('checker' in content) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(36, 34, 18, 0, Math.PI * 2);
        ctx.clip();
        const cell = 9;
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < 4; col++) {
            ctx.fillStyle = (row + col) % 2 === 0 ? '#111827' : '#ffffff';
            ctx.fillRect(18 + col * cell, 16 + row * cell, cell, cell);
          }
        }
        ctx.restore();
        ctx.beginPath();
        ctx.arc(36, 34, 18, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#111827';
        ctx.stroke();
      } else if ('path' in content) {
        ctx.save();
        ctx.translate(36 - 14, 34 - 14);
        ctx.scale(28 / 24, 28 / 24);
        ctx.fillStyle = color;
        ctx.fill(new Path2D(content.path));
        ctx.restore();
      } else if ('glyph' in content) {
        ctx.font = '600 26px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#111827';
        ctx.fillText(content.glyph, 36, 36);
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(36, 34, 21, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(content.image, 15, 13, 42, 42);
        ctx.restore();
      }
    },
    92,
  );
}

// Image d'un repère en goutte (voir pin), ajoutée à la demande ; la carte l'ancre par sa pointe (icon-anchor: bottom).
export function ensurePin(map: MapLibreMap, color: string, key: string, content: PinContent): string {
  const id = `pin:${color}:${key}`;
  if (!map.hasImage(id)) map.addImage(id, pin(color, content), { pixelRatio: 2 });
  return id;
}