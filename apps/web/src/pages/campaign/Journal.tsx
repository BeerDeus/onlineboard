import { BookOpen, FilePlus2, NotebookPen, ScrollText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { createGMEntry, createNote } from '@/features/journal/api';
import { useJournal, useMentionIndex } from '@/features/journal/hooks';
import { JournalDocument } from '@/features/journal/JournalDocument';
import { JournalList } from '@/features/journal/JournalList';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { PageHeader } from '@/ui/PageHeader';
import { FullPageSpinner } from '@/ui/Spinner';

export function Journal() {
  const { campaign, me, isGM } = useCampaignContext();
  const { jid } = useParams();
  const navigate = useNavigate();
  const journal = useJournal(campaign.id, me.id, isGM);
  const entries = journal.data ?? [];
  const index = useMentionIndex(entries);
  const knownNames = useMemo(() => new Set(index.keys()), [index]);
  const [busy, setBusy] = useState(false);
  const base = `/app/c/${campaign.id}/journal`;
  const selected = entries.find((e) => e.id === jid) ?? null;

  async function create(kind: 'page' | 'handout' | 'note-solo' | 'note-shared') {
    setBusy(true);
    try {
      const id =
        kind === 'page' || kind === 'handout'
          ? await createGMEntry(campaign.id, me.id, {
              title: kind === 'page' ? 'Nouvelle page' : 'Nouvelle aide de jeu',
              kind,
              folder: selected?.kind !== 'note' ? (selected?.folder ?? '') : '',
            })
          : await createNote(campaign.id, me.id, kind === 'note-shared');
      navigate(`${base}/${id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (journal.loading) return <FullPageSpinner />;

  return (
    <>
      <PageHeader
        eyebrow="Chroniques"
        title="Journal"
        description={
          isGM
            ? 'Lore, scènes, aides de jeu. Cache des sections et révèle-les au fil de la partie.'
            : 'Ce que le MJ t’a confié, et tes propres notes.'
        }
        actions={
          <>
            {isGM && (
              <Button
                icon={<ScrollText className="h-4 w-4" />}
                loading={busy}
                onClick={() => create('handout')}
              >
                Aide de jeu
              </Button>
            )}
            {isGM ? (
              <Button
                variant="primary"
                icon={<FilePlus2 className="h-4 w-4" />}
                loading={busy}
                onClick={() => create('page')}
              >
                Nouvelle page
              </Button>
            ) : (
              me.role === 'player' && (
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="primary" icon={<NotebookPen className="h-4 w-4" />} loading={busy}>
                      Nouvelle note
                    </Button>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem onSelect={() => create('note-solo')}>Note personnelle</MenuItem>
                    <MenuItem onSelect={() => create('note-shared')}>Note partagée avec le groupe</MenuItem>
                  </MenuContent>
                </Menu>
              )
            )}
          </>
        }
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={<BookOpen />}
          title={isGM ? 'Ouvre la première page' : 'Rien pour l’instant'}
          description={
            isGM
              ? 'Une page pour le lore, une aide de jeu pour ce que les joueurs trouveront. Les sections secrètes restent chez toi jusqu’à leur révélation.'
              : 'Les aides de jeu que le MJ partage apparaîtront ici.'
          }
        />
      ) : (
        <div className="grid gap-8 xl:grid-cols-[19rem_1fr]">
          <aside className="xl:sticky xl:top-24 xl:max-h-[calc(100vh-8rem)] xl:self-start xl:overflow-y-auto">
            <JournalList
              entries={entries}
              selectedId={jid ?? null}
              onSelect={(id) => navigate(`${base}/${id}`)}
            />
          </aside>
          <div className="min-w-0">
            {selected ? (
              <div className="panel panel-ornate p-6 [--cut:20px] sm:p-8">
                <JournalDocument
                  entry={selected}
                  knownNames={knownNames}
                  resolve={(n) => index.get(n.toLowerCase())}
                  onMentionTarget={(t) =>
                    navigate(
                      t.kind === 'actor' ? `/app/c/${campaign.id}/characters/${t.id}` : `${base}/${t.id}`,
                    )
                  }
                  onDeleted={() => navigate(base)}
                />
              </div>
            ) : (
              <div className="hatch flex min-h-64 items-center justify-center border border-dashed border-night-600 p-8 text-center text-sm text-vellum-400">
                {jid
                  ? 'Ce document n’existe plus ou ne t’est pas accessible.'
                  : 'Choisis un document dans la liste.'}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
