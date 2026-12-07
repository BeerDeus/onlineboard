import { ASSET_MAX_BYTES, detectAsset, fileExtension } from '@onlineboard/shared';
import type { UploadTask } from 'firebase/storage';
import { nanoid } from 'nanoid';
import { create } from 'zustand';
import { formatBytes } from '@/lib/bytes';
import { errorMessage } from '@/lib/errors';
import { uploadAsset } from './api';

export type UploadStatus =
  | 'queued'
  | 'processing'
  | 'uploading'
  | 'finalizing'
  | 'done'
  | 'error'
  | 'canceled';

export interface UploadItem {
  id: string;
  cid: string;
  name: string;
  size: number;
  status: UploadStatus;
  progress: number;
  error?: string;
}

interface Job {
  item: UploadItem;
  file: File;
  uid: string;
  folderId: string | null;
}

interface UploadState {
  items: UploadItem[];
  enqueue: (args: {
    cid: string;
    uid: string;
    files: File[];
    folderId: string | null;
    remainingQuota: number;
  }) => {
    accepted: number;
    rejected: string[];
  };
  cancel: (id: string) => void;
  clearFinished: () => void;
}

const CONCURRENCY = 3;
const queue: Job[] = [];
const tasks = new Map<string, UploadTask>();
let running = 0;

export const useUploads = create<UploadState>((set, get) => {
  const patch = (id: string, p: Partial<UploadItem>) =>
    set((s) => ({ items: s.items.map((it) => (it.id === id ? { ...it, ...p } : it)) }));

  const pump = () => {
    while (running < CONCURRENCY && queue.length) {
      const job = queue.shift()!;
      const current = get().items.find((i) => i.id === job.item.id);
      if (!current || current.status === 'canceled') continue;
      running++;
      const detected = detectAsset(job.file.name)!;
      uploadAsset({
        cid: job.item.cid,
        uid: job.uid,
        file: job.file,
        kind: detected.kind,
        mime: detected.mime,
        ext: fileExtension(job.file.name),
        folderId: job.folderId,
        onPhase: (phase) => patch(job.item.id, { status: phase }),
        onProgress: (progress) => patch(job.item.id, { progress }),
        onTask: (task) => tasks.set(job.item.id, task),
      })
        .then(() => patch(job.item.id, { status: 'done', progress: 1 }))
        .catch((e) => {
          const canceled = (e as { code?: string }).code === 'storage/canceled';
          patch(job.item.id, canceled ? { status: 'canceled' } : { status: 'error', error: errorMessage(e) });
        })
        .finally(() => {
          tasks.delete(job.item.id);
          running--;
          pump();
        });
    }
  };

  return {
    items: [],
    enqueue: ({ cid, uid, files, folderId, remainingQuota }) => {
      const rejected: string[] = [];
      const jobs: Job[] = [];
      let budget = remainingQuota;
      for (const file of files) {
        const detected = detectAsset(file.name);
        if (!detected) {
          rejected.push(`${file.name} : format non pris en charge`);
          continue;
        }
        if (file.size > ASSET_MAX_BYTES[detected.kind]) {
          rejected.push(`${file.name} : trop lourd (max ${formatBytes(ASSET_MAX_BYTES[detected.kind])})`);
          continue;
        }
        if (file.size > budget) {
          rejected.push(`${file.name} : quota de stockage de la campagne atteint`);
          continue;
        }
        budget -= file.size;
        jobs.push({
          file,
          uid,
          folderId,
          item: { id: nanoid(), cid, name: file.name, size: file.size, status: 'queued', progress: 0 },
        });
      }
      set((s) => ({ items: [...s.items, ...jobs.map((j) => j.item)] }));
      queue.push(...jobs);
      pump();
      return { accepted: jobs.length, rejected };
    },
    cancel: (id) => {
      const task = tasks.get(id);
      if (task) task.cancel();
      else patch(id, { status: 'canceled' });
    },
    clearFinished: () =>
      set((s) => ({ items: s.items.filter((i) => !['done', 'error', 'canceled'].includes(i.status)) })),
  };
});

export const isActive = (s: UploadStatus) =>
  s === 'queued' || s === 'processing' || s === 'uploading' || s === 'finalizing';
