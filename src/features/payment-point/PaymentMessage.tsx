import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useEffect, useState } from 'react';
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
type CardProps = { onAvailability?: (id?: string) => void; origin?: import('./chatQr').OriginChat; image?: boolean; id: string; onDecline?: () => Promise<boolean> };
export function PaymentMessage({ id, onDecline, origin, image, onAvailability }: CardProps & { content: string }) {
  return <WalletAccessGate silent><OrderCard key={id} id={id} image={image} onAvailability={onAvailability} origin={origin} onDecline={onDecline} /></WalletAccessGate>;
}
function OrderCard({ id, onDecline, origin, image, onAvailability }: CardProps) {
  const locale = useUiLocale();
  const [, expire] = useState(0);
  const [reply, setReply] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const copy = useReceiveLabels();
  const { user } = useAuth();
  const { data: order, isError, refetch } = useQuery({
    queryKey: ['payment-message', user?.id, id],
    queryFn: () => paymentAction<PaymentOrder>('view', id),
    refetchInterval: query => query.state.data?.status === 'pending' && Date.parse(query.state.data.expires_at) > Date.now() ? 15000 : false,
  });
  useEffect(() => {
    if (order?.status !== 'pending') return;
    const delay = Date.parse(order.expires_at) - Date.now();
    if (!(delay > 0) || delay > 2147483000) return;
    const timer = setTimeout(() => expire(v => v + 1), delay + 10);
    return () => clearTimeout(timer);
  }, [order?.expires_at, order?.status]);
  const available = !isError && order?.id === id && order.status === 'pending' && !order.own &&
    order.seller_id !== user?.id && Date.parse(order.expires_at) > Date.now();
  useEffect(() => {
    onAvailability?.(available ? id : undefined);
    return () => onAvailability?.(undefined);
  }, [available, id, onAvailability]);
  if (isError) return <button type="button" onClick={() => void refetch()}>{uiText("Pedido indisponível · Tentar novamente")}</button>;
  if (!order || order.id !== id) return <p>{uiText("Verificação do pedido…")}</p>;
  const paid = ['paid', 'confirmed'].includes(order.status);
  const pending = order.status === 'pending' && Date.parse(order.expires_at) > Date.now();
  const own = order.own || user?.id === order.seller_id;
  const state = paid ? uiText('Pagamento simulado concluído') : pending ? copy.awaiting :
    order.status === 'cancelled' ? uiText('Cancelado') : order.status === 'refunded' ? uiText('Reembolsado') :
    ['expired', 'pending'].includes(order.status) ? uiText('Expirado') : uiText('Indisponível');
  return <div className="space-y-2 py-1">
    <p className="text-sm font-medium">{paid ? uiText("Comprovativo · TESTE") : copy.testRequest}</p>
    <p>{order.seller_name || uiText("Carteira …") + order.seller_id.slice(-6)} · {money(order.amount)}</p>
    <p className="break-words text-xs">{uiText("Motivo:")} {order.description}</p>
    {pending && <p className="text-xs">{uiText("Válido até {{date}}", { date: new Date(order.expires_at).toLocaleString(locale, { timeZone: 'Africa/Luanda' }) })} (Luanda)</p>}
    <p role="status">{state} · {uiText("Valores simulados")}</p>
    {origin && origin.sender !== order.seller_id && pending && <p>{uiText("O beneficiário é diferente de quem enviou a mensagem. Confirme o nome.")}</p>}
    <Link state={{ receiptOrigin: pending && origin?.sender === order.seller_id ? origin : undefined }} className="inline-flex rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground" to={`/payment-point/${id}`}>
      {paid ? uiText("Ver comprovativo") : pending && !own ? (image ? uiText("Pagar com MASSA · Simulação") : uiText("Pagar agora")) : copy.view}
    </Link>
    {pending && !own && onDecline && <button type="button" className="ml-2 p-2 underline" disabled={reply === 'sending' || reply === 'sent'}
      onClick={async () => {
        if (!window.confirm(uiText('Enviar a recusa nesta conversa? O pedido continua válido.'))) return;
        setReply('sending');
        try { setReply(await onDecline() ? 'sent' : 'failed'); }
        catch { setReply('failed'); }
      }}>{reply === "sending" ? uiText("A enviar…") : reply === "sent" ? uiText("Recusa enviada") : reply === "failed" ? uiText("Tentar recusar novamente") : uiText("Recusar")}</button>}
  </div>;
}
