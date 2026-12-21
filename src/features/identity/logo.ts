const LOGO_PX = 96;
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

// Réduit une image choisie par l'utilisateur en un logo carré (recadré au centre) stocké avec le parcours.
export async function readLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error("Ce fichier n'est pas une image.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error('Image trop volumineuse (8 Mo maximum).');

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Impossible de lire cette image.");
  });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = LOGO_PX;
  canvas.height = LOGO_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("Impossible de traiter l'image.");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, LOGO_PX, LOGO_PX);
  bitmap.close();
  return canvas.toDataURL('image/png');
}

const loaded = new Map<string, Promise<HTMLImageElement>>();

// Image d'un logo, prête à être dessinée sur la carte.
export function loadLogo(dataUrl: string): Promise<HTMLImageElement> {
  let image = loaded.get(dataUrl);
  if (!image) {
    image = new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Logo illisible.'));
      el.src = dataUrl;
    });
    loaded.set(dataUrl, image);
  }
  return image;
}
