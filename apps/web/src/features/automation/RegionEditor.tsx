import type { TriggerDoc, WithId } from '@onlineboard/shared';
import { Pencil, Plus, SquareDashed, Trash2, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTable } from '@/features/table/TableContext';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Field';
import { deleteRegion, deleteTrigger, setTriggerEnabled, type TriggerDraft, updateRegion } from './api';
import { describeTrigger } from './describe';
import { useTriggers } from './hooks';
import { TriggerEditor } from './TriggerEditor';

const COLORS = ['#dc4f2f', '#e2b65c', '#5cc0a8', '#8ea6e6', '#9a7bd0', '#ebe2cd'];
const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)));

/** Panneau flottant de l'outil Regions & pieges (MJ). */
export function RegionEditor() {
  const { cid, uid, tool, setTool, sceneId, regions, selectedRegion, setSelectedRegion } = useTable();
  const triggers = useTriggers(cid) ?? [];
  const [editing, setEditing] = useState<WithId<TriggerDoc> | null>(null);
  const [creating, setCreating] = useState<Partial<TriggerDraft> | null>(null);
  const r = regions.find((x) => x.id === selectedRegion);
  const [name, setName] = useState('');
  useEffect(() => setName(r?.name ?? ''), [r?.name]);
  if (tool !== 'regions' || !sceneId) return null;
  const mine = r ? triggers.filter((t) => t.event.regionId === r.id) : [];

  return (
    <section
      className="panel absolute top-3 left-3 z-20 flex w-72 flex-col gap-3 p-3 [--cut:12px] [--fill:var(--color-night-900)]"
      aria-label="Édition des régions"
    >
      <div className="flex items-center justify-between">
        <p className="label-mono flex items-center gap-1.5 text-wax-400">
          <SquareDashed className="h-3.5 w-3.5" /> Régions & pièges
        </p>
        <button
          type="button"
          onClick={() => setTool('select')}
          className="p-1 text-vellum-400 hover:text-vellum-50"
          aria-label="Fermer l’outil"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="text-[11px] leading-snug text-vellum-400">
        Glisse pour tracer une zone, clique dedans pour la régler. Invisible des joueurs ; ses déclencheurs
        s’exécutent dans ton navigateur pendant la partie.
      </p>
      {r ? (
        <div className="flex flex-col gap-2 border-t border-night-700 pt-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== r.name && run(updateRegion(cid, sceneId, r.id, { name }))}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-label="Nom de la région"
            className="h-8 text-sm"
            maxLength={80}
          />
          <div className="flex gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => run(updateRegion(cid, sceneId, r.id, { color: c }))}
                aria-label={`Couleur ${c}`}
                aria-pressed={r.color === c}
                className={cn('h-5 w-5', r.color === c && 'outline-2 outline-offset-1 outline-vellum-50')}
                style={{ background: c }}
              />
            ))}
          </div>
          <p className="label-mono mt-1 text-[10px]">Déclencheurs</p>
          {mine.length === 0 && <p className="text-xs text-vellum-400">Aucun pour l’instant.</p>}
          <ul className="flex flex-col gap-1">
            {mine.map((t) => (
              <li key={t.id} className="cut-sm flex items-start gap-2 bg-night-800/70 px-2 py-1.5">
                <input
                  type="checkbox"
                  checked={t.enabled}
                  onChange={(e) => run(setTriggerEnabled(cid, t.id, e.target.checked))}
                  aria-label={`Activer ${t.name}`}
                  className="mt-1 accent-wax-500"
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'truncate text-sm',
                      t.enabled ? 'text-vellum-100' : 'text-vellum-400 line-through',
                    )}
                  >
                    {t.name}
                  </p>
                  <p className="text-[11px] leading-snug text-vellum-400">{describeTrigger(t)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(t)}
                  aria-label={`Modifier ${t.name}`}
                  className="p-0.5 text-vellum-400 hover:text-vellum-50"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => run(deleteTrigger(cid, t.id))}
                  aria-label={`Supprimer ${t.name}`}
                  className="p-0.5 text-vellum-400 hover:text-crimson-500"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              icon={<Zap className="h-3.5 w-3.5" />}
              onClick={() =>
                setCreating({
                  name: `Piège — ${r.name}`,
                  event: { type: 'enter', regionId: r.id, sceneId, wallId: null },
                  condition: { who: 'pc', name: '', once: true, chance: 100 },
                  actions: [
                    { type: 'chat', text: 'Un déclic sec sous les pieds de {jeton}…', secret: false },
                    { type: 'damage', formula: '2d6', label: 'Piège' },
                  ],
                })
              }
            >
              Piège
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() =>
                setCreating({
                  name: r.name,
                  event: { type: 'enter', regionId: r.id, sceneId, wallId: null },
                })
              }
            >
              Déclencheur
            </Button>
          </div>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={() => {
              run(deleteRegion(cid, sceneId, r.id));
              setSelectedRegion(null);
            }}
          >
            Supprimer la région
          </Button>
        </div>
      ) : (
        <p className="font-mono text-[10px] text-vellum-400">{regions.length} région(s) sur cette scène</p>
      )}
      <TriggerEditor
        cid={cid}
        uid={uid}
        open={!!editing || !!creating}
        onOpenChange={(o) => {
          if (!o) {
            setEditing(null);
            setCreating(null);
          }
        }}
        trigger={editing}
        initial={creating ?? undefined}
      />
    </section>
  );
}
