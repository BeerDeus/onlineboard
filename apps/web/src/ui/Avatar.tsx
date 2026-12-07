import { cn } from '@/lib/cn';
import { hueFrom, initials } from '@/lib/format';

/** Avatar hexagonal (comme un de), liseré a la couleur du membre. */
export function Avatar({
  name,
  src,
  color,
  size = 32,
  className,
}: {
  name: string;
  src?: string | null;
  color?: string;
  size?: number;
  className?: string;
}) {
  const ring = color ?? 'var(--color-night-600)';
  return (
    <span
      role="img"
      aria-label={name}
      className={cn('hex inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size, background: ring }}
    >
      <span
        className="hex flex items-center justify-center overflow-hidden font-display font-semibold text-vellum-50"
        style={{
          width: size - 4,
          height: size - 4,
          fontSize: size * 0.36,
          background: src ? undefined : `hsl(${hueFrom(name)} 28% 24%)`,
        }}
      >
        {src ? (
          <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : (
          initials(name) || '?'
        )}
      </span>
    </span>
  );
}
