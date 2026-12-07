import { SYSTEM_TEMPLATES } from '@onlineboard/shared';
import { BookOpen, Box, Dices, Map as MapIcon, Music, ScrollText, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { SessionPanel } from '@/features/session/SessionPanel';
import { formatDate } from '@/lib/format';
import { Badge } from '@/ui/Badge';

function Workshop({
  icon,
  title,
  text,
  phase,
  to,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  phase?: string;
  to?: string;
}) {
  const body = (
    <>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink-800 text-gold-400">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="font-sans text-sm font-semibold text-ink-100">{title}</h3>
          {phase ? <Badge>{phase}</Badge> : <Badge tone="moss">Disponible</Badge>}
        </div>
        <p className="mt-0.5 text-xs text-ink-400">{text}</p>
      </div>
    </>
  );
  if (to) {
    return (
      <Link
        to={to}
        className="surface flex gap-3 p-4 transition-all hover:border-gold-500/40 hover:shadow-[var(--shadow-glow)]"
      >
        {body}
      </Link>
    );
  }
  return <div className="surface flex gap-3 p-4 opacity-70">{body}</div>;
}

export function Overview() {
  const { campaign, isGM } = useCampaignContext();
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <SessionPanel />
        <section className="surface p-5">
          <h2 className="mb-3 text-lg text-gold-300">Le pitch</h2>
          {campaign.description ? (
            <p className="text-sm leading-relaxed whitespace-pre-line text-ink-300">{campaign.description}</p>
          ) : (
            <p className="text-sm text-ink-400 italic">
              {isGM
                ? 'Ajoute un pitch dans les paramètres pour donner envie à tes joueurs.'
                : 'Le MJ garde le mystère…'}
            </p>
          )}
        </section>
        {isGM && (
          <section>
            <h2 className="mb-3 text-lg text-ink-100">Ateliers du MJ</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Workshop
                icon={<MapIcon className="h-5 w-5" />}
                title="Cartes & scènes"
                text="Cartes du monde, tuiles, grille, brouillard."
                phase="Phase 2"
              />
              <Workshop
                icon={<Box className="h-5 w-5" />}
                title="Bibliothèque"
                text="Images, modèles 3D, sons, documents."
                to="library"
              />
              <Workshop
                icon={<Dices className="h-5 w-5" />}
                title="Système de règles"
                text="Caractéristiques, formules, dés, fiches."
                phase="Phase 3"
              />
              <Workshop
                icon={<Users className="h-5 w-5" />}
                title="Personnages & PNJ"
                text="Fiches, bestiaire, création guidée."
                phase="Phase 3"
              />
              <Workshop
                icon={<ScrollText className="h-5 w-5" />}
                title="Scénario"
                text="Chapitres, scènes, embranchements."
                phase="Phase 4"
              />
              <Workshop
                icon={<BookOpen className="h-5 w-5" />}
                title="Journal"
                text="Notes, handouts, révélations."
                phase="Phase 4"
              />
              <Workshop
                icon={<Music className="h-5 w-5" />}
                title="Ambiance sonore"
                text="Playlists synchronisées."
                phase="Phase 5"
              />
            </div>
          </section>
        )}
      </div>
      <aside className="flex flex-col gap-4">
        <section className="surface p-5 text-sm">
          <h2 className="mb-3 text-lg text-ink-100">En bref</h2>
          <dl className="grid grid-cols-2 gap-y-2">
            <dt className="text-ink-400">Joueurs</dt>
            <dd className="text-right text-ink-100">
              {campaign.playerCount} / {campaign.maxPlayers}
            </dd>
            <dt className="text-ink-400">Système</dt>
            <dd className="text-right text-ink-100">{SYSTEM_TEMPLATES[campaign.system.template].label}</dd>
            <dt className="text-ink-400">Créée le</dt>
            <dd className="text-right text-ink-100">{formatDate(campaign.createdAt)}</dd>
          </dl>
        </section>
      </aside>
    </div>
  );
}
