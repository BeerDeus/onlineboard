import { AssetBrowser } from '@/features/assets/AssetBrowser';
import { useCampaignContext } from '@/features/campaigns/hooks';

export function Library() {
  const { campaign } = useCampaignContext();
  return <AssetBrowser cid={campaign.id} />;
}
