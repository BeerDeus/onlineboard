import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const SIZES = { md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-5xl', full: 'max-w-6xl' } as const;

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  size = 'md',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  size?: keyof typeof SIZES;
}) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <RD.Content
          className={cn(
            SIZES[size],
            'surface fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col shadow-2xl shadow-black/60',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-ink-700/70 px-6 pt-5 pb-4">
            <div>
              <RD.Title className="font-display text-lg text-gold-300">{title}</RD.Title>
              {description && (
                <RD.Description className="mt-1 text-sm text-ink-400">{description}</RD.Description>
              )}
            </div>
            <RD.Close
              className="rounded-md p-1 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
              aria-label="Fermer"
            >
              <X className="h-5 w-5" />
            </RD.Close>
          </div>
          <div className="overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="flex justify-end gap-2 border-t border-ink-700/70 px-6 py-4">{footer}</div>
          )}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
