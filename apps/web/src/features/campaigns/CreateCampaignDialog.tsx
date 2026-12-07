import { LIMITS, SYSTEM_TEMPLATES, type SystemTemplate } from '@onlineboard/shared';
import { Minus, Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCurrentUser } from '@/features/auth/store';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field, Input, Textarea } from '@/ui/Field';
import { createCampaign } from './api';

export function PlayerCountInput({
  value,
  onChange,
  min = LIMITS.maxPlayersMin,
  id,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  id?: string;
}) {
  const clamp = (n: number) => Math.max(min, Math.min(LIMITS.maxPlayersMax, Number.isFinite(n) ? n : min));
  return (
    <div className="flex items-center gap-2">
      <Button
        size="icon"
        onClick={() => onChange(clamp(value - 1))}
        aria-label="Moins"
        disabled={value <= min}
      >
        <Minus className="h-4 w-4" />
      </Button>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        className="w-20 text-center"
        value={value}
        min={min}
        max={LIMITS.maxPlayersMax}
        onChange={(e) => onChange(clamp(Number.parseInt(e.target.value, 10)))}
      />
      <Button size="icon" onClick={() => onChange(clamp(value + 1))} aria-label="Plus">
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function TemplatePicker({
  value,
  onChange,
}: {
  value: SystemTemplate;
  onChange: (t: SystemTemplate) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {(Object.keys(SYSTEM_TEMPLATES) as SystemTemplate[]).map((key) => {
        const t = SYSTEM_TEMPLATES[key];
        const active = key === value;
        return (
          <button
            type="button"
            key={key}
            onClick={() => onChange(key)}
            className={cn(
              'cursor-pointer border p-3 text-left transition-colors',
              active
                ? 'border-wax-400/70 bg-wax-500/10'
                : 'border-night-700 hover:border-night-600 hover:bg-night-800/60',
            )}
          >
            <span className={cn('block text-sm font-medium', active ? 'text-wax-300' : 'text-vellum-100')}>
              {t.label}
            </span>
            <span className="mt-0.5 block text-xs text-vellum-400">{t.description}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CreateCampaignDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(5);
  const [template, setTemplate] = useState<SystemTemplate>('d20');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const id = await createCampaign(user, { name, description, maxPlayers, template });
      toast.success('Campagne créée !');
      onOpenChange(false);
      setName('');
      setDescription('');
      navigate(`/app/c/${id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nouvelle campagne"
      description="Tu en seras le Maître du jeu. Tout reste modifiable ensuite."
      size="lg"
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Nom">
          {(id) => (
            <Input
              id={id}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.campaignName}
              placeholder="Les Ombres de Valcendre"
              autoFocus
              required
            />
          )}
        </Field>
        <Field label="Pitch" hint="Visible par les joueurs. Optionnel.">
          {(id) => (
            <Textarea
              id={id}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={LIMITS.campaignDescription}
              placeholder="Une cité portuaire rongée par une malédiction ancienne…"
            />
          )}
        </Field>
        <Field label="Nombre de joueurs maximum" hint="Hors MJ et spectateurs.">
          {(id) => <PlayerCountInput id={id} value={maxPlayers} onChange={setMaxPlayers} />}
        </Field>
        <Field label="Système de règles de départ" hint="Un point de départ : tout sera personnalisable.">
          {() => <TemplatePicker value={template} onChange={setTemplate} />}
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>
            Créer la campagne
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
