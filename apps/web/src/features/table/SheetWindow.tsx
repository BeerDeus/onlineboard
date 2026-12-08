import type { RuleSystem } from '@onlineboard/engine';
import { type Actor, GM_ROLES, type WithId } from '@onlineboard/shared';
import { GripHorizontal, X } from 'lucide-react';
import { type PointerEvent, useMemo, useRef, useState } from 'react';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { CharacterSheet } from '@/features/characters/CharacterSheet';
import { canEditField, useSheetActions } from '@/features/characters/hooks';
import { InventoryPanel } from '@/features/items/InventoryPanel';

/** Fiche flottante et deplacable au-dessus du plateau. */
export function SheetWindow({
  actor,
  system,
  index,
  onClose,
  onFocus,
  z,
}: {
  actor: WithId<Actor>;
  system: RuleSystem;
  index: number;
  onClose: () => void;
  onFocus: () => void;
  z: number;
}) {
  const { me, isGM, members, campaign } = useCampaignContext();
  const gmIds = useMemo(() => members.filter((m) => GM_ROLES.includes(m.role)).map((m) => m.id), [members]);
  const { onChange, onRoll } = useSheetActions(
    campaign.id,
    system,
    actor,
    { uid: me.id, name: me.displayName, color: me.color },
    gmIds,
  );
  const [pos, setPos] = useState({ x: 24 + index * 36, y: 24 + index * 36 });
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const canEdit = isGM || actor.ownerIds.includes(me.id);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    onFocus();
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setPos({ x: Math.max(0, e.clientX - drag.current.dx), y: Math.max(0, e.clientY - drag.current.dy) });
  };

  return (
    <div
      className="panel panel-ornate absolute flex max-h-[calc(100%-2rem)] w-[min(30rem,calc(100%-2rem))] flex-col [--cut:16px] [--fill:rgb(15_22_20/0.97)]"
      style={{ left: pos.x, top: pos.y, zIndex: z }}
      onPointerDown={onFocus}
    >
      <div
        className="flex cursor-grab items-center gap-2 px-4 py-2 active:cursor-grabbing"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <GripHorizontal className="h-4 w-4 text-vellum-400" />
        <span className="label-mono flex-1 truncate">Fiche — {actor.name}</span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="p-1 text-vellum-400 hover:text-wax-400"
          aria-label="Fermer la fiche"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="rule-double mx-4" />
      <div className="overflow-y-auto px-5 py-4">
        <CharacterSheet
          system={system}
          name={actor.name}
          portraitUrl={actor.portraitUrl}
          data={actor.data as never}
          isGM={isGM}
          compact
          canEdit={(f) => canEditField(f, actor, me.id, isGM)}
          onChange={canEdit ? onChange : undefined}
          onRoll={onRoll}
          extraTabs={[
            {
              id: 'bag',
              title: 'Sac',
              content: (
                <InventoryPanel
                  cid={campaign.id}
                  actor={actor}
                  canEdit={canEdit}
                  isGM={isGM}
                  onRoll={onRoll}
                  compact
                />
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
