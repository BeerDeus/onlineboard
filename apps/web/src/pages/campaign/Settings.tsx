import { CAMPAIGN_STATUS_LABELS, LIMITS, type SystemTemplate } from '@onlineboard/shared';
import { Archive, ArchiveRestore, ImagePlus, Save, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { deleteCampaign, updateCampaign } from '@/features/campaigns/api';
import { CampaignCover } from '@/features/campaigns/CampaignCard';
import { PlayerCountInput, TemplatePicker } from '@/features/campaigns/CreateCampaignDialog';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Field, Input, Textarea } from '@/ui/Field';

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
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={save} className="surface flex flex-col gap-5 p-5 lg:col-span-2">
        <h2 className="text-lg text-ink-100">Général</h2>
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
                className="h-24 w-full rounded-lg sm:w-44"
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
        <section className="surface flex flex-col gap-3 p-5">
          <h2 className="text-lg text-ink-100">Statut</h2>
          <p className="text-sm text-ink-400">
            Actuellement : <span className="text-ink-100">{CAMPAIGN_STATUS_LABELS[campaign.status]}</span>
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
        {isOwner && (
          <section className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-ember-500/30 bg-ember-500/5 p-5">
            <h2 className="text-lg text-ember-500">Zone dangereuse</h2>
            <p className="text-sm text-ink-400">Supprime définitivement la campagne et tout son contenu.</p>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(true)}>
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
  );
}
