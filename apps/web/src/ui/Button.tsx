import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const VARIANTS: Record<Variant, string> = {
  // Cire a cacheter : aplat vermillon, ombre interne "pressee"
  primary:
    'cut-sm bg-wax-500 text-vellum-50 font-semibold shadow-[inset_0_-3px_0_rgb(0_0_0/0.28),inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-wax-400 active:translate-y-px active:shadow-[inset_0_-1px_0_rgb(0_0_0/0.28)]',
  secondary:
    'cut-sm bg-night-800 text-vellum-100 shadow-[inset_0_0_0_1px_var(--color-night-600)] hover:bg-night-700 hover:shadow-[inset_0_0_0_1px_var(--color-vellum-400)]',
  outline:
    'cut-sm text-vellum-100 shadow-[inset_0_0_0_1px_var(--color-vellum-400)] hover:bg-vellum-100/5 hover:shadow-[inset_0_0_0_1px_var(--color-vellum-100)]',
  ghost: 'text-vellum-300 hover:text-vellum-50 hover:bg-night-800/80',
  danger:
    'cut-sm text-crimson-500 shadow-[inset_0_0_0_1px_rgb(224_71_95/0.5)] hatch hover:bg-crimson-500/10 hover:shadow-[inset_0_0_0_1px_var(--color-crimson-500)]',
};
const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-[15px] gap-2.5',
  icon: 'h-9 w-9 justify-center',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center tracking-[0.01em] transition-[background-color,box-shadow,color,transform] duration-150 select-none disabled:cursor-not-allowed disabled:opacity-45',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner className="h-4 w-4" /> : icon}
      {children}
    </button>
  );
}
