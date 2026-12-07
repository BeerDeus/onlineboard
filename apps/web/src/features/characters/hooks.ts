import type { CharacterData, FieldDef, RuleSystem } from '@onlineboard/engine';
import type { Actor, WithId } from '@onlineboard/shared';
import { useCallback } from 'react';
import { toast } from 'sonner';
import { type Audience, PUBLIC } from '@/features/table/api';
import { errorMessage } from '@/lib/errors';
import { useSubscription } from '@/lib/useSubscription';
import {
  rollFromSheet,
  type SheetRollRequest,
  subscribeActor,
  subscribeActors,
  updateActorField,
} from './api';

export function useActors(cid: string, uid: string, isGM: boolean) {
  return useSubscription<WithId<Actor>[]>(`actors:${cid}:${uid}:${isGM}`, (ok, ko) =>
    subscribeActors(cid, uid, isGM, ok, ko),
  );
}

export function useActor(cid: string, aid: string | undefined) {
  return useSubscription<WithId<Actor> | null>(aid ? `actor:${cid}:${aid}` : null, (ok, ko) =>
    subscribeActor(cid, aid!, ok, ko),
  );
}

/** Droits d'edition d'un champ de fiche. */
export function canEditField(
  field: FieldDef,
  actor: Pick<Actor, 'ownerIds'>,
  uid: string,
  isGM: boolean,
): boolean {
  if (isGM) return true;
  return actor.ownerIds.includes(uid) && field.playerEditable && !field.gmOnly;
}

/** Callbacks communs a toutes les fiches affichees (edition ciblee + jets dans le chat). */
export function useSheetActions(
  cid: string,
  system: RuleSystem | null | undefined,
  actor: WithId<Actor> | null | undefined,
  author: { uid: string; name: string; color: string },
  gmIds: string[],
) {
  const onChange = useCallback(
    (fieldId: string, value: unknown) => {
      if (!actor) return;
      updateActorField(cid, actor.id, fieldId, value).catch((e) => toast.error(errorMessage(e)));
    },
    [cid, actor],
  );
  const onRoll = useCallback(
    (req: SheetRollRequest, { secret }: { secret: boolean }) => {
      if (!actor || !system) return;
      const audience: Audience = secret ? { visibleTo: gmIds, whisperNames: ['MJ'] } : PUBLIC;
      rollFromSheet(cid, author, system, actor, req, audience)
        .then((r) =>
          toast.message(`${req.label} : ${r.total}`, {
            description: secret ? 'Jet secret envoyé au MJ' : 'Résultat dans le chat de la table',
          }),
        )
        .catch((e) => toast.error(errorMessage(e)));
    },
    [cid, system, actor, author, gmIds],
  );
  return { onChange, onRoll };
}

export type { CharacterData };
