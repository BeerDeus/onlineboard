import type { Campaign, WithId } from '@onlineboard/shared';
import { FileUp, Library, Link2, Plus, Sparkles } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { CampaignCard } from '@/features/campaigns/CampaignCard';
import { CreateCampaignDialog } from '@/features/campaigns/CreateCampaignDialog';
import { useMyCampaigns } from '@/features/campaigns/hooks';
import { parseInviteLink } from '@/features/invites/api';
import { ImportCampaignDialog, TemplatesDialog } from '@/features/transfer/TransferDialogs';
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

function matches(c: WithId<Campaign>, filter: Filter, uid: string): boolean {
  if (filter === 'archived') return c.status === 'archived';
  if (c.status === 'archived') return false;
  if (filter === 'gm') return c.ownerId === uid;
  if (filter === 'player') return c.ownerId !== uid;
  return true;
}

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
        className="sm:w-80"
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
  const [importing, setImporting] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [params, setParams] = useSearchParams();
  const [creating, setCreatingRaw] = useState(params.get('new') === '1');
  const setCreating = (open: boolean) => {
    setCreatingRaw(open);
    if (!open && params.has('new')) setParams({}, { replace: true });
  };
  useEffect(() => {
    if (params.get('new') === '1') setCreatingRaw(true);
  }, [params]);

  const visible = useMemo(
    () => (data ?? []).filter((c) => matches(c, filter, user.uid)),
    [data, filter, user.uid],
  );

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="animate-rise">
          <p className="label-mono mb-3">Carnet de campagnes — {user.displayName.split(' ')[0]}</p>
          <h1 className="text-5xl leading-none text-vellum-50 sm:text-6xl">
            Vos <em className="text-wax-400">mondes</em>
          </h1>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <JoinByLink />
          <div className="flex gap-2">
            <Button icon={<Library className="h-4 w-4" />} onClick={() => setBrowsing(true)}>
              Modèles
            </Button>
            <Button icon={<FileUp className="h-4 w-4" />} onClick={() => setImporting(true)}>
              Importer
            </Button>
          </div>
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
            Nouvelle campagne
          </Button>
        </div>
      </div>

      {(data?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-night-700">
          {FILTERS.map(([key, label]) => {
            const count = (data ?? []).filter((c) => matches(c, key, user.uid)).length;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  '-mb-px flex cursor-pointer items-baseline gap-2 border-b-2 pb-3 text-sm transition-colors',
                  filter === key
                    ? 'border-wax-400 text-vellum-50'
                    : 'border-transparent text-vellum-400 hover:text-vellum-100',
                )}
              >
                {label}
                <span className="font-mono text-[11px] text-vellum-400">
                  {String(count).padStart(2, '0')}
                </span>
              </button>
            );
          })}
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
      ) : !data?.length ? (
        <EmptyState
          icon={<Sparkles />}
          title="La carte est encore blanche"
          description="Crée ta première campagne en tant que MJ, ou colle le lien d’invitation qu’on t’a envoyé."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              Créer une campagne
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {visible.map((c, i) => (
            <CampaignCard key={c.id} campaign={c} uid={user.uid} index={i} />
          ))}
          {filter !== 'archived' && filter !== 'player' && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="group flex min-h-72 cursor-pointer flex-col items-center justify-center gap-3 border border-dashed border-night-600 text-vellum-400 transition-colors hover:border-wax-400 hover:text-vellum-50"
            >
              <Plus className="h-8 w-8 text-wax-400 transition-transform group-hover:rotate-90" />
              <span className="font-display text-xl">Ouvrir un nouveau monde</span>
            </button>
          )}
          {visible.length === 0 && (
            <p className="col-span-full text-sm text-vellum-400">Aucune campagne dans cette catégorie.</p>
          )}
        </div>
      )}

      <CreateCampaignDialog open={creating} onOpenChange={setCreating} />
      <ImportCampaignDialog open={importing} onOpenChange={setImporting} />
      <TemplatesDialog open={browsing} onOpenChange={setBrowsing} />
    </div>
  );
}
