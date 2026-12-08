import { SYSTEM_TEMPLATES } from '@onlineboard/shared';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { SessionPanel } from '@/features/session/SessionPanel';
import { formatDate } from '@/lib/format';
import { Eyebrow } from '@/ui/Eyebrow';

/** `TABLE` = lien vers la table plein ecran de la campagne. */
const WORKSHOPS: Array<{ title: string; text: string; to?: string; phase?: string }> = [
  { title: 'Bibliothèque', text: 'Images, cartes, modèles 3D, sons et documents.', to: 'library' },
  {
    title: 'Cartes & scènes',
    text: 'Cartes du monde, tuiles, grille, brouillard de guerre.',
    phase: 'Phase 2',
  },
  {
    title: 'Système de règles',
    text: 'Caractéristiques, formules, dés, fiches sur mesure.',
    phase: 'Phase 3',
  },
  { title: 'Personnages & PNJ', text: 'Fiches, bestiaire, création de personnage guidée.', phase: 'Phase 3' },
  { title: 'Scénario', text: 'Chapitres, scènes narratives, embranchements.', phase: 'Phase 4' },
  { title: 'Journal & documents', text: 'Notes, handouts, révélations progressives.', phase: 'Phase 4' },
  { title: 'Ambiance sonore', text: 'Playlists et effets synchronisés.', phase: 'Phase 5' },
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

function Ledger({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="flex flex-col gap-2.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline gap-2">
          <dt className="flex flex-1 items-baseline gap-2 text-vellum-400">
            {k}
            <span aria-hidden className="mb-1 flex-1 border-b border-dotted border-night-600" />
          </dt>
          <dd className="font-mono text-[13px] text-vellum-100">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Overview() {
  const { campaign, isGM, members } = useCampaignContext();
  const pitch = campaign.description.trim();

  return (
    <div className="flex flex-col gap-12">
      <SessionPanel />

      <div className="grid gap-10 xl:grid-cols-[1fr_18rem]">
        <section>
          <Eyebrow index="§">Le pitch</Eyebrow>
          {pitch ? (
            <p className="mt-4 max-w-3xl text-lg leading-relaxed whitespace-pre-line text-vellum-200 first-letter:float-left first-letter:mt-1 first-letter:mr-3 first-letter:font-display first-letter:text-6xl first-letter:leading-[0.8] first-letter:text-wax-400">
              {pitch}
            </p>
          ) : (
            <p className="mt-4 font-display text-xl text-vellum-400 italic">
              {isGM
                ? 'Ajoute un pitch dans les paramètres pour donner envie à tes joueurs.'
                : 'Le MJ garde le mystère…'}
            </p>
          )}
        </section>
        <aside>
          <Eyebrow index="#">Registre</Eyebrow>
          <div className="mt-4">
            <Ledger
              rows={[
                ['Joueurs', `${campaign.playerCount} / ${campaign.maxPlayers}`],
                ['Membres', String(members.length)],
                ['Système', SYSTEM_TEMPLATES[campaign.system.template].label],
                ['Fondée le', formatDate(campaign.createdAt)],
              ]}
            />
          </div>
        </aside>
      </div>

      {isGM && (
        <section>
          <Eyebrow index="✦">Atlas du MJ</Eyebrow>
          <ol className="mt-4 border-t border-night-700">
            {WORKSHOPS.map((w, i) => {
              const row = (
                <>
                  <span className="w-10 font-display text-xl text-wax-400 italic">{ROMAN[i]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg text-vellum-50">{w.title}</span>
                    <span className="block text-sm text-vellum-400">{w.text}</span>
                  </span>
                  {w.to ? (
                    <span className="label-mono flex items-center gap-1 text-verdigris-400">
                      Ouvrir <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  ) : (
                    <span className="label-mono">{w.phase}</span>
                  )}
                </>
              );
              return (
                <li key={w.title} className="border-b border-night-700">
                  {w.to ? (
                    <Link
                      to={w.to === 'TABLE' ? `/play/${campaign.id}` : w.to}
                      className="flex items-center gap-4 px-2 py-4 transition-colors hover:bg-night-850 hover:shadow-[inset_3px_0_0_var(--color-wax-400)]"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-4 px-2 py-4 opacity-60">{row}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
