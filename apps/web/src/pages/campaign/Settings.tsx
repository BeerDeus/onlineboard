import { CAMPAIGN_STATUS_LABELS, LIMITS, type SystemTemplate } from '@onlineboard/shared';
import { Archive, ArchiveRestore, Copy, Download, ImagePlus, Library, Save, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { useCurrentUser } from '@/features/auth/store';
import { deleteCampaign, updateCampaign } from '@/features/campaigns/api';
import { CampaignCover } from '@/features/campaigns/CampaignCard';
import { PlayerCountInput, TemplatePicker } from '@/features/campaigns/CreateCampaignDialog';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { downloadArchive, duplicateCampaign, exportCampaign } from '@/features/transfer/api';
import {
  ProgressLine,
  PublishTemplateDialog,
  useFinishImport,
  useProgress,
} from '@/features/transfer/TransferDialogs';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Field, Input, Textarea } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';

export function Settings() {
  const { campaign, isOwner } = useCampaignContext();
  const navigate = useNavigate();
  const [name, setName] = useState(campaign.name);
  const [description, setDescription] = useState(campaign.description);
  const [coverUrl, setCoverUrl] = useState(campaign.coverUrl ?? '');
  const [maxPlayers, setMaxPlayers] = useState(campaign.maxPlayers);
  const [template, setTemplate] = useState<SystemTemplate>(campaign.system.template);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [picking, setPicking] = useState(false);
  const user = useCurrentUser();
  const finish = useFinishImport();
  const [transfer, setTransfer] = useState<'export' | 'duplicate' | null>(null);
  const [publishing, setPublishing] = useState(false);
  const { progress, report, clear } = useProgress();

  async function runExport() {
    setTransfer('export');
    clear();
    try {
      downloadArchive(await exportCampaign(campaign, user.uid, report));
      toast.success('Archive téléchargée.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setTransfer(null);
      clear();
    }
  }

  async function runDuplicate() {
    setTransfer('duplicate');
    clear();
    try {
      finish(await duplicateCampaign(campaign, user, report));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setTransfer(null);
      clear();
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateCampaign(campaign.id, {
        name: name.trim(),
        description: description.trim(),
        coverUrl: coverUrl.trim() || null,
        maxPlayers,
        system: { template },
      });
      toast.success('Paramètres enregistrés.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const archived = campaign.status === 'archived';

  return (
    <>
      <PageHeader eyebrow="Réglages du monde" title="Paramètres" />
      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={save}
          className="panel panel-ornate flex flex-col gap-6 p-7 lg:col-span-2 [--cut:22px]"
        >
          <p className="label-mono text-wax-400">Général</p>
          <Field label="Nom">
            {(id) => (
              <Input
                id={id}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={LIMITS.campaignName}
                required
              />
            )}
          </Field>
          <Field label="Pitch">
            {(id) => (
              <Textarea
                id={id}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={LIMITS.campaignDescription}
                rows={5}
              />
            )}
          </Field>
          <Field label="Image de couverture">
            {() => (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <CampaignCover
                  campaign={{ name: name || campaign.name, coverUrl: coverUrl || null }}
                  className="h-24 w-full sm:w-44"
                />
                <div className="flex gap-2">
                  <Button icon={<ImagePlus className="h-4 w-4" />} onClick={() => setPicking(true)}>
                    Choisir dans la bibliothèque
                  </Button>
                  {coverUrl && (
                    <Button variant="ghost" onClick={() => setCoverUrl('')}>
                      Retirer
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Field>
          <Field
            label="Joueurs maximum"
            hint={`Actuellement ${campaign.playerCount} joueur(s) dans la campagne.`}
          >
            {(id) => (
              <PlayerCountInput
                id={id}
                value={maxPlayers}
                onChange={setMaxPlayers}
                min={Math.max(1, campaign.playerCount)}
              />
            )}
          </Field>
          <Field label="Système de règles de départ">
            {() => <TemplatePicker value={template} onChange={setTemplate} />}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={busy} icon={<Save className="h-4 w-4" />}>
              Enregistrer
            </Button>
          </div>
        </form>

        <aside className="flex flex-col gap-4">
          <section className="panel flex flex-col gap-3 p-5">
            <h2 className="text-lg text-vellum-100">Statut</h2>
            <p className="text-sm text-vellum-400">
              Actuellement :{' '}
              <span className="text-vellum-100">{CAMPAIGN_STATUS_LABELS[campaign.status]}</span>
            </p>
            <Button
              icon={archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
              onClick={() =>
                updateCampaign(campaign.id, {
                  status: archived ? 'prep' : 'archived',
                  session: { title: '', scheduledAt: null, startedAt: null },
                })
                  .then(() => toast.success(archived ? 'Campagne réactivée.' : 'Campagne archivée.'))
                  .catch((e) => toast.error(errorMessage(e)))
              }
            >
              {archived ? 'Désarchiver' : 'Archiver la campagne'}
            </Button>
          </section>
          <section className="panel flex flex-col gap-3 p-5">
            <h2 className="text-lg text-vellum-100">Sauvegarde et partage</h2>
            <p className="text-sm text-vellum-400">
              L’archive contient scènes, fiches, journal, objets, outils, scénario, automatisations et
              playlists ; les fichiers sont référencés et recopiés à l’import.
            </p>
            <Button
              icon={<Download className="h-4 w-4" />}
              loading={transfer === 'export'}
              disabled={!!transfer}
              onClick={runExport}
            >
              Exporter (JSON)
            </Button>
            <Button
              icon={<Copy className="h-4 w-4" />}
              loading={transfer === 'duplicate'}
              disabled={!!transfer}
              onClick={runDuplicate}
            >
              Dupliquer la campagne
            </Button>
            <Button
              icon={<Library className="h-4 w-4" />}
              disabled={!!transfer}
              onClick={() => setPublishing(true)}
            >
              Publier comme modèle
            </Button>
            <ProgressLine progress={progress} />
          </section>
          {isOwner && (
            <section className="flex flex-col gap-3 border border-crimson-500/30 bg-crimson-500/5 p-5">
              <h2 className="text-lg text-crimson-500">Zone dangereuse</h2>
              <p className="text-sm text-vellum-400">
                Supprime définitivement la campagne et tout son contenu.
              </p>
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => setDeleting(true)}
              >
                Supprimer la campagne
              </Button>
            </section>
          )}
        </aside>

        <AssetPickerDialog
          cid={campaign.id}
          open={picking}
          onOpenChange={setPicking}
          kinds={['image']}
          title="Image de couverture"
          onPick={(a) => setCoverUrl(a.url)}
        />
        <PublishTemplateDialog campaign={campaign} open={publishing} onOpenChange={setPublishing} />
        <ConfirmDialog
          open={deleting}
          onOpenChange={setDeleting}
          title="Supprimer la campagne ?"
          description="Membres, invitations et contenus seront perdus."
          confirmLabel="Supprimer définitivement"
          danger
          typeToConfirm={campaign.name}
          onConfirm={async () => {
            try {
              await deleteCampaign(campaign.id);
              toast.success('Campagne supprimée.');
              navigate('/app');
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
        />
      </div>
    </>
  );
}
