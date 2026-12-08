import type {
  Campaign,
  CampaignStatus,
  Invite,
  Member,
  Role,
  SystemTemplate,
  WithId,
} from '@onlineboard/shared';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { purgeLibrary } from '@/features/assets/api';
import type { SessionUser } from '@/features/auth/store';
import { purgeItems } from '@/features/items/api';
import { purgeJournal } from '@/features/journal/api';
import { purgeScenario } from '@/features/scenario/api';
import { purgeTable } from '@/features/table/api';
import { writeRealtimeKey } from '@/features/table/realtime';
import { purgeTools } from '@/features/tools/api';
import { db } from '@/lib/firebase';

export const MEMBER_COLORS = [
  '#e9b949',
  '#8f8cf2',
  '#7cc08a',
  '#d9573b',
  '#5fb3d9',
  '#d97ab5',
  '#c9a36b',
  '#9fd36b',
  '#e58f4a',
  '#6b8fd9',
];

const campaignsCol = () => collection(db, 'campaigns');
const campaignRef = (cid: string) => doc(db, 'campaigns', cid);
const membersCol = (cid: string) => collection(db, 'campaigns', cid, 'members');
const memberRef = (cid: string, uid: string) => doc(db, 'campaigns', cid, 'members', uid);

const withId = <T>(id: string, data: unknown) => ({ id, ...(data as T) }) as WithId<T>;
const playerDelta = (role: Role) => (role === 'player' ? 1 : 0);

// ---------- Lecture temps reel ----------

export function subscribeMyCampaigns(
  uid: string,
  onData: (list: WithId<Campaign>[]) => void,
  onError: (e: Error) => void,
) {
  const q = query(campaignsCol(), where('memberIds', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => withId<Campaign>(d.id, d.data({ serverTimestamps: 'estimate' })));
      list.sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
      onData(list);
    },
    onError,
  );
}

export function subscribeCampaign(
  cid: string,
  onData: (c: WithId<Campaign> | null) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    campaignRef(cid),
    (snap) =>
      onData(snap.exists() ? withId<Campaign>(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    onError,
  );
}

export function subscribeMembers(
  cid: string,
  onData: (list: WithId<Member>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    membersCol(cid),
    (snap) => {
      const order: Record<Role, number> = { gm: 0, cogm: 1, player: 2, spectator: 3 };
      const list = snap.docs.map((d) => withId<Member>(d.id, d.data({ serverTimestamps: 'estimate' })));
      list.sort((a, b) => order[a.role] - order[b.role] || a.displayName.localeCompare(b.displayName));
      onData(list);
    },
    onError,
  );
}

// ---------- Ecritures ----------

export interface NewCampaignInput {
  name: string;
  description: string;
  maxPlayers: number;
  template: SystemTemplate;
}

export async function createCampaign(user: SessionUser, input: NewCampaignInput): Promise<string> {
  const ref = doc(campaignsCol());
  const batch = writeBatch(db);
  batch.set(ref, {
    name: input.name.trim(),
    description: input.description.trim(),
    coverUrl: null,
    ownerId: user.uid,
    memberIds: [user.uid],
    maxPlayers: input.maxPlayers,
    playerCount: 0,
    status: 'prep' satisfies CampaignStatus,
    session: { title: '', scheduledAt: null, startedAt: null },
    system: { template: input.template },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(memberRef(ref.id, user.uid), {
    role: 'gm' satisfies Role,
    displayName: user.displayName,
    photoURL: user.photoURL,
    color: MEMBER_COLORS[0],
    inviteCode: null,
    joinedAt: serverTimestamp(),
  });
  await batch.commit();
  // Canaux temps reel de la table (non bloquant : recree a l'ouverture de la table si besoin)
  await writeRealtimeKey(ref.id, user.uid).catch((e) => console.warn('[realtime] cle non creee', e));
  return ref.id;
}

export type CampaignSettingsPatch = Partial<
  Pick<Campaign, 'name' | 'description' | 'coverUrl' | 'maxPlayers' | 'status' | 'session' | 'system'>
>;

export async function updateCampaign(cid: string, patch: CampaignSettingsPatch): Promise<void> {
  const batch = writeBatch(db);
  batch.update(campaignRef(cid), { ...patch, updatedAt: serverTimestamp() });
  await batch.commit();
}

// ---------- Sessions de jeu ----------

export async function scheduleSession(cid: string, title: string, at: Date | null): Promise<void> {
  await updateCampaign(cid, {
    session: { title: title.trim(), scheduledAt: at ? Timestamp.fromDate(at) : null, startedAt: null },
  });
}

/** Le MJ ouvre la table : les joueurs en salle d'attente entrent automatiquement. */
export async function startSession(cid: string, current: Campaign['session']): Promise<void> {
  const batch = writeBatch(db);
  batch.update(campaignRef(cid), {
    status: 'live' satisfies CampaignStatus,
    session: { title: current.title, scheduledAt: current.scheduledAt, startedAt: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

/** Fin de session : table refermee, planification remise a zero. */
export async function endSession(cid: string): Promise<void> {
  await updateCampaign(cid, { status: 'prep', session: { title: '', scheduledAt: null, startedAt: null } });
}

/** Supprime la campagne, ses fichiers et ses sous-collections connues. */
/** Fiches (et leurs notes privees), systeme de regles, combat. */
async function purgeCollections(cid: string): Promise<void> {
  const actors = await getDocs(collection(db, 'campaigns', cid, 'actors'));
  for (const a of actors.docs) {
    const priv = await getDocs(collection(a.ref, 'private'));
    for (const p of priv.docs) await deleteDoc(p.ref);
    await deleteDoc(a.ref);
  }
  for (const name of ['system', 'combat', 'sound', 'playlists', 'triggers', 'scripts', 'sessions']) {
    const snap = await getDocs(collection(db, 'campaigns', cid, name));
    for (const d of snap.docs) await deleteDoc(d.ref);
  }
}

export async function deleteCampaign(cid: string): Promise<void> {
  // La bibliotheque d'abord : il faut encore etre MJ (membre) pour la purger.
  await purgeLibrary(cid);
  await purgeTable(cid);
  await purgeJournal(cid);
  await purgeTools(cid);
  await purgeScenario(cid);
  await purgeItems(cid);
  await purgeCollections(cid);
  const [members, invites] = await Promise.all([
    getDocs(membersCol(cid)),
    getDocs(collection(db, 'campaigns', cid, 'invites')),
  ]);
  const batch = writeBatch(db);
  for (const d of invites.docs) batch.delete(d.ref);
  for (const d of members.docs) batch.delete(d.ref);
  batch.delete(campaignRef(cid));
  await batch.commit();
}

export async function getMyMembership(cid: string, uid: string): Promise<Member | null> {
  try {
    const snap = await getDoc(memberRef(cid, uid));
    return snap.exists() ? (snap.data() as Member) : null;
  } catch {
    return null;
  }
}

export async function joinCampaign(
  cid: string,
  code: string,
  invite: Invite,
  user: SessionUser,
  colorIndex: number,
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(memberRef(cid, user.uid), {
    role: invite.role,
    displayName: user.displayName,
    photoURL: user.photoURL,
    color: MEMBER_COLORS[colorIndex % MEMBER_COLORS.length],
    inviteCode: code,
    joinedAt: serverTimestamp(),
  });
  batch.update(campaignRef(cid), {
    memberIds: arrayUnion(user.uid),
    playerCount: increment(playerDelta(invite.role)),
  });
  batch.update(doc(db, 'campaigns', cid, 'invites', code), { uses: increment(1) });
  await batch.commit();
}

/**
 * Quitter (soi-meme) ou exclure (MJ) un membre.
 * Si le proprietaire exclut quelqu'un, la cle temps reel est changee : l'exclu perd aussi l'acces live.
 */
export async function removeMember(
  cid: string,
  uid: string,
  role: Role,
  actor?: { uid: string; isOwner: boolean },
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(memberRef(cid, uid));
  batch.update(campaignRef(cid), {
    memberIds: arrayRemove(uid),
    playerCount: increment(-playerDelta(role)),
  });
  await batch.commit();
  if (actor?.isOwner && actor.uid !== uid) {
    await writeRealtimeKey(cid, actor.uid, true).catch((e) =>
      console.warn('[realtime] rotation impossible', e),
    );
  }
}

export async function changeMemberRole(cid: string, uid: string, from: Role, to: Role): Promise<void> {
  const batch = writeBatch(db);
  batch.update(memberRef(cid, uid), { role: to });
  const delta = playerDelta(to) - playerDelta(from);
  if (delta !== 0) batch.update(campaignRef(cid), { playerCount: increment(delta) });
  await batch.commit();
}

export async function updateMyMemberProfile(
  cid: string,
  uid: string,
  patch: Partial<Pick<Member, 'displayName' | 'photoURL' | 'color'>>,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(memberRef(cid, uid), patch);
  await batch.commit();
}
