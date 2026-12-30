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
    id: 'fit',
    title: 'Fichier FIT',
    help: 'Garmin, Wahoo, Strava : un parcours devient une course à suivre sur le compteur, une trace une activité. Non testé sur tous les appareils.',
  },
  {
    id: 'groad',
    title: "Fichier Groad",
    help: 'À ouvrir avec « Importer » dans Mes parcours.',
  },
];

// Un parcours ou une trace vide ne produit pas de fichier FIT : le format est alors simplement absent.
function safeExport(item: Shared, format: ExportFormat) {
  try {
    return exportFile(item, format);
  } catch {
    return null;
  }
}

// Enregistrement et partage du parcours sous forme de fichier : aucun serveur n'intervient.
export function ExportSection({ item }: { item: Shared }) {
  const title = item.kind === 'route' ? item.route.name : item.track.name;
  const files = useMemo(
    () => FORMATS.flatMap((format) => {
      const file = safeExport(item, format.id);
      return file ? [{ ...format, file }] : [];
    }),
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
      <div className="space-y-1.5">
        <div className="text-sm font-medium">Envoyer vers un service</div>
        <p className="text-xs text-muted">Enregistrez d'abord le fichier, puis choisissez-le sur la page du service (connexion à votre compte requise ; Groad n'y envoie rien).</p>
        <div className="flex flex-wrap gap-2">
          {item.kind === 'track' && (
            <a href="https://www.strava.com/upload/select" target="_blank" rel="noopener noreferrer" className={`${BUTTON} flex-1`}>
              Strava
            </a>
          )}
          <a href="https://connect.garmin.com/modern/import-data" target="_blank" rel="noopener noreferrer" className={`${BUTTON} flex-1`}>
            Garmin Connect
          </a>
        </div>
      </div>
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
