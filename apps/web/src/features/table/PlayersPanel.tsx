import { ROLE_LABELS } from '@onlineboard/shared';
import { Crosshair } from 'lucide-react';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { forceView } from './api';
import { useTable } from './TableContext';

export function gatherPlayers(cid: string, sceneId: string, cam: { x: number; y: number; scale: number }) {
  return forceView(cid, {
    sceneId,
    x: Math.round(cam.x),
    y: Math.round(cam.y),
    scale: Math.round(cam.scale * 1000) / 1000,
  })
    .then(() => toast.success('Les joueurs ont été recentrés sur ta vue.'))
    .catch((e) => toast.error(errorMessage(e)));
}

export function PlayersPanel() {
  const { cid, isGM, presence, scenes, state, engine, sceneId, realtimeReady } = useTable();
  const { members } = useCampaignContext();
  const online = new Map(presence.map((p) => [p.uid, p]));
  const sceneName = (id: string | null) => scenes.find((s) => s.id === id)?.name;

  return (
    <div className="flex flex-col gap-4 p-4">
      {!realtimeReady && (
        <p className="hatch border border-ochre-400/40 px-3 py-2 text-xs text-ochre-400">
          Canaux temps réel indisponibles : le MJ (propriétaire) doit ouvrir la table une première fois.
        </p>
      )}
      <ul className="flex flex-col">
        {members.map((m) => {
          const p = online.get(m.id);
          return (
            <li key={m.id} className="flex items-center gap-3 border-b border-night-800 py-2.5">
              <span className="relative">
                <Avatar name={m.displayName} src={m.photoURL} color={m.color} size={34} />
                <span
                  className={cn(
                    'absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 border-2 border-night-900 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]',
                    p ? 'bg-verdigris-400' : 'bg-night-600',
                  )}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-vellum-100">{m.displayName}</span>
                <span className="block truncate font-mono text-[10px] text-vellum-400">
                  {ROLE_LABELS[m.role]}
                  {p
                    ? isGM && p.sceneId
                      ? ` · ${sceneName(p.sceneId) ?? 'scène'}`
                      : ' · en ligne'
                    : ' · hors ligne'}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {isGM && sceneId && (
        <Button
          icon={<Crosshair className="h-4 w-4" />}
          disabled={sceneId !== state.activeSceneId}
          title={sceneId !== state.activeSceneId ? 'Montre d’abord cette scène aux joueurs' : undefined}
          onClick={() => engine && gatherPlayers(cid, sceneId, engine.getCamera())}
        >
          Recentrer les joueurs sur ma vue
        </Button>
      )}
    </div>
  );
}
