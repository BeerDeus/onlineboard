import type { Countdown } from './useCountdown';

function Unit({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex min-w-16 flex-col items-center rounded-lg border border-ink-700 bg-ink-950/60 px-3 py-2">
      <span className="font-display text-3xl text-gold-300 tabular-nums">
        {String(value).padStart(2, '0')}
      </span>
      <span className="text-[10px] tracking-widest text-ink-400 uppercase">{label}</span>
    </div>
  );
}

export function CountdownDisplay({ cd }: { cd: Countdown }) {
  return (
    <div className="flex gap-2">
      {cd.days > 0 && <Unit value={cd.days} label="jours" />}
      <Unit value={cd.hours} label="heures" />
      <Unit value={cd.minutes} label="min" />
      <Unit value={cd.seconds} label="sec" />
    </div>
  );
}
