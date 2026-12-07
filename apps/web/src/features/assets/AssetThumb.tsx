import { type Asset, fileExtension } from '@onlineboard/shared';
import { Box, FileText, Film, Image as ImageIcon, Music } from 'lucide-react';
import { useState } from 'react';
import { formatDuration } from '@/lib/bytes';
import { cn } from '@/lib/cn';

const ICONS = { image: ImageIcon, video: Film, audio: Music, model: Box, document: FileText } as const;

export function AssetThumb({ asset, className }: { asset: Asset; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = asset.thumbUrl ?? (asset.mime === 'image/svg+xml' ? asset.url : null);
  const Icon = ICONS[asset.kind];
  return (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden bg-[repeating-conic-gradient(#1a1714_0_25%,#13110f_0_50%)] bg-[length:16px_16px]',
        className,
      )}
    >
      {src && !broken ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setBroken(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-1 text-ink-400">
          <Icon className="h-8 w-8" />
          <span className="font-mono text-[10px] uppercase">{fileExtension(asset.storagePath)}</span>
        </div>
      )}
      {asset.duration !== null && (
        <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 font-mono text-[10px] text-ink-100">
          {formatDuration(asset.duration)}
        </span>
      )}
    </div>
  );
}

export function AssetKindIcon({ kind, className }: { kind: Asset['kind']; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon className={className} />;
}
