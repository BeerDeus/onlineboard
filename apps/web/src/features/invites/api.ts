import {
  INVITE_CODE_ALPHABET,
  type InvitableRole,
  type Invite,
  LIMITS,
  type WithId,
} from '@onlineboard/shared';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { customAlphabet } from 'nanoid';
import { db } from '@/lib/firebase';

const newCode = customAlphabet(INVITE_CODE_ALPHABET, LIMITS.inviteCodeLength);
const inviteRef = (cid: string, code: string) => doc(db, 'campaigns', cid, 'invites', code);

export function inviteUrl(cid: string, code: string): string {
  return `${window.location.origin}/join/${cid}/${code}`;
}

/** Extrait {cid, code} d'un lien d'invitation colle par l'utilisateur. */
export function parseInviteLink(text: string): { cid: string; code: string } | null {
  const m = text.trim().match(/join\/([A-Za-z0-9]+)\/([a-z0-9]+)/);
  return m ? { cid: m[1]!, code: m[2]! } : null;
}

export interface NewInviteInput {
  role: InvitableRole;
  label: string;
  maxUses: number;
  expiresInDays: number | null;
}

export async function createInvite(
  cid: string,
  campaignName: string,
  uid: string,
  input: NewInviteInput,
): Promise<string> {
  const code = newCode();
  await setDoc(inviteRef(cid, code), {
    campaignId: cid,
    campaignName,
    role: input.role,
    label: input.label.trim(),
    maxUses: input.maxUses,
    uses: 0,
    expiresAt: input.expiresInDays ? Timestamp.fromMillis(Date.now() + input.expiresInDays * 86400000) : null,
    active: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
  return code;
}

export function subscribeInvites(
  cid: string,
  onData: (list: WithId<Invite>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    collection(db, 'campaigns', cid, 'invites'),
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data({ serverTimestamps: 'estimate' }) as Invite),
      }));
      list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(list);
    },
    onError,
  );
}

export async function getInvite(cid: string, code: string): Promise<Invite | null> {
  const snap = await getDoc(inviteRef(cid, code));
  return snap.exists() ? (snap.data() as Invite) : null;
}

export const setInviteActive = (cid: string, code: string, active: boolean) =>
  updateDoc(inviteRef(cid, code), { active });

export const deleteInvite = (cid: string, code: string) => deleteDoc(inviteRef(cid, code));

export type InviteState = 'ok' | 'inactive' | 'expired' | 'exhausted';
export function inviteState(inv: Invite): InviteState {
  if (!inv.active) return 'inactive';
  if (inv.expiresAt && inv.expiresAt.toMillis() < Date.now()) return 'expired';
  if (inv.maxUses > 0 && inv.uses >= inv.maxUses) return 'exhausted';
  return 'ok';
}
