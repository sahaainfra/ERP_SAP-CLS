// PACK-42 (ff.msg.pack42): what the chat does to a file before it is uploaded. A photograph from a phone (often 4-8 MB) is drawn again at most 1920 px on its long edge as a JPEG of
// quality 0.82, which keeps a site photo readable at a tenth of the size; a picture that would not get smaller, an animated GIF, an SVG or anything that is not an image goes as it is.
// Voice notes are recorded as Opus (WebM or Ogg) where the browser can, AAC on an iPhone; a note stops by itself at the length the company allows.
export const MAX_EDGE = 1920;
export const QUALITY = 0.82;
export const COMPRESS_ABOVE = 300 * 1024;

/** The size an image of w × h is drawn at so that its long edge is at most `max` (never enlarged). */
export function fitWithin(w, h, max = MAX_EDGE) {
  const long = Math.max(w, h);
  if (!long || long <= max) return { width: w, height: h, scaled: false };
  const k = max / long;
  return { width: Math.round(w * k), height: Math.round(h * k), scaled: true };
}
/** Which files are worth compressing. */
export const compressible = (file) => /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type ?? '') && file.size > COMPRESS_ABOVE;

/** A smaller copy of a photograph, or the file itself when that is not possible or not smaller. Never throws. */
export async function compressImage(file, { maxEdge = MAX_EDGE, quality = QUALITY } = {}) {
  if (!compressible(file) || typeof createImageBitmap !== 'function') return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bmp.width, bmp.height, maxEdge);
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d').drawImage(bmp, 0, 0, width, height);
    bmp.close?.();
    const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/jpeg', quality }) : await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.(png|webp|heic|heif|jpe?g)$/i, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified });
  } catch { return file; }
}

/** The recording format: Opus in WebM or Ogg where the browser can record it, else AAC (Safari), else the browser's own choice. */
export function voiceMime(isSupported = (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) {
  return ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => isSupported(t)) ?? '';
}
export const voiceExtension = (mime) => (/ogg/.test(mime) ? 'ogg' : /mp4/.test(mime) ? 'm4a' : 'webm');
