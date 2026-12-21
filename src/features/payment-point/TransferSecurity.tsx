import { walletServiceText } from './wallet-copy';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { WalletSessionConfirmation } from './WalletSessionConfirmation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money, parseAmount } from './api';

const limitFormat = new Intl.NumberFormat('pt-AO', {
  useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function parseLimit(value: string) {
  const normalized = value.trim().replace(/^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?=[,.]|$)/, group => group.replace(/\s/g, ''));
  return parseAmount(normalized);
}

function formatOnBlur(value: string) {
  try {
    return limitFormat.format(parseLimit(value) / 100);
  } catch {
    return value;
  }
}

export type Preferences = { blocked:boolean; per_transfer:number; per_day:number; keys:string[] };
export async function preferences(blocked?:boolean, transfer?:number, daily?:number) {
  const {supabase} = await import('@/integrations/supabase/client');
  const {data,error} = await supabase.rpc('wallet_preferences' as never,{p_blocked:blocked,p_transfer:transfer,p_daily:daily} as never);
  if (error) throw new Error(error.message);
  return data as Preferences;
}
export function TransferSecurity({onChange}:{onChange?:(value:Preferences)=>void}) {
  const locale = useUiLocale();
  const [confirmSession,setConfirmSession] = useState(false);
  const [pendingToggle,setPendingToggle] = useState(true);
  const [prefs,setPrefs] = useState<Preferences>();
  const [transfer,setTransfer] = useState('');
  const [daily,setDaily] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  function show(value:Preferences) {
    setPrefs(value); setTransfer(limitFormat.format(value.per_transfer/100)); setDaily(limitFormat.format(value.per_day/100));
  }
  useEffect(()=>{void preferences().then(show).catch(e=>setMessage(walletServiceText(e)));},[]);
  async function save(toggle:boolean) {
    if (!prefs) return;
    setBusy(true);
    try {
      const updated = toggle ? await preferences(!prefs.blocked) : await preferences(undefined,parseLimit(transfer),parseLimit(daily));
      show(updated);
      onChange?.(updated);
      setMessage(uiText("Definições guardadas."));
    } catch(e) {
      const error = (e as Error).message;
      setMessage(walletServiceText(e));
      if (error.includes('segundo factor')) { setPendingToggle(toggle); setConfirmSession(true); }
    }
    finally {setBusy(false);}
  }
  if (confirmSession) return <WalletSessionConfirmation inline
    onClose={() => { setConfirmSession(false); setMessage(''); }}
    onConfirmed={() => { setConfirmSession(false); void save(pendingToggle); }} />;
  return <section className="space-y-3">
    {prefs && <>
      <p>{prefs.blocked ? uiText("As saídas de dinheiro estão bloqueadas.") : uiText("As saídas de dinheiro estão activas.")}</p>
      <Button disabled={busy} onClick={()=>{ if (prefs.blocked) { setPendingToggle(true); setConfirmSession(true); } else void save(true); }}>{prefs.blocked ? uiText("Desbloquear saídas de dinheiro") : uiText("Bloquear saídas de dinheiro")}</Button>
      <label className="block">{uiText("Limite por operação (Kz)")}<Input inputMode="decimal" value={transfer} onBlur={()=>setTransfer(formatOnBlur(transfer))} onChange={e=>setTransfer(e.target.value)}/></label>
      <label className="block">{uiText("Limite diário (Kz)")}<Input inputMode="decimal" value={daily} onBlur={()=>setDaily(formatOnBlur(daily))} onChange={e=>setDaily(e.target.value)}/></label>
      <Button disabled={busy} onClick={()=>save(false)}>{uiText("Guardar limites")}</Button>
      <p>{uiText("Limite diário em vigor: {{amount}}. O dia segue a hora de Luanda.", { amount: money(prefs.per_day) })}</p>
      <p>{prefs.keys.length ? uiText("Chave de acesso registada em {{date}}", { date: new Date(prefs.keys[0]).toLocaleDateString(locale) }) : uiText("A primeira chave é registada ao autorizar uma operação. Active primeiro a verificação em dois passos nas definições da conta.")}</p>
    </>}
    <p role="status">{message}</p>
  </section>;
}
