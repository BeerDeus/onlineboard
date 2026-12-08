import { LIGHT_PRESETS, normalizeSight } from '@onlineboard/engine';
import {
  fileExtension,
  MODEL_FORMATS,
  type ModelFormat,
  TOKEN_CONDITIONS,
  type Token,
  type TokenBar,
  type WithId,
} from '@onlineboard/shared';
import {
  Box,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { MEMBER_COLORS } from '@/features/campaigns/api';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { updateActorField } from '@/features/characters/api';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Field';
import { deleteToken, type TokenPatch, updateToken } from './api';
import { useTable } from './TableContext';

const SIZES = [0.5, 1, 2, 3, 4, 6];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="label-mono text-[10px]">{title}</p>
      {children}
    </div>
  );
}

function Toggle({
  on,
  onClick,
  children,
  title,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={cn(
        'cut-sm flex h-8 items-center gap-1.5 px-2.5 text-xs transition-colors',
        on
          ? 'bg-wax-500/20 text-wax-300 shadow-[inset_0_0_0_1px_var(--color-wax-500)]'
          : 'bg-night-800 text-vellum-300 hover:text-vellum-50',
      )}
    >
      {children}
    </button>
  );
}

function BarEditor({
  bar,
  canEditMax,
  onChange,
}: {
  bar: TokenBar;
  canEditMax: boolean;
  onChange: (b: TokenBar) => void;
}) {
  // Valeur locale : des clics rapides s'additionnent avant le retour du serveur
  const [local, setLocal] = useState<number | null>(null);
  useEffect(() => {
    if (local !== null && bar.value === local) setLocal(null);
  }, [bar.value, local]);
  const value = local ?? bar.value;
  const change = (b: TokenBar) => {
    setLocal(b.value);
    onChange(b);
  };
  bar = { ...bar, value };
  const ratio = bar.max > 0 ? Math.max(0, Math.min(1, bar.value / bar.max)) : 0;
  const color = ratio > 0.5 ? 'bg-verdigris-400' : ratio > 0.25 ? 'bg-ochre-400' : 'bg-crimson-500';
  return (
    <div className="flex flex-col gap-2">
      <div className="h-2 bg-night-950">
        <div className={cn('h-full transition-[width]', color)} style={{ width: `${ratio * 100}%` }} />
      </div>
      <div className="flex items-center gap-1.5">
        <Button
          size="icon"
          className="h-8 w-8"
          onClick={() => change({ ...bar, value: bar.value - 1 })}
          aria-label="Retirer 1"
        >
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Input
          type="number"
          className="h-8 w-16 text-center text-sm"
          value={bar.value}
          onChange={(e) => change({ ...bar, value: Number(e.target.value) || 0 })}
          aria-label="Valeur"
        />
        <span className="font-mono text-xs text-vellum-400">/</span>
        <Input
          type="number"
          className="h-8 w-16 text-center text-sm"
          value={bar.max}
          disabled={!canEditMax}
          onChange={(e) => onChange({ ...bar, max: Math.max(0, Number(e.target.value) || 0) })}
          aria-label="Maximum"
        />
        <Button
          size="icon"
          className="h-8 w-8"
          onClick={() => change({ ...bar, value: bar.value + 1 })}
          aria-label="Ajouter 1"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

/** Panneau flottant d'edition du jeton selectionne. */
export function TokenInspector({ token, onClose }: { token: WithId<Token>; onClose: () => void }) {
  const { cid, sceneId, uid, isGM, setSelectedId, actors, system, openSheet } = useTable();
  const linked = token.actorId ? actors.find((a) => a.id === token.actorId) : undefined;
  const linkedBar = linked && system?.tokenBar ? system.tokenBar : null;
  const { members } = useCampaignContext();
  const isOwner = token.ownerIds.includes(uid);
  const canEdit = isGM || isOwner;
  const [name, setName] = useState(token.name);
  const nameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setName(token.name), [token.name]);

  const save = (patch: TokenPatch) => {
    if (!sceneId) return;
    updateToken(cid, sceneId, token.id, patch).catch((e) => toast.error(errorMessage(e)));
  };
  const players = members.filter((m) => m.role === 'player' || m.role === 'cogm');

  return (
    <div className="panel panel-ornate animate-rise flex max-h-full w-full flex-col sm:w-80 [--cut:16px] [--fill:rgb(15_22_20/0.96)]">
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <span className="hex h-8 w-8 shrink-0 overflow-hidden" style={{ background: token.color }}>
          {token.imageUrl && (
            <img src={token.imageUrl} alt="" className="hex h-full w-full scale-90 object-cover" />
          )}
        </span>
        {isGM ? (
          <input
            value={name}
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
              if (nameTimer.current) clearTimeout(nameTimer.current);
              const v = e.target.value;
              nameTimer.current = setTimeout(() => save({ name: v }), 400);
            }}
            className="min-w-0 flex-1 bg-transparent font-display text-lg text-vellum-50 outline-none focus:shadow-[inset_0_-1px_0_var(--color-wax-400)]"
            aria-label="Nom du jeton"
          />
        ) : (
          <p className="min-w-0 flex-1 truncate font-display text-lg text-vellum-50">
            {token.name || 'Sans nom'}
          </p>
        )}
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-vellum-400 hover:text-wax-400"
          aria-label="Fermer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="rule-double mx-4" />

      <div className="flex flex-col gap-4 overflow-y-auto px-4 py-4">
        {linked && (
          <Button
            size="sm"
            icon={<ScrollText className="h-3.5 w-3.5" />}
            onClick={() => openSheet(linked.id)}
          >
            Ouvrir la fiche de {linked.name}
          </Button>
        )}
        {(token.bar && (canEdit || token.bar.public)) || isGM ? (
          <Section
            title={
              linkedBar ? (system?.fields.find((f) => f.id === linkedBar)?.label ?? 'Jauge') : 'Points de vie'
            }
          >
            {token.bar ? (
              canEdit ? (
                <BarEditor
                  bar={token.bar}
                  canEditMax={isGM && !linkedBar}
                  onChange={(bar) =>
                    linkedBar && linked
                      ? updateActorField(cid, linked.id, linkedBar, bar.value).catch((e) =>
                          toast.error(errorMessage(e)),
                        )
                      : save({ bar })
                  }
                />
              ) : (
                <p className="font-mono text-sm text-vellum-100">
                  {token.bar.value} / {token.bar.max}
                </p>
              )
            ) : (
              <Button size="sm" onClick={() => save({ bar: { value: 10, max: 10, public: false } })}>
                Ajouter une jauge
              </Button>
            )}
            {isGM && token.bar && (
              <div className="flex gap-2">
                <Toggle
                  on={token.bar.public}
                  onClick={() => token.bar && save({ bar: { ...token.bar, public: !token.bar.public } })}
                  title="Les autres joueurs voient la jauge"
                >
                  Jauge visible de tous
                </Toggle>
                {!linkedBar && (
                  <Toggle on={false} onClick={() => save({ bar: null })} title="Retirer la jauge">
                    Retirer
                  </Toggle>
                )}
              </div>
            )}
          </Section>
        ) : null}

        {canEdit && (
          <Section title="États">
            <div className="flex flex-wrap gap-1">
              {TOKEN_CONDITIONS.map((c) => {
                const on = token.conditions.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() =>
                      save({
                        conditions: on ? token.conditions.filter((x) => x !== c) : [...token.conditions, c],
                      })
                    }
                    className={cn(
                      'px-1.5 py-1 font-mono text-[10px] uppercase transition-colors',
                      on
                        ? 'bg-ochre-400 text-night-950'
                        : 'bg-night-800 text-vellum-400 hover:text-vellum-100',
                    )}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        {canEdit && (
          <Section title="Orientation">
            <div className="flex items-center gap-2">
              <Button
                size="icon"
                className="h-8 w-8"
                onClick={() => save({ rotation: (token.rotation - 45 + 360) % 360 })}
                aria-label="Pivoter à gauche"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
              <span className="w-12 text-center font-mono text-xs text-vellum-300">
                {Math.round(token.rotation)}°
              </span>
              <Button
                size="icon"
                className="h-8 w-8"
                onClick={() => save({ rotation: (token.rotation + 45) % 360 })}
                aria-label="Pivoter à droite"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </Section>
        )}

        {isGM && (
          <>
            <Section title="Taille (cases)">
              <div className="flex flex-wrap gap-1">
                {SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => save({ size: s })}
                    className={cn(
                      'h-8 min-w-9 px-2 font-mono text-xs',
                      token.size === s
                        ? 'bg-wax-500 text-vellum-50'
                        : 'bg-night-800 text-vellum-300 hover:text-vellum-50',
                    )}
                  >
                    {String(s).replace('.', ',')}
                  </button>
                ))}
              </div>
            </Section>
            <Section title="Liseré">
              <div className="flex flex-wrap gap-1.5">
                {MEMBER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => save({ color: c })}
                    aria-label={`Couleur ${c}`}
                    className="hex flex h-7 w-7 items-center justify-center"
                    style={{ background: c }}
                  >
                    {token.color === c && (
                      <span className="h-2.5 w-2.5 bg-night-950 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
                    )}
                  </button>
                ))}
              </div>
            </Section>
            <Section title="Visibilité & contrôle">
              <div className="flex flex-wrap gap-1.5">
                <Toggle
                  on={token.hidden}
                  onClick={() => save({ hidden: !token.hidden })}
                  title="Masquer aux joueurs (touche H)"
                >
                  {token.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {token.hidden ? 'Masqué' : 'Visible'}
                </Toggle>
                <Toggle
                  on={token.locked}
                  onClick={() => save({ locked: !token.locked })}
                  title="Empêcher les joueurs de le déplacer"
                >
                  {token.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                  {token.locked ? 'Verrouillé' : 'Libre'}
                </Toggle>
                <Toggle
                  on={token.showName}
                  onClick={() => save({ showName: !token.showName })}
                  title="Afficher le nom à tous"
                >
                  Nom public
                </Toggle>
                <Toggle
                  on={token.layer === 'object'}
                  onClick={() => save({ layer: token.layer === 'object' ? 'token' : 'object' })}
                  title="Objet de décor (sous les jetons, sans liseré)"
                >
                  Objet
                </Toggle>
              </div>
            </Section>
            <Section title="Vision & lumière">
              <VisionFields token={token} save={save} />
            </Section>
            <Section title="Figurine 3D">
              <ModelFields token={token} save={save} />
            </Section>
            <Section title="Fiche liée">
              <select
                aria-label="Fiche liée"
                value={token.actorId ?? ''}
                onChange={(e) => {
                  const a = actors.find((x) => x.id === e.target.value);
                  save(a ? { actorId: a.id, ownerIds: a.ownerIds } : { actorId: null });
                }}
                className="h-9 bg-night-950/60 px-2 text-sm text-vellum-50 shadow-[inset_0_-1px_0_var(--color-night-600)] outline-none [&>option]:bg-night-900"
              >
                <option value="">Aucune</option>
                {actors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Section>
            <Section title="Contrôlé par">
              {players.length === 0 ? (
                <p className="text-xs text-vellum-400">Aucun joueur dans la campagne.</p>
              ) : (
                <div className="flex flex-col">
                  {players.map((m) => {
                    const on = token.ownerIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center gap-2 py-1 text-sm text-vellum-200"
                      >
                        <input
                          type="checkbox"
                          className="accent-wax-500"
                          checked={on}
                          onChange={() =>
                            save({
                              ownerIds: on
                                ? token.ownerIds.filter((x) => x !== m.id)
                                : [...token.ownerIds, m.id],
                            })
                          }
                        />
                        <Avatar name={m.displayName} src={m.photoURL} color={m.color} size={22} />
                        {m.displayName}
                      </label>
                    );
                  })}
                </div>
              )}
            </Section>
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => {
                if (!sceneId) return;
                deleteToken(cid, sceneId, token.id)
                  .then(() => setSelectedId(null))
                  .catch((e) => toast.error(errorMessage(e)));
              }}
            >
              Supprimer le jeton
            </Button>
          </>
        )}
        {!canEdit && <p className="text-xs text-vellum-400">Ce jeton ne t’appartient pas.</p>}
      </div>
    </div>
  );
}

/** Figurine 3D (vue 3D / inclinee) et altitude d'un jeton (MJ). */
function ModelFields({ token, save }: { token: WithId<Token>; save: (p: TokenPatch) => void }) {
  const { cid } = useTable();
  const [picking, setPicking] = useState(false);
  const m = token.model ?? null;
  return (
    <div className="flex flex-col gap-2">
      {m ? (
        <>
          <div className="flex items-center gap-2 text-xs text-vellum-200">
            <Box className="h-3.5 w-3.5 text-ochre-400" />
            <span className="font-mono uppercase">{m.ext}</span>
            <span className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
                Changer
              </Button>
              <Button size="sm" variant="ghost" onClick={() => save({ model: null })}>
                Retirer
              </Button>
            </span>
          </div>
          <label className="flex items-center gap-2">
            <span className="w-24 font-mono text-[10px] text-vellum-400">Échelle ×{m.scale.toFixed(2)}</span>
            <input
              type="range"
              min={0.25}
              max={4}
              step={0.05}
              value={m.scale}
              aria-label="Échelle de la figurine"
              onChange={(e) => save({ model: { ...m, scale: Number(e.target.value) } })}
              className="flex-1 accent-ochre-400"
            />
          </label>
        </>
      ) : (
        <Button
          size="sm"
          variant="outline"
          icon={<Box className="h-3.5 w-3.5" />}
          onClick={() => setPicking(true)}
        >
          Choisir un modèle 3D
        </Button>
      )}
      <div className="flex items-center gap-2">
        <span className="w-24 font-mono text-[10px] text-vellum-400">Altitude (cases)</span>
        <Input
          type="number"
          step={0.5}
          min={-100}
          max={100}
          value={token.elevation ?? 0}
          aria-label="Altitude"
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) save({ elevation: Math.max(-100, Math.min(100, v)) });
          }}
          className="h-8 text-sm"
        />
      </div>
      <AssetPickerDialog
        cid={cid}
        open={picking}
        onOpenChange={setPicking}
        kinds={['model']}
        title="Figurine 3D du jeton"
        onPick={(a) => {
          const ext = fileExtension(a.storagePath) as ModelFormat;
          if (!(MODEL_FORMATS as readonly string[]).includes(ext)) {
            toast.error('Format de modèle non pris en charge.');
            return;
          }
          setPicking(false);
          save({
            model: { assetId: a.id, url: a.url, ext, scale: m?.scale ?? 1 },
            // Sans image, la vignette du modele sert de jeton sur la carte 2D
            ...(token.imageUrl ? {} : { imageUrl: a.thumbUrl }),
          });
        }}
      />
    </div>
  );
}

/** Vision (portee, vision dans le noir) et lumiere portee d'un jeton (MJ). */
function VisionFields({ token, save }: { token: WithId<Token>; save: (p: TokenPatch) => void }) {
  const sight = normalizeSight(token.sight);
  const preset = LIGHT_PRESETS.findIndex(
    (p) =>
      (p.light === null && !token.light) ||
      (p.light && token.light && p.light.bright === token.light.bright && p.light.dim === token.light.dim),
  );
  const num = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(120, n) : 0;
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Toggle
          on={sight.enabled}
          onClick={() => save({ sight: { ...sight, enabled: !sight.enabled } })}
          title="Ce jeton voit (brouillard)"
        >
          {sight.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {sight.enabled ? 'Voit' : 'Aveugle'}
        </Toggle>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] text-vellum-400">Portée (cases, vide = ∞)</span>
          <Input
            type="number"
            min={0}
            max={120}
            value={sight.range ?? ''}
            aria-label="Portée de vue"
            onChange={(e) => save({ sight: { ...sight, range: num(e.target.value) || null } })}
            className="h-8 text-sm"
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] text-vellum-400">Vision dans le noir</span>
          <Input
            type="number"
            min={0}
            max={120}
            value={sight.darkvision || ''}
            aria-label="Vision dans le noir"
            onChange={(e) => save({ sight: { ...sight, darkvision: num(e.target.value) } })}
            className="h-8 text-sm"
          />
        </div>
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-mono text-[10px] text-vellum-400">Lumière portée</span>
        <select
          aria-label="Lumière portée"
          value={preset}
          onChange={(e) => save({ light: LIGHT_PRESETS[Number(e.target.value)]?.light ?? null })}
          className="h-8 bg-night-950/60 px-2 text-sm text-vellum-100"
        >
          {preset < 0 && <option value={-1}>Personnalisée</option>}
          {LIGHT_PRESETS.map((p, i) => (
            <option key={p.label} value={i}>
              {p.label}
              {p.light ? ` (${p.light.bright}/${p.light.dim})` : ''}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
