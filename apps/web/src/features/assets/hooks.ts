import type { Asset, AssetFolder, WithId } from '@onlineboard/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSubscription } from '@/lib/useSubscription';
import { subscribeAssets, subscribeFolders } from './api';

export function useAssets(cid: string) {
  return useSubscription<WithId<Asset>[]>(`assets:${cid}`, (ok, ko) => subscribeAssets(cid, ok, ko));
}

export function useFolders(cid: string) {
  return useSubscription<WithId<AssetFolder>[]>(`folders:${cid}`, (ok, ko) => subscribeFolders(cid, ok, ko));
}

/** Drag & drop de fichiers depuis l'OS sur un element. */
export function useFileDrop(onFiles: (files: File[]) => void, enabled = true) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const cb = useRef(onFiles);
  cb.current = onFiles;

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const bind = useCallback(
    (el: HTMLElement | null) => {
      if (!el || !enabled) return;
      const enter = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      };
      const leave = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      };
      const overFn = (e: DragEvent) => {
        if (hasFiles(e)) e.preventDefault();
      };
      const drop = (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = Array.from(e.dataTransfer?.files ?? []);
        if (files.length) cb.current(files);
      };
      el.addEventListener('dragenter', enter);
      el.addEventListener('dragleave', leave);
      el.addEventListener('dragover', overFn);
      el.addEventListener('drop', drop);
      return () => {
        el.removeEventListener('dragenter', enter);
        el.removeEventListener('dragleave', leave);
        el.removeEventListener('dragover', overFn);
        el.removeEventListener('drop', drop);
      };
    },
    [enabled],
  );

  return { over, bind };
}

/** Attache useFileDrop a la fenetre entiere. */
export function useWindowFileDrop(onFiles: (files: File[]) => void, enabled = true) {
  const { over, bind } = useFileDrop(onFiles, enabled);
  useEffect(() => bind(document.body), [bind]);
  return over;
}
