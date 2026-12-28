import { Download, FileUp, ScanLine, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { qrScanSupported } from '@/features/share/qrScan';
import { useScanStore } from '@/features/share/scanStore';
import { ShareLinkSection } from '@/features/share/ShareLinkSection';
import { canShare, downloadFile, exportFile, shareFile, type ExportFormat } from './exchangeActions';
import { openFile } from './importFlow';
import type { Shared } from './groadFile';

const BUTTON =
  'flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent';

const FORMATS: { id: ExportFormat; title: string; help: string }[] = [
  {
    id: 'gpx',
    title: 'Fichier GPX',
    help: 'OsmAnd, Organic Maps, Komoot, Garmin… (pas Google Maps).',
  },
  {
    id: 'groad',
    title: "Fichier Groad",
    help: 'À ouvrir avec « Importer » dans Mes parcours.',
  },
];

// Enregistrement et partage du parcours sous forme de fichier : aucun serveur n'intervient.
export function ExportSection({ item }: { item: Shared }) {
  const title = item.kind === 'route' ? item.route.name : item.track.name;
  const files = useMemo(
    () => FORMATS.map((format) => ({ ...format, file: exportFile(item, format.id) })),
    [item],
  );

  return (
    <div className="space-y-3">
      {files.map(({ id, title: label, help, file }) => (
        <div key={id} className="space-y-1.5">
          <div className="text-sm font-medium">{label}</div>
          <div className="flex gap-2">
            <button type="button" onClick={() => downloadFile(file)} className={`${BUTTON} flex-1`}>
              <Download className="size-4" aria-hidden="true" />
              Enregistrer
            </button>
            {canShare(file) && (
              <button type="button" onClick={() => void shareFile(file, title)} className={`${BUTTON} flex-1`}>
                <Share2 className="size-4" aria-hidden="true" />
                Partager
              </button>
            )}
          </div>
          <p className="text-xs text-muted">{help}</p>
        </div>
      ))}
      {item.kind === 'route' && <ShareLinkSection route={item.route} />}
    </div>
  );
}

// Ouvre un fichier GPX, KML ou Groad.
export function ImportButton() {
  const ref = useRef<HTMLInputElement>(null);
  const [canScan, setCanScan] = useState(false);
  useEffect(() => {
    let alive = true;
    void qrScanSupported().then((ok) => alive && setCanScan(ok));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => ref.current?.click()} className={`${BUTTON} min-w-0 flex-1`}>
        <FileUp className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          Importer un fichier<span className="max-md:sr-only"> (GPX, KML, Groad)</span>
        </span>
      </button>
      {canScan && (
        <button type="button" onClick={() => useScanStore.getState().show()} className={`${BUTTON} min-w-0 flex-1`}>
          <ScanLine className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            Scanner le QR code<span className="max-md:sr-only"> d'un parcours</span>
          </span>
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept=".gpx,.kml,.json,.gz,application/gpx+xml,application/vnd.google-earth.kml+xml,application/json,application/gzip"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void openFile(file);
        }}
      />
    </div>
  );
}
