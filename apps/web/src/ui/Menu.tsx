import * as DM from '@radix-ui/react-dropdown-menu';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export const Menu = DM.Root;
export const MenuTrigger = DM.Trigger;

export function MenuContent({ children, align = 'end' }: { children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <DM.Portal>
      <DM.Content
        align={align}
        sideOffset={6}
        className="panel z-50 min-w-52 p-1.5 [--cut:10px] [--edge:var(--color-night-600)] [--fill:var(--color-night-900)]"
      >
        {children}
      </DM.Content>
    </DM.Portal>
  );
}

export function MenuItem({
  children,
  onSelect,
  icon,
  danger,
  disabled,
}: {
  children: ReactNode;
  onSelect?: () => void;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <DM.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer items-center gap-2.5 px-2.5 py-2 text-sm outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-35',
        'data-[highlighted]:shadow-[inset_2px_0_0_var(--color-wax-400)]',
        danger
          ? 'text-crimson-500 data-[highlighted]:bg-crimson-500/10'
          : 'text-vellum-100 data-[highlighted]:bg-night-800',
      )}
    >
      {icon && <span className="text-vellum-400 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      {children}
    </DM.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DM.Label className="px-2.5 pt-2 pb-1.5 text-xs text-vellum-400">{children}</DM.Label>;
}

export function MenuSeparator() {
  return <DM.Separator className="my-1.5 h-px bg-night-700" />;
}
