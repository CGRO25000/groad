// Réduit une image (grand côté maxSide) et la ré-encode en JPEG : l'orientation EXIF est appliquée et rien du fichier d'origine n'est conservé (métadonnées comprises).
export async function resizeImage(source: Blob, maxSide: number, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image illisible.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image illisible.'))), 'image/jpeg', quality),
    );
  } finally {
    bitmap.close();
  }
}
