import { Link, useNavigate, useParams } from 'react-router-dom';
import { CreatePostSheet } from '@/components/feed/CreatePostSheet';
import { Button } from '@/components/ui/button';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { publicAfrolocUrl } from './public-afroloc';

export default function ShareAfrolocToYamilook() {
  useUiLocale();
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const url = publicAfrolocUrl(code);

  if (!url) return <main className="space-y-4 p-6">
    <p role="alert">{uiText('Ligação inválida.')}</p>
    <Button asChild><Link to="/feed">YAMILOOK</Link></Button>
  </main>;

  return <CreatePostSheet
    key={url}
    open
    initialContent={url}
    onOpenChange={open => { if (!open) navigate('/feed', { replace: true }); }}
  />;
}
