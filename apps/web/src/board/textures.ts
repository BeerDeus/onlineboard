import { Texture } from 'pixi.js';

const cache = new Map<string, Promise<Texture>>();

/**
 * Charge une image distante en texture (avec CORS, pour que WebGL l'accepte).
 * Les URL Firebase Storage n'ont pas d'extension : on passe par un <img> plutot que par Assets.
 */
export function loadTexture(url: string): Promise<Texture> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise<Texture>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => resolve(Texture.from(img));
      img.onerror = () => {
        cache.delete(url);
        reject(new Error(`Image illisible : ${url}`));
      };
      img.src = url;
    });
    cache.set(url, p);
  }
  return p;
}

/** Video de fond (cartes animees) : boucle, muette, lecture automatique. */
export function loadVideoTexture(url: string): { texture: Texture; video: HTMLVideoElement } {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.autoplay = true;
  video.src = url;
  void video.play().catch(() => {});
  return { texture: Texture.from(video), video };
}
