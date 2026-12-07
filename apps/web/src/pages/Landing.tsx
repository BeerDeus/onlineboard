import { Map as MapIcon, ScrollText, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { GoogleButton } from '@/features/auth/GoogleButton';
import { useAuth } from '@/features/auth/store';
import { Logo } from '@/ui/Logo';
import { FullPageSpinner } from '@/ui/Spinner';

function Feature({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="surface p-5 text-left transition-shadow hover:shadow-[var(--shadow-glow)]">
      <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gold-500/10 text-gold-400">
        {icon}
      </div>
      <h3 className="mb-1 text-base text-ink-100">{title}</h3>
      <p className="text-sm leading-relaxed text-ink-400">{children}</p>
    </div>
  );
}

export function Landing() {
  const status = useAuth((s) => s.status);
  const [params] = useSearchParams();
  const from = params.get('from');
  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'signedIn') return <Navigate to={from?.startsWith('/') ? from : '/app'} replace />;

  return (
    <div className="flex min-h-full flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center px-6 py-5">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
        <p className="mb-4 text-xs tracking-[0.3em] text-gold-400/80 uppercase">
          Table de jeu de rôle en ligne
        </p>
        <h1 className="max-w-3xl text-4xl leading-tight font-bold sm:text-6xl">
          <span className="gold-text">Forgez vos mondes.</span>
          <br />
          <span className="text-ink-100">Jouez ensemble.</span>
        </h1>
        <p className="mt-6 max-w-xl text-base text-ink-300 sm:text-lg">
          Le MJ façonne cartes, personnages, règles et scénarios. Les joueurs rejoignent d’un lien et vivent
          l’aventure en temps réel.
        </p>
        <div className="mt-10 flex flex-col items-center gap-3">
          <GoogleButton />
          {from?.startsWith('/join/') && (
            <p className="text-sm text-gold-300">Connecte-toi pour rejoindre la campagne qui t’attend.</p>
          )}
        </div>
        <div className="divider-ornament my-16 max-w-3xl" />
        <div className="grid w-full max-w-5xl gap-4 sm:grid-cols-3">
          <Feature icon={<MapIcon className="h-5 w-5" />} title="Cartes & scènes">
            Importez vos cartes, tuiles et modèles 3D, révélez le monde au fil de l’exploration.
          </Feature>
          <Feature icon={<ScrollText className="h-5 w-5" />} title="Vos propres règles">
            Caractéristiques, formules, dés, fiches : chaque campagne a son système, sans limite.
          </Feature>
          <Feature icon={<Users className="h-5 w-5" />} title="Temps réel">
            Tokens, jets de dés, chat et ambiance sonore synchronisés pour toute la table.
          </Feature>
        </div>
      </main>
    </div>
  );
}
