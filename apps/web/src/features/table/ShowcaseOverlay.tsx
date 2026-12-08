import type { Showcase } from '@onlineboard/shared';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { clearShowcase } from '@/features/journal/api';
import { RichText } from '@/features/journal/RichText';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';

/**
 * Document montre en plein ecran par le MJ. Chaque joueur le ferme localement ;
 * le MJ peut le retirer pour tout le monde.
 */
export function ShowcaseOverlay({
  cid,
  showcase,
  isGM,
}: {
  cid: string;
  showcase: Showcase | null | undefined;
  isGM: boolean;
}) {
  const [dismissed, setDismissed] = useState<number | null>(null);
  const first = useRef(true);
  // A l'ouverture de la table, on n'affiche pas un vieux document (> 2 min)
  useEffect(() => {
    if (!first.current || !showcase) return;
    first.current = false;
    if (Date.now() - showcase.nonce > 120000) setDismissed(showcase.nonce);
  }, [showcase]);
  useEffect(() => {
    if (!showcase || dismissed === showcase.nonce) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDismissed(showcase.nonce);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showcase, dismissed]);

  if (!showcase || dismissed === showcase.nonce) return null;
  return (
    <div
      role="dialog"
      aria-label={showcase.title}
      className="absolute inset-0 z-50 flex items-center justify-center bg-night-950/85 p-4 backdrop-blur-[3px] sm:p-10"
    >
      <div className="panel panel-ornate animate-rise flex max-h-full w-full max-w-4xl flex-col [--cut:24px] [--fill:var(--color-night-900)]">
        <div className="flex items-start justify-between gap-4 px-7 pt-6 pb-4">
          <div>
            <p className="label-mono text-wax-400">{isGM ? 'Montré aux joueurs' : 'Le MJ vous montre'}</p>
            <h2 className="mt-1 text-3xl text-vellum-50">{showcase.title}</h2>
          </div>
          <button
            type="button"
            onClick={() => setDismissed(showcase.nonce)}
            className="p-1 text-vellum-400 hover:text-wax-400"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="rule-double mx-7" />
        <div className="flex flex-col gap-5 overflow-y-auto px-7 py-6">
          {showcase.imageUrl && (
            <img src={showcase.imageUrl} alt="" className="max-h-[60vh] w-full object-contain" />
          )}
          {showcase.text && <RichText source={showcase.text} />}
        </div>
        {isGM && (
          <div className="flex justify-end gap-2 px-7 pb-6">
            <Button
              variant="outline"
              onClick={() => clearShowcase(cid).catch((e) => toast.error(errorMessage(e)))}
            >
              Retirer pour tout le monde
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
