import { useEffect, useState } from 'react';
import { publicHost, publicLink } from '@/features/cloud/config';
import type { Route } from '@/features/routes/types';
import { routePath } from '@/features/routing/path';
import { fitShared, LINK_MAX_CHARS, QR_MAX_CHARS, shareUrl } from './shareLink';

// Adresse de l'application sans fragment : c'est elle qui ouvrira le parcours chez le destinataire.
export const appUrl = () => `${publicLink().origin}${publicLink().base}`;

export const isLocalHost = (host: string) =>
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host.endsWith('.local') || host === '[::1]';

export function QrCodeImage({ text, label = 'QR code du parcours' }: { text: string; label?: string }) {
  const [svg, setSvg] = useState<{ size: number; path: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'L');
      qr.addData(text);
      qr.make();
      const size = qr.getModuleCount();
      let path = '';
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!qr.isDark(y, x)) continue;
          let end = x;
          while (end + 1 < size && qr.isDark(y, end + 1)) end++;
          path += `M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`;
          x = end;
        }
      }
      if (alive) setSvg({ size, path });
    });
    return () => {
      alive = false;
    };
  }, [text]);
  if (!svg) return <div className="aspect-square w-full max-w-[20rem] rounded-2xl bg-surface-2" aria-hidden="true" />;
  const view = svg.size + 8;
  return (
    <svg
      viewBox={`0 0 ${view} ${view}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-[20rem] rounded-2xl"
    >
      <rect width={view} height={view} fill="#fff" />
      <path d={svg.path} fill="#000" transform="translate(4 4)" />
    </svg>
  );
}

export interface RouteShareLink {
  // Lien complet, et lien plus simplifié pour le QR code (qui doit rester lisible).
  url: string;
  qrUrl: string;
  text: string;
  points: number;
  toleranceM: number;
  qrPoints: number;
  qrToleranceM: number;
  // L'application tourne à une adresse locale : un autre appareil n'ouvrira pas le lien.
  local: boolean;
}

// Lien de partage d'un parcours : le tracé simplifié est dans le lien lui-même, aucun serveur ne le reçoit.
export function routeShareLink(route: Route): RouteShareLink | null {
  const coords = routePath(route);
  if (coords.length < 2) return null;
  const source = { name: route.name, activity: route.activity, coords };
  const link = fitShared(source, LINK_MAX_CHARS);
  const qr = fitShared(source, QR_MAX_CHARS);
  const base = appUrl();
  return {
    url: shareUrl(base, link.payload),
    qrUrl: shareUrl(base, qr.payload),
    text: `${route.name} — parcours Groad`,
    points: link.points,
    toleranceM: link.toleranceM,
    qrPoints: qr.points,
    qrToleranceM: qr.toleranceM,
    local: isLocalHost(publicHost()),
  };
}
