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
        <RD.Overlay className="fixed inset-0 z-50 bg-night-950/80 backdrop-blur-[2px]" />
        <RD.Content
          className={cn(
            SIZES[size],
            'panel panel-ornate animate-rise fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col [--cut:22px] [--fill:var(--color-night-900)]',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 px-7 pt-6 pb-4">
            <div className="min-w-0">
              <RD.Title className="truncate font-display text-2xl text-vellum-50">{title}</RD.Title>
              {description && (
                <RD.Description className="mt-1 text-sm text-vellum-400">{description}</RD.Description>
              )}
            </div>
            <RD.Close className="p-1 text-vellum-400 hover:text-wax-400" aria-label="Fermer">
              <X className="h-5 w-5" />
            </RD.Close>
          </div>
          <div className="rule-double mx-7" />
          <div className="overflow-y-auto px-7 py-6">{children}</div>
          {footer && <div className="flex justify-end gap-2 px-7 pb-6">{footer}</div>}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
