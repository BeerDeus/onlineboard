import {
  PLAYLIST_MODE_LABELS,
  PLAYLIST_MODES,
  type Playlist,
  type PlaylistMode,
  type WithId,
} from '@onlineboard/shared';
import {
  ChevronDown,
  ListMusic,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Shuffle,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { useTable } from '@/features/table/TableContext';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/ui/Button';
import { Input, Select } from '@/ui/Field';
import {
  createPlaylist,
  deletePlaylist,
  newTrackId,
  pauseChannel,
  playTrack,
  resumeChannel,
  setChannelVolume,
  stopAll,
  stopChannel,
  updatePlaylist,
} from './api';
import { useSound } from './SoundContext';

const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)));

const MODE_ICON: Record<PlaylistMode, typeof Repeat> = {
  loop: Repeat,
  sequence: ListMusic,
  shuffle: Shuffle,
  sfx: Zap,
};

export function fmtTime(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return '–:––';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

/** Curseur de volume : affichage immediat, ecriture differee. */
export function VolumeSlider({
  value,
  onCommit,
  label,
  className,
}: {
  value: number;
  onCommit: (v: number) => void;
  label: string;
  className?: string;
}) {
  const [v, setV] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setV(value);
  }, [value]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <input
      type="range"
      min={0}
      max={1}
      step={0.05}
      value={v}
      aria-label={label}
      title={`${label} : ${Math.round(v * 100)} %`}
      onChange={(e) => {
        const n = Number(e.target.value);
        setV(n);
        editing.current = true;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          editing.current = false;
          onCommit(n);
        }, 250);
      }}
      className={cn('accent-wax-500', className)}
    />
  );
}

/** Onglet Audio de la table (MJ) : canaux en cours, playlists, effets. */
export function AudioPanel() {
  const { cid } = useTable();
  const { channels, playlists } = useSound();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<PlaylistMode>('loop');
  const music = channels.filter((c) => c.kind === 'music');

  return (
    <div className="flex flex-col gap-6 p-4">
      <section aria-label="En cours">
        <div className="mb-2 flex items-center justify-between">
          <p className="label-mono flex items-center gap-1.5 text-wax-400">
            <Music className="h-3.5 w-3.5" /> En cours
          </p>
          {channels.length > 0 && (
            <button
              type="button"
              onClick={() => run(stopAll(cid))}
              className="font-mono text-[10px] text-vellum-400 uppercase hover:text-wax-400"
            >
              Tout arrêter
            </button>
          )}
        </div>
        {music.length === 0 ? (
          <p className="text-xs text-vellum-400">
            Silence. Lance une piste ci-dessous : toute la table l’entend.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {music.map((c) => (
              <NowPlaying key={c.id} id={c.id} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Playlists">
        <p className="label-mono mb-2 flex items-center gap-1.5 text-wax-400">
          <ListMusic className="h-3.5 w-3.5" /> Playlists
        </p>
        <div className="flex flex-col gap-3">
          {playlists.map((p) => (
            <PlaylistBlock key={p.id} pl={p} />
          ))}
        </div>
        <form
          className="mt-3 flex flex-col gap-2 border-t border-night-800 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            run(createPlaylist(cid, name, mode).then(() => setName('')));
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nouvelle playlist (Taverne, Combat…)"
            aria-label="Nom de la playlist"
            maxLength={80}
          />
          <div className="flex gap-2">
            <Select
              value={mode}
              onChange={(e) => setMode(e.target.value as PlaylistMode)}
              aria-label="Type de playlist"
              className="flex-1"
            >
              {PLAYLIST_MODES.map((m) => (
                <option key={m} value={m}>
                  {PLAYLIST_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
            <Button type="submit" size="sm" icon={<Plus className="h-3.5 w-3.5" />} disabled={!name.trim()}>
              Créer
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

function NowPlaying({ id }: { id: string }) {
  const { cid } = useTable();
  const { channels, playlists, player } = useSound();
  const c = channels.find((x) => x.id === id);
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!c) return null;
  const st = player.status(id);
  const pl = playlists.find((p) => p.id === c.playlistId);
  const pct = st?.duration ? Math.min(100, (st.position / st.duration) * 100) : 0;
  return (
    <li className="cut-sm flex flex-col gap-1 bg-night-800/70 px-2.5 py-2" aria-label={`Canal ${c.name}`}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() =>
            run(c.playing ? pauseChannel(cid, id, st?.position ?? c.offset) : resumeChannel(cid, id))
          }
          aria-label={c.playing ? `Pause ${c.name}` : `Reprendre ${c.name}`}
          className="flex h-7 w-7 shrink-0 items-center justify-center bg-wax-600 text-vellum-50 hover:bg-wax-500"
        >
          {c.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-vellum-100">{c.name}</p>
          <p className="truncate font-mono text-[10px] text-vellum-400">
            {pl?.name ?? 'Effet'} · {fmtTime(st?.position)} / {fmtTime(st?.duration)}
            {st?.failed && <span className="text-wax-300"> · fichier illisible</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={() => run(stopChannel(cid, id))}
          aria-label={`Arrêter ${c.name}`}
          className="p-1 text-vellum-400 hover:text-wax-400"
        >
          <Square className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="h-0.5 bg-night-700">
        <div
          className="h-full bg-ochre-400 transition-[width] duration-1000 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
      <VolumeSlider
        value={c.volume}
        label={`Volume de ${c.name}`}
        onCommit={(v) => run(setChannelVolume(cid, id, v))}
      />
    </li>
  );
}

function PlaylistBlock({ pl }: { pl: WithId<Playlist> }) {
  const { cid } = useTable();
  const { channels } = useSound();
  const [open, setOpen] = useState(pl.tracks.length === 0);
  const [picking, setPicking] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const tracksRef = useRef(pl.tracks);
  tracksRef.current = pl.tracks;
  const Icon = MODE_ICON[pl.mode];
  const playing = channels.find((c) => c.id === pl.id);
  const sfx = pl.mode === 'sfx';

  const start = () => {
    if (!pl.tracks.length) return;
    const i = pl.mode === 'shuffle' ? Math.floor(Math.random() * pl.tracks.length) : 0;
    const t = pl.tracks[i];
    if (t) run(playTrack(cid, pl.id, pl, t));
  };

  return (
    <div className="panel flex flex-col [--cut:10px] [--fill:var(--color-night-850)]">
      <div className="flex items-center gap-2 px-2.5 py-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={`${open ? 'Replier' : 'Déplier'} ${pl.name}`}
          className="p-0.5 text-vellum-400 hover:text-vellum-50"
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} />
        </button>
        <Icon className={cn('h-3.5 w-3.5 shrink-0', playing ? 'text-ochre-400' : 'text-vellum-400')} />
        <p className="min-w-0 flex-1 truncate font-display text-[15px] text-vellum-50">{pl.name}</p>
        <span className="font-mono text-[10px] text-vellum-400">{pl.tracks.length}</span>
        {!sfx &&
          (playing ? (
            <button
              type="button"
              onClick={() => run(stopChannel(cid, pl.id))}
              aria-label={`Arrêter la playlist ${pl.name}`}
              className="flex h-7 w-7 items-center justify-center bg-night-700 text-ochre-400 hover:text-vellum-50"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              disabled={!pl.tracks.length}
              aria-label={`Jouer la playlist ${pl.name}`}
              className="flex h-7 w-7 items-center justify-center bg-night-700 text-wax-400 hover:bg-wax-500 hover:text-vellum-50 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
            </button>
          ))}
      </div>
      {open && (
        <div className="flex flex-col gap-2 border-t border-night-800 px-2.5 py-2">
          <div className="flex items-center gap-2">
            <Select
              value={pl.mode}
              onChange={(e) => run(updatePlaylist(cid, pl.id, { mode: e.target.value as PlaylistMode }))}
              aria-label={`Type de ${pl.name}`}
              className="h-8 flex-1 text-xs"
            >
              {PLAYLIST_MODES.map((m) => (
                <option key={m} value={m}>
                  {PLAYLIST_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
            <VolumeSlider
              value={pl.volume}
              label={`Volume de la playlist ${pl.name}`}
              onCommit={(v) => run(updatePlaylist(cid, pl.id, { volume: v }))}
              className="w-24"
            />
          </div>
          {pl.tracks.length === 0 && (
            <p className="text-xs text-vellum-400">
              Ajoute des fichiers audio de la bibliothèque (MP3, OGG, WAV…).
            </p>
          )}
          <ul className="flex flex-col">
            {pl.tracks.map((t) => {
              const current = playing?.trackId === t.id;
              return (
                <li key={t.id} className="group flex items-center gap-2 border-t border-night-800 py-1">
                  <button
                    type="button"
                    onClick={() => run(playTrack(cid, pl.id, pl, t))}
                    aria-label={sfx ? `Déclencher ${t.name}` : `Jouer ${t.name}`}
                    className={cn(
                      'cut-sm flex h-6 w-6 shrink-0 items-center justify-center',
                      current
                        ? 'bg-ochre-400 text-night-950'
                        : 'bg-night-800 text-wax-400 hover:bg-wax-500 hover:text-vellum-50',
                    )}
                  >
                    {sfx ? <Zap className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  </button>
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-sm',
                      current ? 'text-ochre-400' : 'text-vellum-200',
                    )}
                  >
                    {t.name}
                  </span>
                  <span className="font-mono text-[10px] text-vellum-400">{fmtTime(t.duration)}</span>
                  <VolumeSlider
                    value={t.volume}
                    label={`Volume de ${t.name}`}
                    onCommit={(v) =>
                      run(
                        updatePlaylist(cid, pl.id, {
                          tracks: tracksRef.current.map((x) => (x.id === t.id ? { ...x, volume: v } : x)),
                        }),
                      )
                    }
                    className="w-14"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      run(
                        updatePlaylist(cid, pl.id, {
                          tracks: tracksRef.current.filter((x) => x.id !== t.id),
                        }),
                      )
                    }
                    aria-label={`Retirer ${t.name}`}
                    className="p-0.5 text-vellum-400 opacity-0 group-hover:opacity-100 hover:text-wax-300 focus:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setPicking(true)}
            >
              Ajouter des pistes
            </Button>
            <span className="flex-1" />
            {confirmDel ? (
              <>
                <button
                  type="button"
                  onClick={() => run(deletePlaylist(cid, pl.id))}
                  className="font-mono text-[10px] text-wax-300 uppercase hover:text-vellum-50"
                >
                  Confirmer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDel(false)}
                  className="font-mono text-[10px] text-vellum-400 uppercase"
                >
                  Annuler
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDel(true)}
                aria-label={`Supprimer la playlist ${pl.name}`}
                className="p-1 text-vellum-400 hover:text-wax-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
      <AssetPickerDialog
        cid={cid}
        open={picking}
        onOpenChange={setPicking}
        kinds={['audio']}
        multiple
        title={`Pistes de « ${pl.name} »`}
        onPick={(a) => {
          const tracks = [
            ...tracksRef.current,
            {
              id: newTrackId(),
              assetId: a.id,
              name: a.name.replace(/\.[a-z0-9]+$/i, ''),
              url: a.url,
              volume: 1,
              duration: a.duration,
            },
          ];
          tracksRef.current = tracks;
          run(updatePlaylist(cid, pl.id, { tracks }).then(() => toast.success(`« ${a.name} » ajouté.`)));
        }}
      />
    </div>
  );
}
