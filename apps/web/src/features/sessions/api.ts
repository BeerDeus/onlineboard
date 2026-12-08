import { addXp, buildIcs, draftSummary, nextPlanned, type SummaryMessage } from '@onlineboard/engine';
import {
  type Availability,
  type Campaign,
  type ChatMessage,
  type GameSession,
  type Member,
  type WithId,
  XP_FIELD_ID,
  type XpAward,
} from '@onlineboard/shared';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { endSession, scheduleSession } from '@/features/campaigns/api';
import { db } from '@/lib/firebase';

const sessionsCol = (cid: string) => collection(db, 'campaigns', cid, 'sessions');
const sessionRef = (cid: string, sid: string) => doc(db, 'campaigns', cid, 'sessions', sid);

export const atOf = (s: Pick<GameSession, 'scheduledAt'>) => s.scheduledAt?.toMillis() ?? null;

export function subscribeSessions(
  cid: string,
  onData: (list: WithId<GameSession>[]) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    sessionsCol(cid),
    (snap) => {
      const list = snap.docs.map(
        (d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as WithId<GameSession>,
      );
      list.sort(
        (a, b) => (atOf(a) ?? a.createdAt?.toMillis() ?? 0) - (atOf(b) ?? b.createdAt?.toMillis() ?? 0),
      );
      onData(list);
    },
    onError,
  );
}

/** Prochaine session planifiée d'une liste. */
export function findNext(list: WithId<GameSession>[], now = Date.now()) {
  const found = nextPlanned(
    list.map((s) => ({ s, status: s.status, at: atOf(s) })),
    now,
  );
  return found?.s ?? null;
}

/**
 * Recale le compte à rebours de la salle d'attente (campaign.session) sur la prochaine
 * session planifiée. Ne touche à rien pendant une partie en cours.
 */
async function syncCountdown(campaign: WithId<Campaign>, list: WithId<GameSession>[]) {
  if (campaign.status === 'live') return;
  const next = findNext(list);
  const at = next ? atOf(next) : null;
  const cur = campaign.session.scheduledAt?.toMillis() ?? null;
  if (next && (at !== cur || next.title !== campaign.session.title)) {
    await scheduleSession(campaign.id, next.title, at ? new Date(at) : null);
  } else if (!next && cur != null && cur > Date.now()) {
    await scheduleSession(campaign.id, '', null);
  }
}

export interface PlanInput {
  title: string;
  at: Date;
  durationMin: number;
}

function newSession(uid: string, input: PlanInput) {
  return {
    title: input.title.trim().slice(0, 80),
    scheduledAt: Timestamp.fromDate(input.at),
    durationMin: Math.max(0, Math.min(1440, Math.round(input.durationMin))),
    status: 'planned',
    availability: {},
    startedAt: null,
    endedAt: null,
    summary: '',
    xp: [],
    xpApplied: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function planSession(
  campaign: WithId<Campaign>,
  uid: string,
  list: WithId<GameSession>[],
  input: PlanInput,
  sid?: string,
): Promise<string> {
  const batch = writeBatch(db);
  const ref = sid ? sessionRef(campaign.id, sid) : doc(sessionsCol(campaign.id));
  if (sid) {
    batch.update(ref, {
      title: input.title.trim().slice(0, 80),
      scheduledAt: Timestamp.fromDate(input.at),
      durationMin: Math.max(0, Math.min(1440, Math.round(input.durationMin))),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(ref, newSession(uid, input));
  }
  await batch.commit();
  const at = Timestamp.fromDate(input.at);
  const after = sid
    ? list.map((s) => (s.id === sid ? { ...s, title: input.title.trim(), scheduledAt: at } : s))
    : [...list, { id: ref.id, ...(newSession(uid, input) as unknown as GameSession), scheduledAt: at }];
  await syncCountdown(campaign, after);
  return ref.id;
}

/** Planification depuis la salle d'attente : met à jour la prochaine session, ou en crée une. */
export async function planNext(
  campaign: WithId<Campaign>,
  uid: string,
  list: WithId<GameSession>[],
  input: PlanInput,
) {
  const next = findNext(list);
  return planSession(
    campaign,
    uid,
    list,
    { ...input, durationMin: next?.durationMin ?? input.durationMin },
    next?.id,
  );
}

export async function setAvailability(cid: string, sid: string, uid: string, value: Availability | null) {
  await updateDoc(sessionRef(cid, sid), {
    [`availability.${uid}`]: value ?? deleteField(),
    updatedAt: serverTimestamp(),
  });
}

export async function cancelSession(campaign: WithId<Campaign>, list: WithId<GameSession>[], sid: string) {
  await updateDoc(sessionRef(campaign.id, sid), { status: 'cancelled', updatedAt: serverTimestamp() });
  await syncCountdown(
    campaign,
    list.map((s) => (s.id === sid ? { ...s, status: 'cancelled' as const } : s)),
  );
}

export async function deleteSession(campaign: WithId<Campaign>, list: WithId<GameSession>[], sid: string) {
  await deleteDoc(sessionRef(campaign.id, sid));
  await syncCountdown(
    campaign,
    list.filter((s) => s.id !== sid),
  );
}

export async function updateSummary(cid: string, sid: string, summary: string) {
  await updateDoc(sessionRef(cid, sid), { summary: summary.slice(0, 20000), updatedAt: serverTimestamp() });
}

// ---------- Fin de session ----------

/** Brouillon de chronique à partir du chat public depuis le lancement de la partie. */
export async function draftFromChat(campaign: WithId<Campaign>, members: WithId<Member>[]): Promise<string> {
  const since = campaign.session.startedAt ?? Timestamp.fromMillis(Date.now() - 6 * 3600_000);
  const snap = await getDocs(
    query(
      collection(db, 'campaigns', campaign.id, 'chat'),
      where('createdAt', '>=', since),
      orderBy('createdAt'),
      limit(500),
    ),
  );
  const gms = new Set(members.filter((m) => m.role === 'gm' || m.role === 'cogm').map((m) => m.id));
  const messages: SummaryMessage[] = snap.docs.map((d) => {
    const m = d.data() as ChatMessage;
    return {
      authorName: m.authorName,
      kind: m.kind,
      text: m.text,
      title: m.title,
      roll: m.roll ? { expression: m.roll.expression, total: m.roll.total, crit: m.roll.crit } : null,
      public: m.visibleTo.includes('*'),
      isGM: gms.has(m.authorId),
      at: m.createdAt?.toMillis?.() ?? 0,
    };
  });
  return draftSummary(messages);
}

export interface FinishInput {
  title: string;
  summary: string;
  xp: XpAward[];
  /** Reporter l'XP sur le champ « xp » des fiches. */
  applyXp: boolean;
  /** Valeurs actuelles du champ xp, par fiche. */
  currentXp: Record<string, unknown>;
}

/**
 * Termine la partie : la prochaine session planifiée (ou une nouvelle) devient une chronique
 * avec résumé et XP, l'XP est reportée sur les fiches, puis la table se referme.
 */
export async function finishSession(
  campaign: WithId<Campaign>,
  uid: string,
  list: WithId<GameSession>[],
  input: FinishInput | null,
): Promise<void> {
  if (input) {
    const xp = input.xp.filter((x) => x.amount !== 0).slice(0, 60);
    const target = findNext(list);
    const batch = writeBatch(db);
    const ref = target ? sessionRef(campaign.id, target.id) : doc(sessionsCol(campaign.id));
    const fields = {
      title: input.title.trim().slice(0, 80),
      status: 'done',
      startedAt: campaign.session.startedAt ?? null,
      endedAt: serverTimestamp(),
      summary: input.summary.slice(0, 20000),
      xp,
      xpApplied: input.applyXp && xp.length > 0,
      updatedAt: serverTimestamp(),
    };
    if (target) batch.update(ref, fields);
    else {
      batch.set(ref, {
        ...newSession(uid, {
          title: input.title,
          at: new Date(campaign.session.startedAt?.toMillis() ?? Date.now()),
          durationMin: 0,
        }),
        ...fields,
      });
    }
    if (input.applyXp) {
      for (const x of xp) {
        batch.update(doc(db, 'campaigns', campaign.id, 'actors', x.actorId), {
          [`data.${XP_FIELD_ID}`]: addXp(input.currentXp[x.actorId], x.amount),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  }
  await endSession(campaign.id);
  // La session suivante éventuelle reprend le compte à rebours
  const done = input ? findNext(list)?.id : null;
  await syncCountdown(
    { ...campaign, status: 'prep', session: { title: '', scheduledAt: null, startedAt: null } },
    list.filter((s) => s.id !== done),
  );
}

// ---------- Agenda ----------

export function downloadIcs(campaign: Pick<Campaign, 'name'> & { id: string }, s: WithId<GameSession>) {
  const at = atOf(s);
  if (at == null) return;
  const url = `${window.location.origin}/play/${campaign.id}`;
  const ics = buildIcs({
    uid: `${s.id}@onlineboard`,
    title: `${campaign.name}${s.title ? ` — ${s.title}` : ''}`,
    start: at,
    durationMin: s.durationMin || 180,
    description: `Session de jeu sur OnlineBoard. Rejoindre la table : ${url}`,
    url,
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `session-${new Date(at).toISOString().slice(0, 10)}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
