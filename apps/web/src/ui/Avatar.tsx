import { cn } from '@/lib/cn';
import { hueFrom, initials } from '@/lib/format';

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
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={cn('shrink-0 rounded-full object-cover ring-1 ring-ink-600', className)}
        style={{ ...style, ...(color ? { boxShadow: `0 0 0 2px ${color}` } : {}) }}
      />
    );
  }
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        className,
      )}
      style={{ ...style, background: color ?? `hsl(${hueFrom(name)} 45% 35%)` }}
      role="img"
      aria-label={name}
    >
      {initials(name) || '?'}
    </span>
  );
}
