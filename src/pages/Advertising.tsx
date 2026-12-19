import { AdsDashboard } from '@/components/advertising/AdsDashboard';
import { canUsePaidPromotions } from '@/lib/paid-promotions';
import { Navigate, useNavigate } from 'react-router-dom';

export default function Advertising() {
  const navigate = useNavigate();

  if (!canUsePaidPromotions()) {
    return <Navigate to="/discover" replace />;
  }

  return (
    <AdsDashboard onBack={() => navigate(-1)} />
  );
}
