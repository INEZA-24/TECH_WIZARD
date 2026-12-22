import { AchievementManager } from '../../../components/admin/achievement-manager';
import { listCertificateAssets } from '../../../lib/certificate-assets';

export default async function AchievementsPage() {
  const assets = await listCertificateAssets();
  return <AchievementManager files={assets.map(asset => asset.filename)} />;
}
