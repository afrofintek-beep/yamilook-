import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ContactPicker } from './ReceiveOptions';
import { useContacts } from '@/hooks/useContacts';
import { Button } from '@/components/ui/button';
import { AmountInput } from './AmountInput';
import { money, orderLink, parseAmount, paymentAction } from './api';
import { splitBill } from './bill';

type Part = { id: string; label: string; amount: number; ready: boolean };

export function SplitBill({ onShare }: { onShare?: (id: string) => void } = {}) {
  const { user } = useAuth();
  return <SplitBillSession key={user?.id || 'signed-out'} userId={user?.id} />;
}
function SplitBillSession({ userId }: { userId?: string }) {
  const key = 'massa-split-draft:' + userId;
  const [saved] = useState(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (userId && value?.expires > Date.now() && typeof value.total === 'string'
        && Array.isArray(value.chosen) && value.chosen.every((id: unknown) => typeof id === 'string')
        && Array.isArray(value.parts) && value.parts.length <= 50
        && value.parts.every((p: Part) => p && typeof p.id === 'string' && typeof p.label === 'string'
          && Number.isSafeInteger(p.amount) && p.amount > 0 && typeof p.ready === 'boolean')) return value;
    } catch {}
    return { total: '', chosen: [], parts: [] };
  });
  const [sharing, setSharing] = useState('');
  const { contacts, loading, error } = useContacts();
  const [total, setTotal] = useState<string>(saved.total);
  const [chosen, setChosen] = useState<string[]>(saved.chosen);
  const [parts, setParts] = useState<Part[]>(saved.parts);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (!userId) return;
    try { sessionStorage.setItem(key, JSON.stringify({ total, chosen, parts, expires: Date.now() + 86400000 })); }
    catch { setNotice('Não foi possível guardar a divisão neste dispositivo. Mantém esta janela aberta.'); }
  }, [total, chosen, parts, key, userId]);
  const available = contacts.filter(c => !c.is_blocked);
  const labels = chosen.map(id => {
    const c = available.find(item => item.contact_user_id === id);
    return c && (c.nickname || c.profile?.display_name || c.profile?.username || 'Contacto');
  });

  function preview() {
    try {
      if (labels.some(name => !name)) throw new Error('Actualize a selecção dos contactos.');
      const amounts = splitBill(parseAmount(total), labels.length + 1);
      setParts(amounts.map((amount, i) => ({
        id: crypto.randomUUID(), amount, ready: false,
        label: i === 0 ? 'A minha parte' : labels[i - 1] || 'Contacto',
      })));
      setNotice('');
    } catch (e) { setNotice((e as Error).message); }
  }

  async function create(part: Part, index: number) {
    if (lock.current || part.ready || index === 0) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await paymentAction('merchant');
      await paymentAction('create', part.id, part.amount, 'Divisão de conta · parte ' + (index + 1) + '/' + parts.length);
      setParts(prev => prev.map(p => p.id === part.id ? { ...p, ready: true } : p));
    } catch { setNotice('Pedido por confirmar. Tente novamente nesta janela com o mesmo identificador.'); }
    finally { lock.current = false; setBusy(false); }
  }

  async function share(part: Part, copy: boolean) {
    const message = 'Divisão de conta · TESTE · ' + money(part.amount) + '\n' + orderLink(part.id);
    setNotice('');
    try {
      if (copy) {
        await navigator.clipboard.writeText(message);
        setNotice('Pedido copiado. Cole na conversa da pessoa indicada.');
      } else await navigator.share({ text: message });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNotice('Não foi possível partilhar. Copie a ligação apresentada.');
    }
  }

  return <div className="max-h-[60dvh] space-y-3 overflow-y-auto text-sm">
    <h3 className="font-semibold">Dividir a conta · Teste</h3>
    {!parts.length ? <>
      <p>Já pagou a conta? Incluímos a sua parte e calculamos quanto pedir a cada pessoa.</p>
      <label className="block">Total em Kz<AmountInput aria-label="Total em Kz" value={total} onValueChange={setTotal} /></label>
      <p>{chosen.length + 1} participantes, incluindo-te</p>
      {chosen.length > 0 && (() => {
        try {
          const amounts = splitBill(parseAmount(total), chosen.length + 1);
          return <p className="rounded-lg bg-primary/10 p-3 tabular-nums">{money(parseAmount(total))} ÷ {chosen.length + 1} pessoas = {money(amounts[amounts.length - 1])}{amounts[0] !== amounts.at(-1) ? ' a ' + money(amounts[0]) : ''} por pessoa</p>;
        } catch { return null; }
      })()}
      {loading && <p>A carregar contactos…</p>}
      {error && <p role="alert">Não foi possível carregar os contactos.</p>}
      {!loading && !error && !available.length && <p>Adicione um contacto para dividir a conta.</p>}
      <div className="max-h-44 overflow-y-auto">
        {available.map(c => {
          const id = c.contact_user_id;
          const checked = chosen.includes(id);
          return <label key={id} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={checked} disabled={!checked && chosen.length >= 49}
              onChange={() => setChosen(prev => checked ? prev.filter(x => x !== id) : [...prev, id])} />
            {c.nickname || c.profile?.display_name || c.profile?.username || 'Contacto'}
          </label>;
        })}
      </div>
      <Button disabled={!chosen.length || !total || loading || !!error} onClick={preview}>Conferir divisão</Button>
    </> : <>
      <p>Total · {money(parts.reduce((sum, p) => sum + p.amount, 0))} · {parts.length} pessoas</p>
      <p>Os cêntimos restantes são distribuídos por ordem, começando por si.</p>
      <p>Crie um pedido por pessoa. A ligação pode ser paga por quem a receber. Partilhe em privado. Podes continuar a criar os restantes pedidos. Esta divisão fica guardada nesta sessão durante 24 horas.</p>
      <p role="status">{parts.slice(1).filter(p => p.ready).length} de {parts.length - 1} pedidos criados</p>
      {parts.map((part, i) => <div key={part.id} className="space-y-2 border-t py-2">
        {sharing === part.id && <div className="space-y-2 rounded-lg border p-3">
          <p>Escolher destinatário para {part.label}</p><ContactPicker shareId={part.id} />
          <Button variant="outline" onClick={() => setSharing('')}>Continuar com os outros participantes</Button>
        </div>}
        <p className="font-medium">{part.label} · {money(part.amount)}</p>
        {i > 0 && (part.ready ? <>
          <input aria-label={'Ligação de ' + part.label} className="w-full bg-transparent" readOnly value={orderLink(part.id)} onFocus={e => e.target.select()} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setSharing(sharing === part.id ? '' : part.id)}>Enviar na conversa</Button>
            {typeof navigator.share === 'function' && <Button onClick={() => share(part, false)}>Partilhar</Button>}
            <Button variant="outline" onClick={() => share(part, true)}>Copiar pedido</Button>
          </div>
        </> : <Button disabled={busy} onClick={() => create(part, i)}>Criar pedido de teste</Button>)}
      </div>)}
      {!parts.some(p => p.ready) && !notice && <Button variant="outline" disabled={busy} onClick={() => setParts([])}>Editar divisão</Button>}
    </>}
    {!!parts.length && <Button variant="outline" disabled={busy} onClick={() => {
      if (!window.confirm('Iniciar outra divisão? Os pedidos já criados continuam na carteira.')) return;
      setParts([]); setChosen([]); setTotal(''); setSharing(''); setNotice('');
    }}>Nova divisão</Button>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
