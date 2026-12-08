import type { AssetKind } from '@onlineboard/shared';

export interface ProcessedFile {
  blob: Blob;
  mime: string;
  /** Extension finale (peut changer apres conversion WebP). */
  ext: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  thumb: Blob | null;
}

const MAX_IMAGE_SIDE = 8192;
const THUMB_SIDE = 400;
/** Formats raster qu'on convertit en WebP si c'est plus leger. */
const CONVERTIBLE = new Set(['image/png', 'image/jpeg']);

function fit(w: number, h: number, max: number): [number, number] {
  const r = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r))];
}

async function canvasToWebp(src: CanvasImageSource, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponible');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return canvas.convertToBlob({ type: 'image/webp', quality });
}

async function processImage(file: File, mime: string, ext: string): Promise<ProcessedFile> {
  // SVG / GIF anime : stockes tels quels (pas de rasterisation).
  if (mime === 'image/svg+xml' || mime === 'image/gif') {
    let width: number | null = null;
    let height: number | null = null;
    let thumb: Blob | null = null;
    if (mime === 'image/gif') {
      const bmp = await createImageBitmap(file);
      width = bmp.width;
      height = bmp.height;
      const [tw, th] = fit(bmp.width, bmp.height, THUMB_SIDE);
      thumb = await canvasToWebp(bmp, tw, th, 0.8);
      bmp.close();
    }
    return { blob: file, mime, ext, width, height, duration: null, thumb };
  }

  const bmp = await createImageBitmap(file);
  try {
    const [w, h] = fit(bmp.width, bmp.height, MAX_IMAGE_SIDE);
    let blob: Blob = file;
    let outMime = mime;
    let outExt = ext;
    const resized = w !== bmp.width || h !== bmp.height;
    if (resized || CONVERTIBLE.has(mime)) {
      const webp = await canvasToWebp(bmp, w, h, 0.92);
      if (resized || webp.size < file.size) {
        blob = webp;
        outMime = 'image/webp';
        outExt = 'webp';
      }
    }
    const [tw, th] = fit(w, h, THUMB_SIDE);
    const thumb = await canvasToWebp(bmp, tw, th, 0.8);
    return { blob, mime: outMime, ext: outExt, width: w, height: h, duration: null, thumb };
  } finally {
    bmp.close();
  }
}

function loadMedia<T extends HTMLMediaElement>(el: T, url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Lecture du média trop longue')), 15000);
    el.onloadeddata = () => {
      clearTimeout(timer);
      resolve(el);
    };
    el.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Média illisible'));
    };
    el.preload = 'auto';
    el.src = url;
  });
}

async function processVideo(file: File, mime: string, ext: string): Promise<ProcessedFile> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    await loadMedia(video, url);
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
      video.currentTime = Math.min(1, (video.duration || 0) / 2);
    });
    const [tw, th] = fit(video.videoWidth || 1, video.videoHeight || 1, THUMB_SIDE);
    const thumb = await canvasToWebp(video, tw, th, 0.8).catch(() => null);
    return {
      blob: file,
      mime,
      ext,
      width: video.videoWidth || null,
      height: video.videoHeight || null,
      duration: Number.isFinite(video.duration) ? video.duration : null,
      thumb,
    };
  } catch {
    return { blob: file, mime, ext, width: null, height: null, duration: null, thumb: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function processAudio(file: File, mime: string, ext: string): Promise<ProcessedFile> {
  const url = URL.createObjectURL(file);
  try {
    const audio = await loadMedia(document.createElement('audio'), url);
    const duration = Number.isFinite(audio.duration) ? audio.duration : null;
    return { blob: file, mime, ext, width: null, height: null, duration, thumb: null };
  } catch {
    return { blob: file, mime, ext, width: null, height: null, duration: null, thumb: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function processModel(file: File, mime: string, ext: string): Promise<ProcessedFile> {
  // three.js n'est charge que pour les modeles 3D.
  const { modelExt, thumbnailFromFile } = await import('@/features/three/models');
  const me = modelExt(`x.${ext}`);
  const thumb = me ? await thumbnailFromFile(file, me).catch(() => null) : null;
  return { blob: file, mime, ext, width: null, height: null, duration: null, thumb };
}

/** Prepare un fichier avant upload : optimisation, dimensions, duree, miniature. */
export async function processFile(
  file: File,
  kind: AssetKind,
  mime: string,
  ext: string,
): Promise<ProcessedFile> {
  try {
    if (kind === 'image') return await processImage(file, mime, ext);
    if (kind === 'video') return await processVideo(file, mime, ext);
    if (kind === 'audio') return await processAudio(file, mime, ext);
    if (kind === 'model') return await processModel(file, mime, ext);
  } catch (e) {
    console.warn('[assets] traitement impossible, envoi brut', e);
  }
  return { blob: file, mime, ext, width: null, height: null, duration: null, thumb: null };
}
