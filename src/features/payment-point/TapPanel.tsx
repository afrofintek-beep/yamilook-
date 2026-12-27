import { useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { money, orderLink, parseAmount, paymentAction, type PaymentOrder } from './api';

export const tapPilot = import.meta.env.VITE_SUPABASE_URL === 'https://bloylbicrdmiuemdodpb.supabase.co';
const native = registerPlugin<{
  start(options:{order?:string}):Promise<{id?:string}|undefined>;
  stop():Promise<void>;
}>('MassaTap');
const android = Capacitor.getPlatform()==='android';
const stop = () => { if (android) void native.stop().catch(()=>undefined); };

async function tap(op:string,cents?:number,peer?:string) {
  const {data,error}=await supabase.rpc('massa_tap' as never,
    {op,cents:cents??null,peer:peer??null} as never);
  if (error || !data) throw new Error('Indisponível');
  return String(data);
}

type Mode='reader'|'merchant'|'nearby'|'resolve';
export function TapPanel({mode,peer}:{mode:Mode;peer?:string}) {
  const navigate=useNavigate();
  const [amount,setAmount]=useState('');
  const [order,setOrder]=useState<PaymentOrder>();
  const [now,setNow]=useState(Date.now());
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const epoch=useRef(0);
  const left=order ? Math.max(0,Math.ceil((Date.parse(order.expires_at)-now)/1000)) : 0;
  const active=order?.status==='pending' && left>0;
  useEffect(()=>()=>{ epoch.current++; stop(); },[mode,peer]);
  useEffect(()=>{
    if (!order || !active) { if (order) stop(); return; }
    let disposed=false,loading=false;
    const clock=setInterval(()=>setNow(Date.now()),500);
    const poll=setInterval(async()=>{
      if (loading) return;
      loading=true;
      try {
        const next=await paymentAction<PaymentOrder>('view',order.id);
        if (!disposed && next.status!=='pending') setOrder(next);
      } catch { if (!disposed) setNotice('Verifique o crédito na carteira.'); }
      finally { loading=false; }
    },2000);
    return ()=>{disposed=true;clearInterval(clock);clearInterval(poll);};
  },[active,order]);
  async function run(action:Mode|'freeze') {
    if (busy) return;
    const seq=++epoch.current;
    setBusy(true); setNotice('');
    try {
      if (action==='freeze') {
        await tap('freeze');
        setNotice('Pagamentos TAP suspensos em todos os dispositivos. A reactivação exige intervenção administrativa.');
        return;
      }
      if (action==='reader' || action==='resolve') {
        const ref=action==='reader' ? (await native.start({}))?.id : await tap('resolve',undefined,peer);
        if (!ref || seq!==epoch.current) return;
        const request=await paymentAction<PaymentOrder>('view',ref);
        if (request.own || request.status!=='pending' || request.description!=='NFC · MASSA/KUMBU · TAP · Simulação'
          || Date.parse(request.expires_at)<=Date.now()) throw new Error();
        if (seq===epoch.current) navigate('/payment-point/'+ref);
        return;
      }
      const cents=parseAmount(amount);
      if (cents>2500000) throw new Error();
      const ref=await tap(action==='nearby'?'nearby':'issue',cents);
      const next=await paymentAction<PaymentOrder>('view',ref);
      if (seq!==epoch.current || !next.own || next.amount!==cents) return;
      setOrder(next); setNow(Date.now());
      if (android && action==='merchant') {
        try { await native.start({order:ref}); }
        catch { setNotice('NFC indisponível. Apresente o QR.'); }
      }
    } catch {
      if (seq===epoch.current) setNotice('Operação indisponível. Verifique o acesso, o valor e a validade do pedido.');
    } finally { if (seq===epoch.current) setBusy(false); }
  }
  if (!tapPilot) return null;
  return <section className="space-y-3 rounded-xl border p-4">
    <h3 className="font-bold">MASSA TAP · Simulação</h3>
    {mode==='reader' ? <>
      {android && <Button onClick={()=>busy ? stop() : void run('reader')}>{busy?'Cancelar leitura':'Ler pedido NFC'}</Button>}
      <p>Confirme o nome e o valor no seu ecrã. O débito exige a chave da carteira.</p>
      <Button disabled={busy} variant="outline" onClick={()=>{
        if (window.confirm('Suspender o TAP em todos os seus aparelhos? Só a administração poderá reactivar.')) void run('freeze');
      }}>Suspender TAP</Button>
    </> : mode==='resolve' ?
      <Button disabled={busy} onClick={()=>void run(mode)}>Consultar cobrança KUMOSI</Button> :
      <>
        <label className="block">Cobrança em Kz · Máximo 25.000
          <input className="block w-full rounded border bg-background p-2" inputMode="decimal"
            disabled={active || busy} value={amount} onChange={e=>setAmount(e.target.value)}/>
        </label>
        <Button disabled={active || busy || !amount} onClick={()=>void run(mode)}>
          {mode==='nearby'?'Cobrar por KUMOSI':'Gerar pedido NFC / QR'}
        </Button>
        {order && <div className="space-y-2">
          <p>{money(order.amount)} · {order.status==='paid'?'Crédito simulado confirmado':active?left+' s':'Pedido encerrado. Confirme nos movimentos.'}</p>
          {active && mode==='merchant' && <QRCodeSVG value={orderLink(order.id)} includeMargin size={190}/>}
          <Button variant="outline" onClick={()=>navigate('/payment-point/'+order.id)}>Ver pedido</Button>
        </div>}
      </>}
    <p role="status">{notice}</p>
  </section>;
}
