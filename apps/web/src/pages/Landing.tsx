import { Navigate, useSearchParams } from 'react-router';
import { GoogleButton } from '@/features/auth/GoogleButton';
import { useAuth } from '@/features/auth/store';
import { Logo } from '@/ui/Logo';
import { FullPageSpinner } from '@/ui/Spinner';

/** Carte stylisee : lignes de niveau, itineraire en pointilles, rose des vents, reperes. */
function MapIllustration() {
  return (
    <svg viewBox="0 0 520 560" className="h-auto w-full" role="img" aria-label="Carte d’un monde imaginaire">
      <defs>
        <clipPath id="frame">
          <path d="M28 0H520V532L492 560H0V28Z" />
        </clipPath>
        <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="#24332d" strokeWidth="1" />
        </pattern>
      </defs>
      <g clipPath="url(#frame)">
        <rect width="520" height="560" fill="#0f1614" />
        <rect width="520" height="560" fill="url(#hatch)" opacity="0.6" />
        {/* masse continentale */}
        <path
          d="M70 140C120 80 220 70 290 98s170 10 190 90-30 120-10 190-60 140-170 130-150-60-200-120S20 200 70 140Z"
          fill="#18231f"
          stroke="#52665d"
        />
        {[0.86, 0.72, 0.58, 0.44, 0.3].map((k, i) => (
          <path
            key={k}
            d="M70 140C120 80 220 70 290 98s170 10 190 90-30 120-10 190-60 140-170 130-150-60-200-120S20 200 70 140Z"
            fill="none"
            stroke={i === 2 ? '#8b8471' : '#34473f'}
            strokeWidth={i === 2 ? 1.2 : 0.8}
            transform={`translate(${260 * (1 - k) + 20 * i} ${300 * (1 - k) - 10 * i}) scale(${k})`}
          />
        ))}
        {/* itineraire */}
        <path
          d="M118 400C160 360 150 300 210 280s90-60 150-40 70 70 40 120"
          fill="none"
          stroke="#dc4f2f"
          strokeWidth="2"
          strokeDasharray="2 7"
          strokeLinecap="round"
        />
        {[
          [118, 400, 'Port-Brume'],
          [210, 280, 'Valcendre'],
          [360, 240, 'Les Crocs'],
          [400, 360, 'Tour d’Ossian'],
        ].map(([x, y, label], i) => (
          <g key={label as string} transform={`translate(${x} ${y})`}>
            <rect
              x="-5"
              y="-5"
              width="10"
              height="10"
              transform="rotate(45)"
              fill={i === 1 ? '#dc4f2f' : '#ebe2cd'}
            />
            <text x="12" y="4" fill="#ebe2cd" fontFamily="IBM Plex Mono" fontSize="11" letterSpacing="1.5">
              {(label as string).toUpperCase()}
            </text>
          </g>
        ))}
        {/* rose des vents */}
        <g transform="translate(440 470)" stroke="#b3a990" fill="none">
          <circle r="34" strokeOpacity="0.5" />
          <circle r="26" strokeDasharray="1 4" />
          <path d="M0-40 6-6 40 0 6 6 0 40-6 6-40 0-6-6Z" fill="#0a0f0e" />
          <path d="M0-40 6-6H-6Z" fill="#dc4f2f" stroke="none" />
          <text
            y="-46"
            fill="#b3a990"
            stroke="none"
            fontFamily="IBM Plex Mono"
            fontSize="10"
            textAnchor="middle"
          >
            N
          </text>
        </g>
        {/* graduation */}
        <g fill="#8b8471" fontFamily="IBM Plex Mono" fontSize="9">
          {Array.from({ length: 6 }, (_, i) => (
            <text key={i} x={36 + i * 90} y="548">
              {`${47 + i}°`}
            </text>
          ))}
        </g>
      </g>
      <path d="M28 0H520V532L492 560H0V28Z" fill="none" stroke="#34473f" />
      <path d="M36 8H512V528L488 552H8V36Z" fill="none" stroke="#24332d" />
    </svg>
  );
}

const FEATURES = [
  [
    'I',
    'Le monde du MJ',
    'Cartes, tuiles, modèles 3D, musiques : votre univers, importé et rangé en un glisser-déposer.',
  ],
  [
    'II',
    'Vos propres règles',
    'Caractéristiques, formules, dés : chaque campagne a son système, sans compromis.',
  ],
  [
    'III',
    'La table, ensemble',
    'Salle d’attente, lancement par le MJ, tokens et jets synchronisés en temps réel.',
  ],
] as const;

export function Landing() {
  const status = useAuth((s) => s.status);
  const [params] = useSearchParams();
  const from = params.get('from');
  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'signedIn') return <Navigate to={from?.startsWith('/') ? from : '/app'} replace />;

  return (
    <div className="flex min-h-full flex-col">
      <header className="mx-auto flex w-full max-w-[88rem] items-center justify-between px-6 py-6 sm:px-10">
        <Logo />
        <span className="label-mono hidden sm:block">Feuille 01 / Atlas des tables</span>
      </header>
      <main className="mx-auto grid w-full max-w-[88rem] flex-1 items-center gap-14 px-6 pb-10 sm:px-10 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="animate-rise">
          <p className="label-mono mb-6 text-wax-400">Jeu de rôle en ligne — pour les soirées entre amis</p>
          <h1 className="text-[clamp(2.8rem,7vw,6.2rem)] leading-[0.92] font-medium text-vellum-50">
            Dessinez le monde.
            <br />
            <em className="text-wax-400 [font-variation-settings:'SOFT'_100,'WONK'_1]">Laissez-les</em> s’y
            perdre.
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-vellum-300">
            Le MJ forge ses cartes, ses personnages et ses règles. Les joueurs rejoignent d’un lien,
            patientent en salle d’attente, puis entrent en jeu quand le rideau se lève.
          </p>
          <div className="mt-10 flex flex-col items-start gap-3">
            <GoogleButton />
            {from?.startsWith('/join/') ? (
              <p className="text-sm text-wax-300">Connecte-toi pour rejoindre la campagne qui t’attend.</p>
            ) : (
              <p className="label-mono">Connexion Google · gratuit · aucune installation</p>
            )}
          </div>
        </section>
        <section className="animate-rise [animation-delay:120ms]">
          <MapIllustration />
        </section>
      </main>
      <section className="mx-auto w-full max-w-[88rem] px-6 pb-16 sm:px-10">
        <div className="rule-double mb-10" />
        <div className="grid gap-10 sm:grid-cols-3 sm:gap-0">
          {FEATURES.map(([n, title, text], i) => (
            <div key={n} className={i > 0 ? 'sm:border-l sm:border-night-700 sm:pl-8' : 'sm:pr-8'}>
              <p className="font-display text-4xl text-wax-400 italic">{n}</p>
              <h3 className="mt-3 text-xl text-vellum-50">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-vellum-400">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
