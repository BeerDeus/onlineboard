import { type RuleSystem, systemFromTemplate, type TemplateId } from '@onlineboard/engine';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const systemRef = (cid: string) => doc(db, 'campaigns', cid, 'system', 'main');

export function subscribeSystem(
  cid: string,
  cb: (s: RuleSystem | null) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    systemRef(cid),
    (snap) => {
      if (!snap.exists()) return cb(null);
      const { updatedAt: _u, ...rest } = snap.data() as RuleSystem & { updatedAt: unknown };
      cb(rest as RuleSystem);
    },
    onError,
  );
}

/** Firestore refuse `undefined` : on nettoie l'objet avant ecriture. */
function clean<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function saveSystem(cid: string, system: RuleSystem): Promise<void> {
  return setDoc(systemRef(cid), { ...clean(system), updatedAt: serverTimestamp() });
}

export function initSystemFromTemplate(cid: string, template: TemplateId): Promise<void> {
  return saveSystem(cid, systemFromTemplate(template));
}
