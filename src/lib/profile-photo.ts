'use client';

/** Max edge length after square crop (px). */
const PHOTO_SIZE = 512;
/** JPEG quality for profile faces. */
const JPEG_QUALITY = 0.82;
/** Reject originals above this size before compress. */
const MAX_INPUT_BYTES = 8 * 1024 * 1024;

/**
 * Load a File/Blob into an HTMLImageElement.
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossible de lire l’image.'));
    img.src = src;
  });
}

/**
 * Center-crop to square and compress to JPEG data URL for profile.photoUrl.
 * Kept small enough for Firestore (~50–120 KB typical).
 */
export async function compressProfilePhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choisissez une image (JPG, PNG ou WebP).');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Image trop lourde (max 8 Mo).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (!(side > 0)) throw new Error('Image invalide.');

    const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);
    const out = Math.min(PHOTO_SIZE, side);

    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponible.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    if (!dataUrl.startsWith('data:image/jpeg')) {
      throw new Error('Compression impossible.');
    }
    // ~200 KB ceiling after encode
    if (dataUrl.length > 280_000) {
      const tighter = canvas.toDataURL('image/jpeg', 0.65);
      if (tighter.length > 280_000) {
        throw new Error('Image trop détaillée après compression. Essayez une autre photo.');
      }
      return tighter;
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
