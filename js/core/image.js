// Imágenes: se reducen en el navegador antes de subirlas, para cuidar el espacio.

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
export const IMAGE_ACCEPT = ACCEPTED.join(',');
const MAX_INPUT = 15 * 1024 * 1024;

const toBlob = (canvas, type, q) => new Promise((ok) => canvas.toBlob(ok, type, q));

/** Reduce la imagen a un máximo de `maxW`×`maxH` px y devuelve un Blob liviano. */
export async function shrinkImage(file, { maxW, maxH, opaque = false }) {
  if (!ACCEPTED.includes(file.type)) throw new Error('Usa una imagen PNG, JPG o WEBP');
  if (file.size > MAX_INPUT) throw new Error('La imagen pesa más de 15 MB');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('No se pudo leer la imagen'); }
  const scale = Math.min(1, maxW / bmp.width, maxH / bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  let blob = await toBlob(canvas, 'image/webp', 0.82);
  // Safari no genera WEBP: PNG para escudos (transparencia) y JPG para portadas.
  if (blob?.type !== 'image/webp') blob = await toBlob(canvas, opaque ? 'image/jpeg' : 'image/png', 0.82);
  if (!blob) throw new Error('No se pudo procesar la imagen');
  return blob;
}

/** Solo acepta direcciones de imagen seguras; cualquier otra cosa devuelve ''. */
export function safeImageUrl(url) {
  const u = String(url || '');
  return /^https:\/\//i.test(u) || /^data:image\/(png|jpeg|webp);base64,/i.test(u) ? u : '';
}
