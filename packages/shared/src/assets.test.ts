import { describe, expect, it } from 'vitest';
import { detectAsset, fileExtension } from './assets';

describe('detectAsset', () => {
  it('reconnait les extensions courantes', () => {
    expect(detectAsset('Carte.PNG')).toEqual({ kind: 'image', mime: 'image/png' });
    expect(detectAsset('dragon.glb')).toEqual({ kind: 'model', mime: 'model/gltf-binary' });
    expect(detectAsset('taverne.ogg')?.kind).toBe('audio');
    expect(detectAsset('regles.pdf')?.kind).toBe('document');
  });
  it('refuse les extensions inconnues', () => {
    expect(detectAsset('virus.exe')).toBeNull();
    expect(detectAsset('sans-extension')).toBeNull();
  });
  it('fileExtension', () => {
    expect(fileExtension('a.b.C')).toBe('c');
    expect(fileExtension('x')).toBe('');
  });
});
