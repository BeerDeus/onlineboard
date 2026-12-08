import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { EmptyState } from './EmptyState';

/** Pages d'atelier reservees au MJ (les regles Firestore refusent de toute facon la lecture). */
export function GMOnly({ children }: { children: ReactNode }) {
  const { isGM } = useCampaignContext();
  if (isGM) return <>{children}</>;
  return (
    <EmptyState
      icon={<Lock />}
      title="Atelier du MJ"
      description="Cette partie de la campagne est réservée au maître du jeu."
    />
  );
}
