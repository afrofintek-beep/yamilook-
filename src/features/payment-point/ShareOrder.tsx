import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { money, orderLink, paymentAction, type Overview, type PaymentOrder } from './api';

export function shareKind(order: PaymentOrder, uid: string, now = Date.now()) {
  if (!uid || !order.id) return null;
  if (order.status === 'paid' && (order.seller_id === uid || order.buyer_id === uid)) return 'receipt';
  if (order.status === 'pending' && order.seller_id === uid && Date.parse(order.expires_at) > now) return 'request';
  return null;
}

async function loadShareable(id: string, uid: string) {
  const order = await paymentAction<PaymentOrder>('view', id);
  // The public view deliberately omits the payer. Verify ownership in the private history.
  if (order.status !== 'paid' || order.seller_id === uid || order.buyer_id) return order;
  const summary = await paymentAction<Overview>('overview');
  const receipt = summary.orders.find(item => item.id === id && item.buyer_id === uid && item.status === 'paid');
  return receipt || order;
}

export function ShareOrder({ id, recipient, send, disabled }: {
  id: string; recipient?: string; disabled: boolean;
  send: (content: string, request: boolean) => Promise<void>;
}) {
  useUiLocale();
  const { user } = useAuth();
  const uid = user?.id || '';
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = useQuery({
    queryKey: ['share-order', uid, id],
    queryFn: () => loadShareable(id, uid),
    enabled: !!uid && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
    retry: false, gcTime: 0,
  });
  const order = query.data;
  const kind = order && shareKind(order, uid);
  if (query.isLoading) return <p role="status">{uiText("A verificar pedido…")}</p>;
  if (!order || order.id !== id || !kind || query.isError) return <p role="alert">{uiText("Este pedido não está disponível para partilha nesta conta.")}</p>;
  async function confirmShare() {
    if (disabled || lock.current || !order || !kind) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const fresh = await loadShareable(id, uid);
      if (!active.current) return;
      if (fresh.id !== id || shareKind(fresh, uid) !== kind || fresh.amount !== order.amount ||
          fresh.description !== order.description || fresh.seller_id !== order.seller_id) {
        setError(uiText("O pedido mudou. Volte à carteira para verificar o estado."));
        return;
      }
      const request = kind === 'request';
      const heading = request ? 'Pedido de pagamento · TESTE' : 'Comprovativo de pagamento · TESTE';
      // Both production clients already accept the canonical Yamilook order URL.
      const link = ['www.kosolola.com', 'kosolola.com', 'www.yamilook.com', 'yamilook.com'].includes(window.location.hostname)
        ? 'https://www.yamilook.com/payment-point/' + id : orderLink(id);
      await send([heading, fresh.description, money(fresh.amount), (request ? 'Pagar pedido: ' : 'Ver comprovativo: ') + link].join('\n'), request);
    } catch { setError(uiText("Não foi possível confirmar o envio. Verifique a conversa antes de repetir.")); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="grid gap-3">
    <p>{uiText("Para {{recipient}}", { recipient: recipient || uiText("esta conversa") })} · {uiText("Valores simulados")}</p>
    <strong>{money(order.amount)}</strong><p className="break-words">{order.description}</p>
    {error && <p role="alert">{error}</p>}
    <Button disabled={busy || disabled} onClick={confirmShare}>{kind === 'request' ? uiText("Enviar pedido") : uiText("Enviar comprovativo")}</Button>
  </div>;
}
