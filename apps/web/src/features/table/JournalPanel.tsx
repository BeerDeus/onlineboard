import { ChevronLeft, FilePlus2, NotebookPen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { createGMEntry, createNote } from '@/features/journal/api';
import { useJournal, useMentionIndex } from '@/features/journal/hooks';
import { JournalDocument } from '@/features/journal/JournalDocument';
import { JournalList } from '@/features/journal/JournalList';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { useTable } from './TableContext';

/** Journal dans le panneau lateral de la table (liste puis lecture). */
export function JournalPanel() {
  const { campaign, me, isGM } = useCampaignContext();
  const { openSheet } = useTable();
  const journal = useJournal(campaign.id, me.id, isGM);
  const entries = journal.data ?? [];
  const index = useMentionIndex(entries);
  const knownNames = useMemo(() => new Set(index.keys()), [index]);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = entries.find((e) => e.id === openId) ?? null;

  const create = async () => {
    try {
      const id = isGM
        ? await createGMEntry(campaign.id, me.id, { title: 'Nouvelle page', kind: 'page' })
        : await createNote(campaign.id, me.id, false);
      setOpenId(id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (open) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <button
          type="button"
          onClick={() => setOpenId(null)}
          className="label-mono flex w-fit items-center gap-1.5 hover:text-vellum-100"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Journal
        </button>
        <JournalDocument
          compact
          entry={open}
          knownNames={knownNames}
          resolve={(n) => index.get(n.toLowerCase())}
          onMentionTarget={(t) => (t.kind === 'actor' ? openSheet(t.id) : setOpenId(t.id))}
          onDeleted={() => setOpenId(null)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <p className="label-mono text-wax-400">Journal</p>
        {(isGM || me.role === 'player') && (
          <Button
            size="sm"
            icon={isGM ? <FilePlus2 className="h-3.5 w-3.5" /> : <NotebookPen className="h-3.5 w-3.5" />}
            onClick={create}
          >
            {isGM ? 'Page' : 'Note'}
          </Button>
        )}
      </div>
      <JournalList entries={entries} selectedId={null} onSelect={setOpenId} dense />
    </div>
  );
}
