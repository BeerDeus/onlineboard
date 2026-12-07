import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';
import { cn } from '@/lib/cn';

// Champs "papier" : fond leger, filet inferieur qui s'embrase au focus.
const base =
  'w-full bg-night-950/50 px-3 text-[15px] text-vellum-50 placeholder:text-vellum-400/60 border-0 shadow-[inset_0_-1px_0_var(--color-night-600)] transition-shadow focus:outline-none focus:shadow-[inset_0_-2px_0_var(--color-wax-400)] focus:bg-night-950/80 disabled:opacity-60';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(base, 'h-11', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(base, 'min-h-28 resize-y py-2.5 leading-relaxed', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(base, 'h-11 cursor-pointer [&>option]:bg-night-900', className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="label-mono">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-xs text-crimson-500">{error}</p>
      ) : hint ? (
        <p className="text-xs text-vellum-400">{hint}</p>
      ) : null}
    </div>
  );
}
