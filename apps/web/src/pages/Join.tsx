import { type Invite, ROLE_LABELS } from '@onlineboard/shared';
import { DoorOpen, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { getMyMembership, joinCampaign } from '@/features/campaigns/api';
import { getInvite, inviteState } from '@/features/invites/api';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { LogoMark } from '@/ui/Logo';
import { FullPageSpinner } from '@/ui/Spinner';

type State =
  | { kind: 'loading' }
  | { kind: 'member' }
  | { kind: 'invalid'; reason: string }
  | { kind: 'ready'; invite: Invite };

const REASONS = {
  inactive: 'Cette invitation a été désactivée par le MJ.',
  expired: 'Cette invitation a expiré. Demande un nouveau lien au MJ.',
  exhausted: 'Cette invitation a atteint son nombre maximum d’utilisations.',
} as const;

export function Join() {
  const { cid = '', code = '' } = useParams();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (await getMyMembership(cid, user.uid)) {
        if (!cancelled) setState({ kind: 'member' });
        return;
      }
      try {
        const invite = await getInvite(cid, code);
        if (cancelled) return;
        if (!invite) return setState({ kind: 'invalid', reason: 'Lien d’invitation introuvable.' });
        const st = inviteState(invite);
        if (st !== 'ok') return setState({ kind: 'invalid', reason: REASONS[st] });
        setState({ kind: 'ready', invite });
      } catch (e) {
        if (!cancelled) setState({ kind: 'invalid', reason: errorMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cid, code, user.uid]);

  if (state.kind === 'loading') return <FullPageSpinner label="Lecture de l’invitation…" />;
  if (state.kind === 'member') return <Navigate to={`/app/c/${cid}`} replace />;
  if (state.kind === 'invalid') {
    return (
      <div className="mx-auto max-w-lg">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6" />}
          title="Invitation invalide"
          description={state.reason}
          action={
            <Link to="/app">
              <Button>Mes campagnes</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const { invite } = state;
  async function join() {
    setBusy(true);
    try {
      await joinCampaign(cid, code, invite, user, Math.floor(Math.random() * 10) + 1);
      toast.success(`Bienvenue dans « ${invite.campaignName} » !`);
      navigate(`/app/c/${cid}`, { replace: true });
    } catch (e) {
      const msg = errorMessage(e);
      toast.error(
        invite.role === 'player' ? `${msg} La table est peut-être complète : vois avec le MJ.` : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-6 py-10 text-center">
      <LogoMark className="h-14 w-14" />
      <div>
        <p className="text-xs tracking-[0.3em] text-gold-400/80 uppercase">Tu es invité·e</p>
        <h1 className="mt-2 text-3xl text-ink-100">{invite.campaignName}</h1>
        <p className="mt-2 text-ink-400">
          en tant que <span className="text-gold-300">{ROLE_LABELS[invite.role]}</span>
        </p>
      </div>
      <div className="surface flex w-full items-center gap-3 p-4 text-left">
        <Avatar name={user.displayName} src={user.photoURL} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-ink-100">{user.displayName}</p>
          <p className="text-xs text-ink-400">Tu pourras modifier ton nom de table plus tard.</p>
        </div>
      </div>
      <p className="text-sm text-ink-400">
        Rejoindre la campagne ne te fait pas entrer en jeu : tu patienteras en salle d’attente jusqu’à ce que
        le MJ lance la partie.
      </p>
      <Button
        size="lg"
        variant="primary"
        loading={busy}
        icon={<DoorOpen className="h-5 w-5" />}
        onClick={join}
      >
        Rejoindre la campagne
      </Button>
    </div>
  );
}
