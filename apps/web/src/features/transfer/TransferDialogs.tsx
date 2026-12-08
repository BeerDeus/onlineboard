import { type ArchiveStats, archiveStats, type CampaignArchive } from '@onlineboard/engine';
import { type Campaign, LIMITS, SYSTEM_TEMPLATES, type WithId } from '@onlineboard/shared';
import { BookCopy, FileUp, Library, Trash2, Upload } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { CampaignCover } from '@/features/campaigns/CampaignCard';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Textarea } from '@/ui/Field';
import { Spinner } from '@/ui/Spinner';
import {
  type CampaignTemplate,
  deleteTemplate,
  type ImportResult,
  importArchive,
  loadTemplateArchive,
  publishTemplate,
  readArchiveFile,
  subscribeTemplates,
} from './api';

export interface ProgressState {
  label: string;
  done: number;
  total: number;
}

export function useProgress() {
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const report = useCallback(
    (label: string, done: number, total: number) => setProgress({ label, done, total }),
    [],
  );
  const clear = useCallback(() => setProgress(null), []);
  return { progress, report, clear };
}

export function ProgressLine({ progress }: { progress: ProgressState | null }) {
  if (!progress) return null;
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
      <div className="flex justify-between font-mono text-[11px] tracking-wide text-vellum-400 uppercase">
        <span>{progress.label}</span>
        <span>
          {progress.done}/{progress.total}
        </span>
      </div>
      <div className="h-1 bg-night-700">
        <div className="h-full bg-wax-400 transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const STAT_LABELS: Array<[keyof ArchiveStats, string, string]> = [
  ['scenes', 'scène', 'scènes'],
  ['tokens', 'jeton', 'jetons'],
  ['actors', 'fiche', 'fiches'],
  ['journal', 'page', 'pages'],
  ['assets', 'fichier', 'fichiers'],
];

export function StatsLine({ stats }: { stats: ArchiveStats }) {
  return (
    <p className="font-mono text-[11px] tracking-wide text-vellum-400">
      {STAT_LABELS.map(([k, one, many]) => `${stats[k]} ${stats[k] > 1 ? many : one}`).join(' · ')}
    </p>
  );
}

/** Message de fin d'import, et ouverture de la nouvelle campagne. */
export function useFinishImport() {
  const navigate = useNavigate();
  return (r: ImportResult) => {
    if (r.missingFiles) {
      toast.warning(
        `Campagne créée. ${r.missingFiles} fichier(s) n’ont pas pu être recopiés : ils restent lus depuis leur emplacement d’origine.`,
      );
    } else toast.success('Campagne créée.');
    navigate(`/app/c/${r.cid}`);
  };
}

// ---------- Importer une archive ----------

export function ImportCampaignDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const user = useCurrentUser();
  const finish = useFinishImport();
  const input = useRef<HTMLInputElement>(null);
  const [archive, setArchive] = useState<CampaignArchive | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const { progress, report, clear } = useProgress();

  useEffect(() => {
    if (!open) {
      setArchive(null);
      clear();
    }
  }, [open, clear]);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const a = await readArchiveFile(file);
      setArchive(a);
      setName(a.campaign.name);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!archive) return;
    setBusy(true);
    try {
      const r = await importArchive(archive, user, {
        name: name.trim() || archive.campaign.name,
        onProgress: report,
      });
      onOpenChange(false);
      finish(r);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Importer une campagne"
      description="Une archive exportée depuis OnlineBoard devient une nouvelle campagne dont tu es le MJ."
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Archive de campagne"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        {!archive ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex cursor-pointer flex-col items-center gap-2 border border-dashed border-night-600 px-6 py-10 text-vellum-300 transition-colors hover:border-wax-400 hover:text-vellum-50"
          >
            <FileUp className="h-7 w-7 text-wax-400" />
            <span className="font-display text-lg">Choisir une archive</span>
            <span className="text-xs text-vellum-400">Fichier .onlineboard.json</span>
          </button>
        ) : (
          <>
            <div className="border border-night-700 bg-night-800/50 p-4">
              <p className="label-mono mb-1">Archive</p>
              <p className="text-vellum-100">{archive.campaign.name}</p>
              <StatsLine stats={archiveStats(archive)} />
            </div>
            <Field label="Nom de la nouvelle campagne">
              {(id) => (
                <Input
                  id={id}
                  value={name}
                  maxLength={LIMITS.campaignName}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              )}
            </Field>
            <p className="text-xs leading-relaxed text-vellum-400">
              Les fichiers de la bibliothèque sont recopiés. Les membres, invitations, le chat et le combat en
              cours ne sont pas repris ; les fiches de joueurs reviennent au MJ.
            </p>
          </>
        )}
        <ProgressLine progress={progress} />
        <div className="flex justify-end gap-2">
          {archive && !busy && (
            <Button variant="ghost" onClick={() => input.current?.click()}>
              Autre fichier
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={!archive}
            icon={<Upload className="h-4 w-4" />}
          >
            Importer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------- Modèles communautaires ----------

export function TemplatesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const user = useCurrentUser();
  const finish = useFinishImport();
  const [list, setList] = useState<WithId<CampaignTemplate>[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { progress, report, clear } = useProgress();

  useEffect(() => {
    if (!open) return;
    return subscribeTemplates(setList, (e) => toast.error(errorMessage(e)));
  }, [open]);

  async function use(t: WithId<CampaignTemplate>) {
    setBusyId(t.id);
    clear();
    try {
      report('Lecture du modèle', 0, 1);
      const archive = await loadTemplateArchive(t);
      const r = await importArchive(archive, user, { name: t.name, onProgress: report });
      onOpenChange(false);
      finish(r);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(t: WithId<CampaignTemplate>) {
    setBusyId(t.id);
    try {
      await deleteTemplate(t);
      toast.success('Modèle retiré.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busyId && onOpenChange(o)}
      title="Modèles communautaires"
      description="Des campagnes prêtes à jouer, partagées par d’autres MJ. Chaque modèle devient ta propre copie."
      size="xl"
    >
      {!list ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <p className="py-8 text-center text-sm text-vellum-400">
          Aucun modèle publié pour l’instant. Publie le tien depuis les paramètres d’une campagne.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <ProgressLine progress={busyId ? progress : null} />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((t) => (
              <li key={t.id} className="flex flex-col border border-night-700 bg-night-800/40">
                <CampaignCover
                  campaign={{ name: t.name, coverUrl: t.coverUrl }}
                  className="aspect-[16/9] w-full"
                />
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h3 className="font-display text-xl leading-tight text-vellum-50">{t.name}</h3>
                  <p className="label-mono">
                    {SYSTEM_TEMPLATES[t.system]?.label ?? t.system} · par {t.authorName}
                  </p>
                  {t.description && (
                    <p className="line-clamp-3 text-sm leading-relaxed text-vellum-300">{t.description}</p>
                  )}
                  <StatsLine stats={t.stats} />
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busyId === t.id}
                      disabled={!!busyId}
                      icon={<BookCopy className="h-3.5 w-3.5" />}
                      onClick={() => use(t)}
                      aria-label={`Créer depuis le modèle ${t.name}`}
                    >
                      Créer depuis ce modèle
                    </Button>
                    {t.authorId === user.uid && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!!busyId}
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => remove(t)}
                        aria-label={`Retirer le modèle ${t.name}`}
                      >
                        Retirer
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

export function PublishTemplateDialog({
  campaign,
  open,
  onOpenChange,
}: {
  campaign: WithId<Campaign>;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const user = useCurrentUser();
  const [name, setName] = useState(campaign.name);
  const [description, setDescription] = useState(campaign.description);
  const [busy, setBusy] = useState(false);
  const { progress, report, clear } = useProgress();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    clear();
    try {
      await publishTemplate(campaign, user, { name: name.trim(), description: description.trim() }, report);
      toast.success('Modèle publié dans les modèles communautaires.');
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Publier comme modèle"
      description="Toute personne connectée pourra créer sa propre campagne à partir de celle-ci."
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Nom du modèle">
          {(id) => (
            <Input
              id={id}
              value={name}
              maxLength={LIMITS.campaignName}
              onChange={(e) => setName(e.target.value)}
              required
            />
          )}
        </Field>
        <Field label="Présentation">
          {(id) => (
            <Textarea
              id={id}
              value={description}
              maxLength={LIMITS.campaignDescription}
              rows={4}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </Field>
        <p className="border-l-2 border-wax-400/60 pl-3 text-xs leading-relaxed text-vellum-400">
          Tout le contenu est partagé, y compris les pages secrètes du journal, les notes du MJ et le
          scénario. Les membres, le chat et les notes privées des joueurs ne le sont pas.
        </p>
        <ProgressLine progress={progress} />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={busy} icon={<Library className="h-4 w-4" />}>
            Publier
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
