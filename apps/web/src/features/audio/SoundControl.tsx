import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useSound } from './SoundContext';

/** Reglage local du son (barre superieure) + deblocage de la lecture automatique. */
export function SoundControl() {
  const { mix, setMix, blocked, unlock, channels } = useSound();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  if (blocked && channels.length > 0) {
    return (
      <button
        type="button"
        onClick={unlock}
        className="cut-sm flex animate-pulse items-center gap-1.5 bg-wax-500 px-2.5 py-1 text-xs text-vellum-50 hover:bg-wax-400"
      >
        <Volume2 className="h-3.5 w-3.5" /> Activer le son
      </button>
    );
  }
  const Icon = mix.muted || mix.master === 0 ? VolumeX : mix.master < 0.5 ? Volume1 : Volume2;
  const row = (key: 'master' | 'music' | 'sfx', label: string) => (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between font-mono text-[10px] text-vellum-400 uppercase">
        {label} <span>{Math.round(mix[key] * 100)} %</span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={mix[key]}
        onChange={(e) => setMix({ ...mix, [key]: Number(e.target.value) })}
        className="accent-wax-500"
      />
    </label>
  );
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Réglages du son"
        aria-expanded={open}
        className={cn(
          'relative p-1.5 hover:text-vellum-50',
          mix.muted ? 'text-vellum-400' : 'text-vellum-300',
        )}
      >
        <Icon className="h-5 w-5" />
        {channels.some((c) => c.playing) && !mix.muted && (
          <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-ochre-400" />
        )}
      </button>
      {open && (
        <section
          aria-label="Volume local"
          className="panel absolute top-10 right-0 z-50 flex w-56 flex-col gap-3 p-3 [--cut:10px] [--fill:var(--color-night-900)]"
        >
          <p className="label-mono text-wax-400">Mon volume</p>
          {row('master', 'Général')}
          {row('music', 'Musique & ambiances')}
          {row('sfx', 'Effets')}
          <label className="flex items-center gap-2 text-sm text-vellum-200">
            <input
              type="checkbox"
              checked={mix.muted}
              onChange={(e) => setMix({ ...mix, muted: e.target.checked })}
              className="accent-wax-500"
            />
            Couper le son
          </label>
          <p className="text-[11px] text-vellum-400">Réglage propre à cet appareil.</p>
        </section>
      )}
    </div>
  );
}
