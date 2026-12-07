import { Link2, Plus, Sparkles } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { CampaignCard } from '@/features/campaigns/CampaignCard';
import { CreateCampaignDialog } from '@/features/campaigns/CreateCampaignDialog';
import { useMyCampaigns } from '@/features/campaigns/hooks';
import { parseInviteLink } from '@/features/invites/api';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Input } from '@/ui/Field';
import { FullPageSpinner } from '@/ui/Spinner';

type Filter = 'all' | 'gm' | 'player' | 'archived';
const FILTERS: Array<[Filter, string]> = [
  ['all', 'Toutes'],
  ['gm', 'Je suis MJ'],
  ['player', 'Je joue'],
  ['archived', 'Archivées'],
];

function JoinByLink() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseInviteLink(value);
    if (!parsed) {
      toast.error('Lien d’invitation invalide.');
      return;
    }
    navigate(`/join/${parsed.cid}/${parsed.code}`);
  }
  return (
    <form onSubmit={submit} className="flex w-full gap-2 sm:w-auto">
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Coller un lien d’invitation…"
        className="sm:w-72"
        aria-label="Lien d’invitation"
      />
      <Button type="submit" icon={<Link2 className="h-4 w-4" />} disabled={!value.trim()}>
        Rejoindre
      </Button>
    </form>
  );
}

export function Dashboard() {
  const user = useCurrentUser();
  const { data, loading, error } = useMyCampaigns(user.uid);
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(false);

  const visible = useMemo(() => {
    const list = data ?? [];
    switch (filter) {
      case 'gm':
        return list.filter((c) => c.ownerId === user.uid && c.status !== 'archived');
      case 'player':
        return list.filter((c) => c.ownerId !== user.uid && c.status !== 'archived');
      case 'archived':
        return list.filter((c) => c.status === 'archived');
      default:
        return list.filter((c) => c.status !== 'archived');
    }
  }, [data, filter, user.uid]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-ink-400">Bienvenue, {user.displayName.split(' ')[0]}</p>
          <h1 className="text-3xl text-ink-100">Mes campagnes</h1>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <JoinByLink />
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
            Nouvelle campagne
          </Button>
        </div>
      </div>

      {(data?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                'cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors',
                filter === key
                  ? 'border-gold-500/50 bg-gold-500/10 text-gold-300'
                  : 'border-ink-700 text-ink-400 hover:text-ink-100',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <FullPageSpinner />
      ) : error ? (
        <EmptyState
          icon={<Sparkles />}
          title="Impossible de charger les campagnes"
          description={errorMessage(error)}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title={data?.length ? 'Rien ici' : 'Ton aventure commence ici'}
          description={
            data?.length
              ? 'Aucune campagne ne correspond à ce filtre.'
              : 'Crée ta première campagne en tant que MJ, ou colle le lien d’invitation qu’on t’a envoyé.'
          }
          action={
            !data?.length && (
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                Créer une campagne
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((c) => (
            <CampaignCard key={c.id} campaign={c} uid={user.uid} />
          ))}
        </div>
      )}

      <CreateCampaignDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
