import { AssetBrowser } from '@/features/assets/AssetBrowser';
import { useCampaignContext } from '@/features/campaigns/hooks';
import { PageHeader } from '@/ui/PageHeader';

export function Library() {
  const { campaign } = useCampaignContext();
  return (
    <>
      <PageHeader
        eyebrow="Cabinet du cartographe"
        title="Bibliothèque"
        description="Cartes, tokens, modèles 3D, ambiances et documents. Invisible pour les joueurs tant que tu ne les utilises pas en jeu."
      />
      <AssetBrowser cid={campaign.id} />
    </>
  );
}
