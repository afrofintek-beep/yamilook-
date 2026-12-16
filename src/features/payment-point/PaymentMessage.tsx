import { useState } from 'react';
import { useReceiveLabels } from './receive-labels';
import { WalletAccessGate } from './WalletAccess';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { money, paymentAction, type PaymentOrder, parseOrderLink } from './api';

export function paymentIdFromMessage(content: string | null): string | null {
  if (!content || !/^(Pedido|Comprovativo) de pagamento · TESTE\n/.test(content)) return null;
  const link = content.split('\n').at(-1)?.replace(/^(Pagar pedido|Ver comprovativo): /, '');
  try { return link ? parseOrderLink(link) : null; } catch { return null; }
}
type CardProps = { id: string; onDecline?: () => Promise<boolean> };
export function PaymentMessage({ id, onDecline }: CardProps & { content: string }) {
  return <WalletAccessGate silent><OrderCard key={id} id={id} onDecline={onDecline} /></WalletAccessGate>;
}
function OrderCard({ id, onDecline }: CardProps) {
  const [reply, setReply] = useState('');
  const copy = useReceiveLabels();
  const { user } = useAuth();
  const { data: order, isError, refetch } = useQuery({
    queryKey: ['payment-message', user?.id, id],
    queryFn: () => paymentAction<PaymentOrder>('view', id),
    refetchInterval: query => query.state.data?.status === 'pending' && Date.parse(query.state.data.expires_at) > Date.now() ? 15000 : false,
  });
  if (isError) return <button type="button" onClick={() => void refetch()}>Pedido indisponível · Tentar novamente</button>;
  if (!order || order.id !== id) return <p>Verificação do pedido…</p>;
  const paid = ['paid', 'confirmed'].includes(order.status);
  const pending = order.status === 'pending' && Date.parse(order.expires_at) > Date.now();
  const own = order.own || user?.id === order.seller_id;
  const state = paid ? 'Pago em teste' : pending ? 'A aguardar pagamento' :
    order.status === 'cancelled' ? 'Cancelado' : order.status === 'refunded' ? 'Reembolsado' :
    ['expired', 'pending'].includes(order.status) ? 'Expirado' : 'Indisponível';
  return <div className="space-y-2 py-1">
    <p className="text-sm font-medium">{paid ? 'Comprovativo · TESTE' : copy.testRequest}</p>
    <p>{order.seller_name || 'Carteira …' + order.seller_id.slice(-6)} · {money(order.amount)}</p>
    <p className="break-words text-xs">Motivo: {order.description}</p>
    {pending && <p className="text-xs">Até {new Date(order.expires_at).toLocaleString('pt-AO', { timeZone: 'Africa/Luanda' })} (Luanda)</p>}
    <p role="status">{state} · Valores simulados</p>
    <Link className="inline-flex rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground" to={`/payment-point/${id}`}>
      {paid ? 'Ver comprovativo' : pending && !own ? 'Pagar agora' : copy.view}
    </Link>
    {pending && !own && onDecline && <button type="button" className="ml-2 p-2 underline" disabled={reply === 'A enviar…' || reply === 'Recusa enviada'}
      onClick={async () => {
        if (!window.confirm('Enviar a recusa nesta conversa? O pedido continua válido.')) return;
        setReply('A enviar…');
        try { setReply(await onDecline() ? 'Recusa enviada' : 'Tentar recusar novamente'); }
        catch { setReply('Tentar recusar novamente'); }
      }}>{reply || 'Recusar'}</button>}
  </div>;
}
