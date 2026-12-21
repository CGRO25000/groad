// Lecture de QR code par le détecteur du navigateur (BarcodeDetector) : l'image de la caméra ne quitte jamais l'appareil.
// L'API n'existe pas partout (Chrome sur Android et macOS, pas Firefox ni Safari) : sans elle, le bouton n'est pas proposé.

export interface QrDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

interface DetectorConstructor {
  new (options: { formats: string[] }): QrDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const detectorClass = (): DetectorConstructor | null => {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector ?? null;
};

export async function qrScanSupported(): Promise<boolean> {
  const Detector = detectorClass();
  if (!Detector || !navigator.mediaDevices?.getUserMedia) return false;
  try {
    const formats = await Detector.getSupportedFormats?.();
    return formats ? formats.includes('qr_code') : true;
  } catch {
    return false;
  }
}

export function createQrDetector(): QrDetector {
  const Detector = detectorClass();
  if (!Detector) throw new Error('BarcodeDetector indisponible');
  return new Detector({ formats: ['qr_code'] });
}
