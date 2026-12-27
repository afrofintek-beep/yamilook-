import { TapPanel, tapPilot } from './TapPanel';
import { walletServiceText } from './wallet-copy';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { AmountInput } from './AmountInput';
import { useReceiveLabels } from '@/features/payment-point/receive-labels';
import { useAppSurface } from '@/lib/app-surface';
import { ContactPicker, ReceiveOptions } from './ReceiveOptions';
import { useMessageNotification } from '@/hooks/useMessageNotification';
import { PaymentRejected } from './api';
import { WalletSessionConfirmation } from './WalletSessionConfirmation';
import { TransferSecurity, preferences } from './TransferSecurity';
import { Juntos, JuntosOrder } from './JuntosWallet';
import { WalletHeader, WalletNavigation } from './WalletNavigation';
import { useHiddenBalance } from './useHiddenBalance';
import { MovementHistory } from './MovementHistory';
import { WalletAccessManager } from './WalletAccess';
import { useCallback, useEffect, useRef, useState } from 'react';
import { queueReceipt, type OriginChat } from './chatQr';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Eye, EyeOff, ArrowDownLeft, Plus, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { paymentAction, money, parseAmount, orderLink, type Overview, type PaymentOrder } from './api';
import { RequestPayment } from './RequestPayment';
import { ScanPayment } from './ScanPayment';
import { AppyPaySandbox } from './AppyPaySandbox';
import { useAppyPayLabels } from './appypay-labels';
import type { AppyPayAttempt } from './appypay-api';
import { UnitelMoneySandbox } from './UnitelMoneySandbox';
import { useUnitelLabels } from './unitel-labels';
import type { UnitelAttempt } from './unitel-api';

function orderStatus(status: string) {
  switch (status) {
    case 'pending': return uiText('Pendente');
    case 'processing': return uiText('Em processamento');
    case 'completed': return uiText('Concluído');
    case 'rejected': return uiText('Rejeitado');
    case 'cancelled': return uiText('Cancelado');
    case 'paid': return uiText('Pagamento confirmado');
    case 'refunded': return uiText('Reembolsado');
    case 'expired': return uiText('Expirado');
    default: return uiText('Indisponível');
  }
}

const feeReferences = [
  { name: 'Angola · BFA Multicaixa', rate: '1,00', terms: 'TPA físico ou virtual. Tecto de 12.000,00 Kz.', url: 'https://www.bfa.ao/media/7597/contrato-de-adesao-ao-tpa.pdf' },
  { name: 'Angola · BFA conta simplificada', rate: '0,40', terms: 'Condição específica da conta simplificada.', url: 'https://www.bfa.ao/media/7597/contrato-de-adesao-ao-tpa.pdf' },
  { name: 'Quénia · M-PESA Business Till', rate: '0,50', terms: 'Máximo de 0,50% e 200,00 KSh por cobrança.', url: 'https://www.safaricom.co.ke/images/Downloads/the-mpesa-business-till-tariff.pdf' },
  { name: 'Gana · Paystack', rate: '1,95', terms: 'Processamento local por cartão, mobile money ou transferência.', url: 'https://support.paystack.com/en/articles/2130306' },
];

function CommissionBenchmark() {
  const [sale, setSale] = useState('10000');
  const [rate, setRate] = useState('1,00');
  const normalized = rate.trim().replace(',', '.');
  const basisPoints = Math.round(Number(normalized) * 100);
  let gross = 0;
  try { gross = parseAmount(sale); } catch { /* Field feedback below. */ }
  const validRate = /^\d{1,3}(\.\d{1,2})?$/.test(normalized) && basisPoints <= 10000;
  const fee = Math.round(gross * basisPoints / 10000);
  return <section className="rounded-xl border p-4 space-y-3">
    <h2 className="font-semibold">Simular comissão MASSA</h2>
    <p className="text-sm">Compare percentagens sobre vendas em kwanzas. A simulação exclui impostos, tectos e custos da AppyPay. Não altera cobranças.</p>
    <label className="block">Venda em Kz<AmountInput value={sale} onValueChange={setSale} /></label>
    <label className="block">Comissão do comerciante (%)<AmountInput suffix="%" value={rate} onValueChange={setRate} /></label>
    <div aria-live="polite">{!gross ? 'Introduza uma venda entre 0,01 e 1.000.000,00 Kz.' : !validRate ? 'Introduza uma percentagem entre 0 e 100, com até duas casas decimais.' :
      <><p>Comissão bruta · {money(fee)}</p><p>Comerciante recebe · {money(gross - fee)}</p></>}</div>
    <h3 className="font-medium">Referências de mercado</h3>
    {feeReferences.map(item => <div key={item.name} className="border-t pt-2 text-sm">
      <p>{item.name} · {item.rate}%</p><p>{item.terms}</p>
      <a className="underline" href={item.url} target="_blank" rel="noreferrer">Consultar tarifário</a>
      <Button variant="ghost" onClick={() => setRate(item.rate)}>Simular {item.rate}%</Button>
    </div>)}
  </section>;
}

export default function PaymentPoint() {
  const locale = useUiLocale();
  const { id } = useParams();
  const copy = useReceiveLabels();
  const appyCopy = useAppyPayLabels();
  const unitelCopy = useUnitelLabels();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') || 'wallet';
  const tab = ['wallet', 'movements', 'business', 'admin', 'juntos'].includes(requestedTab) ? requestedTab : 'wallet';
  const [hidden, setHidden] = useHiddenBalance();
  function selectTab(next: string) {
    if (id) navigate(`/payment-point?tab=${next}`);
    else setSearchParams({ tab: next });
  }
  const [activeAction, setActiveAction] = useState<'create' | 'scan' | 'topup' | 'withdraw'>('scan');
  function openDialog(next: typeof activeAction) {
    if (next === 'withdraw' && !destination.trim()) setDestination('Eu próprio');
    setActiveAction(next);
    setError('');
    setDialog(next);
  }
  const { user } = useAuth();
  const [outgoingBlocked, setOutgoingBlocked] = useState<boolean | null>(null);
  const [overview, setOverview] = useState<Overview>();
  const [order, setOrder] = useState<PaymentOrder>();
  const origin = useLocation().state?.receiptOrigin as OriginChat | undefined;
  const [sendReceipt, setSendReceipt] = useState(true);
  const receiptChat = origin && order && origin.order === order.id && order.id === id &&
    origin.sender === order.seller_id && !order.own && origin.sender !== user?.id &&
    /^[0-9a-f-]{36}$/i.test(origin.chat) && /^[0-9a-f-]{36}$/i.test(origin.message) ? origin : undefined;
  const [externalOrderBlocked, setExternalOrderBlocked] = useState(false);
  const [externalTopupBlocked, setExternalTopupBlocked] = useState(false);
  const [externalAttempt, setExternalAttempt] = useState<AppyPayAttempt | null>(null);
  const [unitelOrderBlocked, setUnitelOrderBlocked] = useState(false);
  const [unitelAttempt, setUnitelAttempt] = useState<UnitelAttempt | null>(null);
  const orderPaymentBlocked = externalOrderBlocked || unitelOrderBlocked;
  const { notifyMessage } = useMessageNotification();
  const pendingSellerOrder = useRef<string>();
  useEffect(() => {
    if (!order?.own || order.id !== id) return;
    if (order.status === 'pending') pendingSellerOrder.current = order.id;
    if (['paid', 'confirmed'].includes(order.status) && pendingSellerOrder.current === order.id) {
      pendingSellerOrder.current = undefined;
      const key = 'massa-receipt:' + order.id;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        notifyMessage();
      }
    }
  }, [order, id, notifyMessage]);
  const [dialog, setDialog] = useState<'create' | 'scan' | 'topup' | 'withdraw' | 'info' | 'security' | null>(() => {
    const action = searchParams.get('action');
    if (!id && action === 'split') return 'create';
    return !id && (action === 'scan' || action === 'create') ? action : null;
  });
  const [amount, setAmount] = useState('');
  const [destination, setDestination] = useState('');
  const [error, setError] = useState('');
  const [confirmSession, setConfirmSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const pendingKey = 'wallet-pending:' + user?.id;
  const actionLock = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const refresh = useCallback(async () => {
    const summary = await paymentAction<Overview>('overview');
    setOverview(summary);
    if (id) setOrder(await paymentAction<PaymentOrder>('view', id));
    return summary;
  }, [id]);
  const refreshAfterConfirmation = useCallback(async () => { await refresh(); }, [refresh]);
  useEffect(() => {
    let active = true;
    setOrder(undefined); setError(''); setOutgoingBlocked(null);
    const load = async () => {
      try {
        const [summary, security] = await Promise.all([
          paymentAction<Overview>('overview'), preferences(),
        ]);
        const selected = id ? await paymentAction<PaymentOrder>('view', id) : undefined;
        if (active) {
          const saved = sessionStorage.getItem(pendingKey);
          if (saved) {
            const { reference, action } = JSON.parse(saved);
            const operation = action === 'pay' ? 'payment' : action === 'withdraw' ? 'reserve' : 'refund';
            if (summary.entries.some(item => item.reference === reference && item.operation === operation)
                || (action === 'withdraw' && summary.withdrawals.some(item => item.id === reference))) {
              sessionStorage.removeItem(pendingKey);
              setUncertain(false);
            } else setUncertain(true);
          } else setUncertain(false);
          setOutgoingBlocked(security.blocked);
          setOverview(summary); setOrder(selected); setError(''); }
      } catch (e) { if (active) setError(walletServiceText(e)); }
    };
    void load(); const timer = setInterval(load, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [id,pendingKey]);
  async function run(action: string, reference?: string, cents?: number, text?: string) {
    if ((action === 'pay' || action === 'cancel') && orderPaymentBlocked) return;
    if (action === 'topup' && externalTopupBlocked) return;
    if (action === 'refund' && (['appypay', 'unitel'].includes(order?.payment_provider || '')
      || (externalAttempt?.order_id === order?.id && externalAttempt?.state === 'confirmed')
      || (unitelAttempt?.order_id === order?.id && unitelAttempt?.state === 'confirmed'))) return;
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); setError('');
    let submitted = false;
    try {
      if (action === 'pay' && (!order || order.id !== reference || order.own || order.status !== 'pending' ||
          !(Date.parse(order.expires_at) > Date.now()))) throw new Error('Pedido indisponível. Actualize a carteira.');
      if (action === 'pay' || action === 'withdraw' || action === 'refund') {
        const security = await preferences();
        setOutgoingBlocked(security.blocked);
        if (security.blocked) throw new Error('As saídas de dinheiro estão bloqueadas');
        const destination = action === 'withdraw' ? text?.trim() : action === 'refund' ? order?.buyer_id : order?.seller_id;
        const amount = action === 'withdraw' ? cents : order?.amount;
        if (!reference || !destination || !amount) throw new Error('Confirme o destino e o valor da operação.');
        const { authorizeDebit, WalletSessionVerificationRequired } = await import('./authorize');
        const saved = sessionStorage.getItem(pendingKey);
        const operation = JSON.stringify({action,reference,cents,text});
        if (saved && operation !== saved) throw new Error('Consulte primeiro o resultado da operação anterior.');
        try {
          await authorizeDebit({action, id:reference, amount, destination, currency:'AOA'});
        } catch (error) {
          if (error instanceof WalletSessionVerificationRequired) {
            setConfirmSession(true);
            return;
          }
          throw error;
        }
        sessionStorage.setItem(pendingKey,operation);
        submitted = true;
      }
      await paymentAction(action, reference, cents, text);
      if (submitted) { sessionStorage.removeItem(pendingKey); setUncertain(false); }
      submitted = false;
      requestId.current = crypto.randomUUID(); setDialog(null); setAmount(''); setDestination('');
      const fresh = await refresh();
      if (action === 'pay' && sendReceipt && receiptChat && user && reference === receiptChat.order &&
          fresh.orders.some(item => item.id === reference && item.status === 'paid' &&
            item.buyer_id === user.id && item.seller_id === receiptChat.sender)) {
        queueReceipt(receiptChat, user.id);
        navigate('/chat/' + receiptChat.chat, { replace: true });
      }
    } catch (e) {
      if (submitted && !(e instanceof PaymentRejected)) setUncertain(true);
      else {
        if (submitted) {sessionStorage.removeItem(pendingKey); setUncertain(false);}
        const message = (e as Error).message;
        setError(action === 'withdraw' && message?.includes('payment_point_withdrawals_destination_check')
          ? uiText('Escreva «Eu» ou indique um destino com 3 a 120 caracteres.')
          : walletServiceText(e));
      }
    }
    finally { actionLock.current = false; setBusy(false); }
  }
  function submitAmount(action: string) {
    try {
      const cents = parseAmount(amount);
      let target = destination;
      if (action === 'withdraw') {
        target = destination.trim();
        if (target.toLowerCase() === 'eu') target = 'Eu próprio';
        const length = Array.from(target).length;
        if (length < 3 || length > 120) {
          setError(uiText("Escreva «Eu» ou indique um destino com 3 a 120 caracteres."));
          return;
        }
        setDestination(target);
        if (!window.confirm(uiText('Levantar {{amount}} para {{destination}}? Comissão de teste: {{fee}}.', { amount: money(cents), destination: target, fee: money(0) }))) return;
      }
      void run(action, requestId.current, cents, target);
    }
    catch (e) { setError(walletServiceText(e)); }
  }
  const surface = useAppSurface();
  const [sharing, setSharing] = useState(searchParams.get('share') === '1' ? id || '' : '');
  const [notice, setNotice] = useState('');
  const qr = useRef<HTMLDivElement>(null);
  function saveQR() {
    const svg = qr.current?.querySelector('svg');
    if (!svg) return;
    const link = document.createElement('a');
    link.href = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    link.download = 'pedido-teste.svg';
    link.click();
  }
  async function share() {
    if (!id) return;
    try {
      const url = orderLink(id);
      if (navigator.share) await navigator.share({ title: order?.status === 'paid' ? uiText("Comprovativo de teste") : uiText("Pedido de pagamento de teste"), url });
      else { await navigator.clipboard.writeText(url); setError(uiText("Ligação copiada.")); }
    } catch (e) { if ((e as Error).name !== 'AbortError') setError(uiText("Não foi possível partilhar a ligação.")); }
  }
  const debitUnavailable = outgoingBlocked !== false;
  const securityNotice = outgoingBlocked === true && <div role="status" className="rounded-lg border p-3 space-y-2">
    <p>{uiText("As saídas de dinheiro estão bloqueadas.")}</p>
    <Button variant="outline" onClick={() => { setError(''); setDialog('security'); }}>{uiText("Abrir segurança")}</Button>
  </div>;
  const wallet = overview?.wallet;
  const displayMoney = (value: number) => hidden ? '•••• Kz' : money(value);
  const ownOrders = overview?.orders.filter(item => item.seller_id === user?.id) || [];
  const pendingOrders = ownOrders.filter(item => item.status === 'pending' && new Date(item.expires_at) > new Date());
  const visibleOrders = tab === 'business' ? ownOrders : overview?.orders || [];
  const parsedTopupAmount = (() => { try { return parseAmount(amount); } catch { return undefined; } })();
  const unitelOrderConfirmed = (order?.payment_provider === 'unitel' && ['paid', 'confirmed'].includes(order.status))
    || (unitelAttempt?.order_id === order?.id && unitelAttempt?.state === 'confirmed');
  const externalOrderConfirmed = unitelOrderConfirmed || order?.status === 'confirmed'
    || (order?.payment_provider === 'appypay' && order?.status === 'paid')
    || (externalAttempt?.order_id === order?.id && externalAttempt?.state === 'confirmed');
  function renderWithdrawals(pendingOnly: boolean) {
    if (!overview) return null;
    return <section className="space-y-2"><h2 className="font-semibold">{tab === 'admin' ? uiText("Gerir levantamentos") : pendingOnly ? uiText("Levantamentos em curso") : uiText("Meus levantamentos")}</h2>
          {!overview.withdrawals.filter(item => (tab === 'admin' || item.user_id === user?.id) && (!pendingOnly || ['pending', 'processing'].includes(item.status))).length && <p className="text-sm text-muted-foreground">{uiText("Ainda sem levantamentos.")}</p>}
          {overview.withdrawals.filter(item => (tab === 'admin' || item.user_id === user?.id) && (!pendingOnly || ['pending', 'processing'].includes(item.status))).map(item => <div key={item.id} className="rounded-xl border p-3 space-y-2">
            <p>{displayMoney(item.amount)} · {orderStatus(item.status)}</p><p className="text-sm break-all">{item.destination}</p>
            {item.evidence && <p className="text-sm">{item.evidence}</p>}
            {item.user_id === user?.id && item.status === 'pending' && <Button variant="outline" disabled={busy} onClick={() => run('cancel_withdrawal', item.id)}>{uiText("Cancelar")}</Button>}
            {tab === 'admin' && overview.admin && item.status === 'pending' && <Button disabled={busy} onClick={() => run('processing', item.id)}>{uiText("Iniciar processamento")}</Button>}
            {tab === 'admin' && overview.admin && item.status === 'processing' && <Button disabled={busy} onClick={() => {
              const evidence = window.prompt(uiText("Referência de confirmação do levantamento simulado"));
              if (evidence) void run('completed', item.id, undefined, evidence);
            }}>{uiText("Concluir teste")}</Button>}
            {tab === 'admin' && overview.admin && ['pending', 'processing'].includes(item.status) && <Button variant="outline" disabled={busy} onClick={() => {
              const reason = window.prompt(uiText("Motivo da rejeição")); if (reason) void run('rejected', item.id, undefined, reason);
            }}>{uiText("Rejeitar")}</Button>}
          </div>)}
        </section>;
  }
  return <div className="min-h-screen bg-background pb-28 safe-top">
    <WalletHeader security={() => setDialog('security')} section={id ? 'order' : tab} admin={overview?.admin} back={id || tab === 'juntos' ? '/payment-point' : '/feed'} />
    <main className="max-w-xl mx-auto p-4 space-y-4">
      <div role="status" className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-foreground">
        {uiText("Ambiente de testes · Valores simulados")}
      </div>
      {securityNotice}
      {uncertain && <div role="status" className="rounded-lg border p-3">
        <p>{uiText("A confirmar a operação. A carteira consulta o estado automaticamente.")}</p>
        <Button disabled={busy || debitUnavailable} variant="outline" onClick={()=>{
          const saved = sessionStorage.getItem(pendingKey);
          if (!saved) return;
          const pending = JSON.parse(saved);
          if (pending.action !== 'withdraw' && order?.id !== pending.reference) {
            navigate('/payment-point/'+pending.reference); return;
          }
          if (window.confirm(pending.action === 'withdraw'
            ? uiText('Confirmar levantamento de {{amount}} para {{destination}}?', { amount: money(pending.cents), destination: pending.text })
            : uiText('Confirmar novamente a operação de {{amount}} com a referência original?', { amount: money(order!.amount) }))) {
            void run(pending.action,pending.reference,pending.cents,pending.text);
          }
        }}>{uiText("Rever operação pendente")}</Button>
      </div>}
      {error && <p role="alert" className="rounded-lg border p-3 text-sm">{error}</p>}
      {!wallet && !error && <p>{uiText("A carregar…")}</p>}
      {!id && tab === 'juntos' && user && <>
        <Button variant="outline" onClick={() => selectTab('wallet')}><span aria-hidden="true" className="rtl:rotate-180">←</span>{uiText("Carteira")}</Button>
        <Juntos key={user.id} actor={user.id} />
      </>}
      {wallet && !id && tab === 'wallet' && <>
        {surface==='papos' && tapPilot && <TapPanel mode="reader" key={user?.id}/>}
        <section className="massa-balance rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 to-background p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{uiText("Disponível para pagar")}</p>
            <Button variant="ghost" size="icon" aria-label={hidden ? uiText("Mostrar valores") : uiText("Ocultar valores")} aria-pressed={hidden} onClick={() => setHidden(!hidden)}>{hidden ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</Button>
          </div>
          <p className="text-3xl sm:text-4xl font-semibold tracking-tight break-words">{displayMoney(wallet.purchased + wallet.earned)}</p>
          <div className="grid grid-cols-2 gap-3 border-t border-primary/20 pt-3 text-sm">
            <div><p className="text-muted-foreground">{uiText("Para levantar")}</p><p className="font-semibold mt-1">{displayMoney(wallet.earned)}</p></div>
            <div><p className="text-muted-foreground">{uiText("Reservado")}</p><p className="font-semibold mt-1">{displayMoney(wallet.reserved)}</p></div>
          </div>
          <button className="py-1 text-sm text-primary" onClick={() => setDialog('info')}>{uiText("Sobre o saldo")}</button>
        </section>
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: uiText("Pagar"), icon: QrCode, action: 'scan' as const },
            { label: copy.receive, icon: ArrowDownLeft, action: 'create' as const },
            { label: uiText("Carregar"), icon: Plus, action: 'topup' as const },
            { label: uiText("Levantar"), icon: ArrowUpRight, action: 'withdraw' as const },
          ].map(action => <Button key={action.action} variant={action.action === activeAction ? 'default' : 'outline'} className={`transition-colors motion-reduce:transition-none h-auto min-h-16 flex-col gap-1.5 whitespace-normal break-words px-1 py-2 text-center text-xs leading-tight sm:text-sm border-border ${action.action === activeAction ? 'text-primary-foreground' : 'text-foreground'}`} onClick={() => openDialog(action.action)}><action.icon className="h-5 w-5" />{action.label}</Button>)}
        </div>
        <Button className="juntos-entry w-full h-auto py-3" variant="outline" onClick={() => selectTab('juntos')}><span className="whitespace-normal"><strong>JUNTOS</strong><span className="block text-sm font-normal">{uiText("Dividir despesas e reunir contribuições")}</span></span></Button>
        {pendingOrders.length > 0 && <button className="w-full rounded-xl border p-3 text-start text-sm" onClick={() => selectTab('business')}>{uiText("Cobranças que criei ({{total}})", { total: pendingOrders.length })} <span aria-hidden="true" className="inline-block rtl:rotate-180">→</span></button>}
      </>}
      {!id && tab === 'business' && <section className="space-y-3">
        {surface==='papos' && tapPilot && <TapPanel mode="merchant" key={user?.id}/>}
        <Button variant="outline" onClick={() => navigate('/facturacao')}>{uiText("Facturação de teste")}</Button>
        <div className="rounded-2xl border p-4"><p className="text-sm text-muted-foreground">{uiText("Total das minhas cobranças pendentes")}</p><p className="text-2xl font-semibold mt-1">{displayMoney(pendingOrders.reduce((total, item) => total + item.amount, 0))}</p></div>
        <Button className="w-full min-h-12" onClick={() => openDialog('create')}><Plus className="mr-2 h-5 w-5" />{uiText("Criar cobrança")}</Button>
        <p className="text-sm text-muted-foreground">{uiText("Crie um pedido com valor e motivo. Partilhe a ligação ou apresente o QR ao cliente.")}</p>
      </section>}
      {order && <section className="rounded-2xl border p-4 space-y-3">
        <h2 className="font-semibold">{order.status === 'paid' ? uiText("Comprovativo de pagamento simulado") : copy.testRequest}</h2>
        {order.status === 'paid' && <p className="break-all text-xs">{uiText("Referência:")} {order.id}</p>}
        <p>{uiText("Beneficiário: {{name}}", { name: order.seller_name || uiText("Utilizador Yamilook") })} · {uiText("Carteira …")}{order.seller_id.slice(-6)}</p>
        <p className="text-sm">{uiText("Comissão de teste: {{amount}}", { amount: money(0) })} · {uiText("Total")} {money(order.amount)}</p>
        <p className="text-2xl font-semibold">{money(order.amount)}</p>
        {user ? <JuntosOrder key={user.id + order.id} actor={user.id} request={order.id}
          amount={order.amount} own={!!order.own} description={order.description || ''} />
          : <p className="break-words">{uiText("Motivo:")} {order.description}</p>}
        <p role="status">{externalOrderConfirmed ? (unitelOrderConfirmed ? unitelCopy.states.confirmed : appyCopy.states.confirmed) + ' · ' + money(order.amount) : order.status === 'paid'
          ? (order.own ? copy.received : uiText("Pagamento simulado concluído")) + ' · ' + money(order.amount)
          : order.status === 'pending' && order.own
            ? (Date.parse(order.expires_at) > Date.now() ? copy.awaiting : uiText("Pedido expirado"))
            : [orderStatus(order.status), uiText("Teste")].join(" · ")}</p>
        <p className="text-xs text-muted-foreground">{uiText("Válido até {{date}}", { date: new Date(order.expires_at).toLocaleString(locale, { timeZone: 'Africa/Luanda' }) })}</p>
        {user && !order.description?.startsWith('NFC · MASSA/KUMBU') && <AppyPaySandbox key={`${user.id}:${order.id}`} userId={user.id} orderId={order.id} amountMinor={order.amount}
          readOnly={!!order.own} canCreate={!busy && !uncertain && !unitelOrderBlocked && order.status === 'pending' && Date.parse(order.expires_at) > Date.now()}
          onConfirmed={refreshAfterConfirmation} onBlockedChange={setExternalOrderBlocked} onAttempt={setExternalAttempt} />}
        {user && !order.description?.startsWith('NFC · MASSA/KUMBU') && <UnitelMoneySandbox key={`unitel:${user.id}:${order.id}`} userId={user.id} orderId={order.id} amountMinor={order.amount}
          readOnly={!!order.own} canCreate={!busy && !uncertain && !externalOrderBlocked && order.status === 'pending' && Date.parse(order.expires_at) > Date.now()}
          onConfirmed={refreshAfterConfirmation} onBlockedChange={setUnitelOrderBlocked} onAttempt={setUnitelAttempt} />}
        {order.status === 'pending' && new Date(order.expires_at) > new Date() && <>
          {order.own ? <>
            {surface === 'papos' && order.id === id && !busy && !uncertain && !orderPaymentBlocked &&
              <TapOrder key={order.id} order={order} />}
            <div ref={qr} className="bg-white p-4 rounded-lg w-fit mx-auto max-w-full"><QRCodeSVG includeMargin value={orderLink(order.id)} size={200} /></div>
            <Button variant="outline" disabled={busy || orderPaymentBlocked} onClick={() => run('cancel', order.id)}>{uiText("Cancelar pedido")}</Button>
          </> : <>
            {receiptChat && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sendReceipt} disabled={busy} onChange={e => setSendReceipt(e.target.checked)} />
              {uiText("Enviar comprovativo de teste na conversa privada com o beneficiário")}
            </label>}
            <Button disabled={busy || debitUnavailable || orderPaymentBlocked || !wallet || wallet.purchased + wallet.earned < order.amount} onClick={() => {
              if (order.description?.startsWith('NFC · MASSA/KUMBU') &&
                  !window.confirm('Confirmar '+money(order.amount)+' simulados para '+(order.seller_name || 'carteira')+' · …'+order.seller_id.slice(-6)+'?')) return;
              void run('pay', order.id);
            }}>{uiText("Confirmar simulação")}</Button></>}
          {!order.own && wallet && wallet.purchased + wallet.earned < order.amount && <div className="space-y-2"><p>{uiText("Carregue saldo de teste para pagar este pedido.")}</p><Button onClick={() => openDialog('topup')}>{uiText("Carregar saldo")}</Button></div>}
        </>}
        {order.id === id && ((order.own && order.status === 'pending' && Date.parse(order.expires_at) > Date.now()) ||
          (order.status === 'paid' && user && (order.seller_id === user.id || overview?.orders.some(item => item.id === order.id && item.buyer_id === user.id)))) &&
          <div className="grid gap-2">
            <Button onClick={() => { setSharing(sharing === order.id ? '' : order.id); setNotice(''); }}
              aria-expanded={sharing === order.id}>{order.status === 'paid' ? uiText("Partilhar comprovativo") : copy.share}</Button>
            {sharing === order.id && <>
              <p className="text-sm font-medium">{surface === 'papos' ? uiText("Partilhar na KOSOLOLA") : uiText("Partilhar na YAMILOOK")}</p>
              <ContactPicker key={order.id + user?.id} shareId={order.id} history={overview?.orders}
                suggested={order.status === 'paid' && user ? (order.seller_id === user.id
                  ? overview?.orders.find(item => item.id === order.id && item.seller_id === user.id && item.status === 'paid')?.buyer_id
                  : overview?.orders.some(item => item.id === order.id && item.buyer_id === user.id && item.status === 'paid') ? order.seller_id : undefined) : undefined} />
              <Button variant="outline" asChild><a href={(surface === 'papos' ? 'https://www.yamilook.com' : 'https://www.kosolola.com/papos-app') + '/payment-point/' + order.id + '?share=1'}>
                {surface === 'papos' ? uiText("Partilhar na YAMILOOK") : uiText("Partilhar na KOSOLOLA")}
              </a></Button>
              <Button variant="outline" onClick={share}>{uiText("Partilhar noutras aplicações")}</Button>
              <Button variant="outline" onClick={async () => {
                try { await navigator.clipboard.writeText(orderLink(order.id)); setNotice(uiText("Ligação copiada.")); }
                catch { setNotice(uiText("Não foi possível copiar a ligação.")); }
              }}>{uiText("Copiar ligação")}</Button>
              {order.status === 'pending' && <Button variant="outline" onClick={saveQR}>{uiText("Guardar código QR")}</Button>}
              <p role="status">{notice}</p>
            </>}
          </div>}
        {order.own && order.status === 'paid' && !['appypay', 'unitel'].includes(order.payment_provider || '') && !externalOrderConfirmed && <Button variant="outline" disabled={busy || debitUnavailable} onClick={() => {
          if (window.confirm(uiText('Reembolsar {{amount}} ao comprador?', { amount: money(order.amount) }))) void run('refund', order.id);
        }}>{uiText("Reembolsar compra")}</Button>}
      </section>}
      {overview && !id && <>
        {tab === 'admin' && overview.admin && <CommissionBenchmark />}
        {tab === 'admin' && overview.admin && <WalletAccessManager />}
        {tab === 'business' && <section className="space-y-2"><h2 className="font-semibold">{uiText("Pedidos")}</h2>
          {!visibleOrders.length && <p className="text-sm text-muted-foreground">{uiText("Ainda sem pedidos.")}</p>}
          {visibleOrders.map(item => <button key={item.id} className="w-full text-start rounded-xl border p-3" onClick={() => navigate(`/payment-point/${item.id}`)}>
            <span className="block font-medium">{item.description} · {displayMoney(item.amount)}</span>
            <span className="text-sm text-muted-foreground">{item.seller_id === user?.id ? uiText("A receber") : uiText("Compra")} · {item.status === 'confirmed' ? appyCopy.states.confirmed : orderStatus(item.status)}</span>
          </button>)}
        </section>}
        {tab === 'admin' && overview.admin && renderWithdrawals(false)}
        {(tab === 'wallet' || tab === 'movements') && <MovementHistory overview={overview} hidden={hidden} recent={tab === 'wallet'} withdrawals={renderWithdrawals} />}
      </>}
    </main>
    {confirmSession && <WalletSessionConfirmation onClose={() => setConfirmSession(false)} />}
    <WalletNavigation tab={id ? '' : tab} />
    <Dialog open={!!dialog} onOpenChange={open => { if (!open && !busy) { setDialog(null); setError(''); } }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>
        {dialog === 'security' ? uiText("Segurança das transferências") : dialog === 'info' ? uiText("Sobre o saldo") : dialog === 'create' ? (tab === 'business' ? copy.request : copy.how) : dialog === 'scan' ? uiText("Ler QR") : dialog === 'topup' ? uiText("Carregar saldo de teste") : uiText("Pedir levantamento de teste")}
      </DialogTitle></DialogHeader>
      {dialog === 'security' && <TransferSecurity onChange={value => { setOutgoingBlocked(value.blocked); setError(''); }} />}
      {dialog === 'info' && <div className="space-y-3 text-sm">
        <p>{uiText("O saldo disponível para pagar reúne os carregamentos e os ganhos recebidos.")}</p>
        <p>{uiText("Podes levantar os ganhos elegíveis neste piloto.")}</p>
        <p>{uiText("O saldo reservado corresponde aos levantamentos em curso.")}</p>
        <p>{uiText("Os valores em kwanzas deste ambiente são simulados. Os Kumbu têm saldo e regras próprios.")}</p>
      </div>}
      {dialog === 'create' && tab !== 'business' && <ReceiveOptions initialSplit={searchParams.get('action') === 'split'} onCreated={async newId => { setDialog(null); if (searchParams.get('action') === 'split') setSharing(newId); navigate(`/payment-point/${newId}`); }} />}
      {dialog === 'create' && tab === 'business' && <RequestPayment business onCreated={async newId => { setDialog(null); navigate(`/payment-point/${newId}`); }} />}
      {dialog === 'scan' && <ScanPayment onScan={newId => { setDialog(null); navigate(`/payment-point/${newId}`); }} />}
      {(dialog === 'topup' || dialog === 'withdraw') && <div className="space-y-3">
        {dialog === 'withdraw' && securityNotice}
        <p className="text-sm text-muted-foreground">{uiText("Esta operação utiliza valores simulados.")}</p>
        {dialog === 'withdraw' && <p className="text-sm">{uiText("Disponível para levantamento: {{amount}}. Apenas os ganhos recebidos são elegíveis neste piloto.", { amount: money(wallet?.earned || 0) })}</p>}
        <label className="block text-sm">{uiText("Valor em kwanzas")}<AmountInput value={amount} disabled={busy || (dialog === 'topup' && externalTopupBlocked)} onValueChange={value => { setAmount(value); requestId.current = crypto.randomUUID(); }} /></label>
        {dialog === 'withdraw' && <label className="block text-sm">{uiText("Destino de teste")}<Input placeholder={uiText("Eu ou outro destino de teste")} value={destination} disabled={busy} maxLength={120} onChange={e => { setError(''); setDestination(e.target.value); requestId.current = crypto.randomUUID(); }} /></label>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {dialog === 'topup' ? <>
          <div className="rounded-xl border p-3 space-y-2">
            <h3 className="text-sm font-semibold">{appyCopy.localTitle}</h3>
            <p className="text-sm text-muted-foreground">{appyCopy.localNote}</p>
            <Button variant="outline" disabled={busy || externalTopupBlocked} onClick={() => submitAmount('topup')}>{busy ? appyCopy.states.submitting : appyCopy.localAction}</Button>
          </div>
          {user && <AppyPaySandbox key={`${user.id}:topup`} userId={user.id} amountMinor={parsedTopupAmount} canCreate={!busy}
            onConfirmed={refreshAfterConfirmation} onBlockedChange={setExternalTopupBlocked} />}
        </> : <Button disabled={busy || debitUnavailable || !wallet?.earned} onClick={() => submitAmount('withdraw')}>{busy ? uiText("A processar…") : uiText("Confirmar teste")}</Button>}
      </div>}
      </DialogContent>
    </Dialog>
  </div>;
}



type TapWriter = new () => {
  write(message: { records: { recordType: 'url'; data: string }[] },
    options: { overwrite: false; signal: AbortSignal }): Promise<void>;
};

function tapOrderUrl(order: PaymentOrder, now: number) {
  if (!order.own || order.status !== 'pending' || !(Date.parse(order.expires_at) > now) ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(order.id)) return null;
  return 'https://www.kosolola.com/papos-app/payment-point/' + order.id;
}

function TapOrder({ order }: { order: PaymentOrder }) {
  const writer = useRef<AbortController | null>(null);
  const [writing, setWriting] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => () => {
    writer.current?.abort();
    writer.current = null;
  }, []);
  const Reader = (window as Window & { NDEFReader?: TapWriter }).NDEFReader;
  const url = tapOrderUrl(order, Date.now());
  if (!url) return null;
  async function writeTag() {
    if (!Reader || writer.current) return;
    const link = tapOrderUrl(order, Date.now());
    if (!link) return setNotice(uiText("Pedido expirado"));
    const controller = new AbortController();
    writer.current = controller;
    setWriting(true);
    setNotice(uiText("Aproxime uma etiqueta NFC vazia."));
    const timer = window.setTimeout(() => controller.abort(),
      Math.min(30000, Math.max(0, Date.parse(order.expires_at) - Date.now())));
    try {
      await new Reader().write({ records: [{ recordType: 'url', data: link }] },
        { overwrite: false, signal: controller.signal });
      if (writer.current === controller) setNotice(uiText("Ligação gravada. O pagamento continua por confirmar."));
    } catch {
      if (writer.current === controller) setNotice(uiText("Gravação interrompida. Use o código QR."));
    } finally {
      window.clearTimeout(timer);
      if (writer.current === controller) {
        writer.current = null;
        setWriting(false);
      }
    }
  }
  return <section className="rounded-xl border p-3 space-y-2 text-sm">
    <strong>KOSOLOLA TAP · MASSA</strong>
    <p>{uiText("Este link serve apenas para este pedido de teste. Confirme o beneficiário e o valor antes de pagar.")}</p>
    {Reader && window.isSecureContext
      ? <Button type="button" variant="outline" onClick={() => writing ? writer.current?.abort() : void writeTag()}>
          {writing ? uiText("Cancelar") : uiText("Gravar etiqueta NFC")}
        </Button>
      : <p>{uiText("Use o QR ou copie a ligação para um gravador NFC.")}</p>}
    <input aria-label="MASSA NFC URL" className="w-full rounded bg-muted p-2 text-xs" readOnly value={url} onFocus={e => e.target.select()} />
    <p role="status">{notice}</p>
  </section>;
}
