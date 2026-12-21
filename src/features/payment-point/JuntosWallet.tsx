import { walletCopy, walletServiceText } from './wallet-copy';
import {ParticipantPicker,ShareSummary,rememberParticipants} from './ParticipantPicker';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { JuntosCapture } from './JuntosCapture';
import { JuntosCollab } from './JuntosCollab';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useContacts } from '@/hooks/useContacts';
import { Button } from '@/components/ui/button';
import { allocationCheck } from './allocation-check';
import { AmountInput } from './AmountInput';
import { Input } from '@/components/ui/input';
import { parseAmount, money } from './api';
import { calculate, itemAmount, methods, phases, type Bill, type Dashboard, type Item, type Person } from './juntos';

const categories = [
  'À mesa',
  'Compras',
  'Casa',
  'Mobilidade',
  'Viagens',
  'Presentes',
  'Eventos',
  'Solidariedade',
  'Contribuições',
  'Outras',
];
function contributionState(status: string) {
  switch (status) {
    case 'pending': return uiText('Pendente');
    case 'paid': return uiText('Pago');
    case 'other': return uiText('Pago por terceiro');
    case 'cancelled': return uiText('Cancelado');
    case 'expired': return uiText('Expirado');
    case 'refunded': return uiText('Reembolsado');
    case 'self': return uiText('Parte do organizador');
    default: return uiText('Indisponível');
  }
}
function categoryLabel(category: string) {
  return categories.includes(category) ? walletCopy(category) : category;
}
const field = 'w-full min-h-11 rounded-xl border bg-background px-3';
const panel = 'rounded-2xl border p-4 space-y-3';
const blank = (): Item => ({ label: '', value: '', ids: [] });
const toggle = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((x) => x !== id) : ids.concat(id);

async function rpc<T>(actor: string, action: string, data: object = {}) {
  const { supabase } = await import('@/integrations/supabase/client');
  const result = (await supabase.rpc(
    'massa_juntos_test' as never,
    { p_action: action, p_data: { ...data, actor } } as never,
  )) as {data: unknown; error: unknown};
  if (result.error || !result.data)
    throw Error('Não foi possível confirmar. Verifica os acessos e actualiza o histórico.');
  return result.data as T;
}

function Progress({ bill }: { bill: Bill }) {
  useUiLocale();
  if (!bill.own) return null;
  const expected = bill.total - (bill.parts.find(p => p.status === 'self')?.amount ?? 0);
  const received = bill.parts.reduce((sum, p) =>
    sum + (p.status === 'paid' || p.status === 'other' ? p.amount : 0), 0);
  if (expected <= 0) return null;
  return <div className="space-y-1 text-sm">
    <p>{uiText("Participantes: {{total}} · {{percent}}% das contribuições recebidas", {
      total: bill.parts.length, percent: Math.floor(received * 100 / expected),
    })}</p>
    <progress aria-label={uiText("Contribuições recebidas")} className="w-full" value={received} max={expected} />
    <p>{uiText("Recebido em teste: {{received}} de {{expected}}", { received: money(received), expected: money(expected) })}</p>
    <p>{uiText("Por reunir: {{amount}}", { amount: money(expected - received) })}</p>
    <p className="text-xs">{uiText("Estes valores excluem a parte do organizador.")}</p>
  </div>;
}

export function JuntosOrder({ actor, request, amount, own, description }: {
  actor: string; request: string; amount: number; own: boolean; description: string;
}) {
  useUiLocale();
  const query = useQuery({
    queryKey: ['massa-juntos', actor],
    queryFn: () => rpc<Dashboard>(actor, 'list'),
    enabled: description?.startsWith('JUNTOS · '),
    refetchOnMount: 'always',
  });
  const bill = query.data?.bills.find(b => b.own === own &&
    b.parts.some(p => p.request === request && p.amount === amount));
  const part = bill?.parts.find(p => p.request === request);
  if (!bill || !part) return <p className="break-words">{uiText('Motivo:')} {description}</p>;
  return <div className="space-y-2 rounded-xl bg-primary/5 p-3 break-words">
    <p className="text-sm font-semibold">JUNTOS · {categoryLabel(bill.category)}</p>
    <h3 className="text-lg font-bold">{bill.title}</h3>
    <p>{own ? uiText("Contribuição de {{name}}", { name: "@" + part.name }) : uiText("A sua contribuição · Organizador {{name}}", { name: "@" + bill.owner })}</p>
    <p>{bill.phase === 'before' ? uiText("Objectivo colectivo") : uiText("Total do grupo")} · {money(bill.total)}</p>
    <Progress bill={bill} />
    <Link className="inline-block underline py-2" to="/payment-point?tab=juntos#historico">{uiText("Ver histórico do JUNTOS")}</Link>
  </div>;
}

export function Juntos({ actor }: { actor: string }) {
  return <JuntosSession key={actor} actor={actor} />;
}
function JuntosSession({ actor }: { actor: string }) {
  const locale = useUiLocale();
  const tabs = [
    { id: 'new', label: uiText('Nova despesa') },
    { id: 'groups', label: uiText('Grupos') },
    { id: 'pending', label: uiText('Pendentes') },
    { id: 'history', label: uiText('Histórico') },
    { id: 'collaborate', label: uiText('Colaborar') },
  ];
  const storageKey = 'massa-juntos-draft:' + actor;
  const [saved] = useState(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (s?.expires > Date.now() && typeof s.title === 'string' && typeof s.total === 'string' &&
        ['equal','custom','percent','items'].includes(s.method) && Array.isArray(s.chosen) &&
        s.chosen.every((x: unknown) => typeof x === 'string') && Array.isArray(s.items) &&
        s.items.every((x: Item) => x && typeof x.label === 'string' && typeof x.value === 'string' &&
          Array.isArray(x.ids) && x.ids.every(id => typeof id === 'string')) &&
        s.fields && typeof s.fields === 'object') return s;
    } catch {}
    return {};
  });
  const initial = new URLSearchParams(window.location.hash.slice(1)).get('juntos') || '';
  const [tab, setTab] = useState(new URLSearchParams(window.location.hash.slice(1)).has('juntos-sala') ? 4 : initial ? 1 : window.location.hash === '#historico' ? 3 : 0);
  const [token, setToken] = useState(initial);
  const [invite, setInvite] = useState<{ title: string; owner: string }>();
  const [group, setGroup] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [title, setTitle] = useState<string>(saved.title || '');
  const [total, setTotal] = useState<string>(saved.total || '');
  const [category, setCategory] = useState<string>(categories.includes(saved.category) ? saved.category : categories[0]);
  const [phase, setPhase] = useState<keyof typeof phases>(['before','during','after'].includes(saved.phase) ? saved.phase : 'after');
  const [method, setMethod] = useState<keyof typeof methods>(saved.method || 'equal');
  const [fields, setFields] = useState<Record<string, string>>(saved.fields || {});
  const [items, setItems] = useState<Item[]>(saved.items || [blank()]);
  const photos=new Map<string,string|null>();
  const [chosen, setChosen] = useState<string[]>(saved.chosen || []);
  const [draft, setDraft] = useState<{
    id: string;
    total: number;
    parts: (Person & { amount: number })[];
  }>();
  const { contacts, loading, error } = useContacts();
  const query = useQuery({
    queryKey: ['massa-juntos', actor],
    queryFn: () => rpc<Dashboard>(actor, 'list'),
    retry: false,
    gcTime: 0,
    refetchInterval: 30000,
  });
  const groups = query.data?.groups || [];
  const people = new Map<string, Person>();
  for (const g of groups) for (const p of g.members) people.set(p.id, p);
  const aliases = new Map<string, string>();
  const favourites = new Set<string>();
  for (const c of contacts) {
    photos.set(c.contact_user_id,c.profile?.avatar_url||null);
    if (c.is_favorite) favourites.add(c.contact_user_id);
    aliases.set(c.contact_user_id, c.profile?.username || '');
    const id = c.contact_user_id;
    if (c.is_blocked) people.delete(id);
    else
      people.set(id, {
        id,
        name: c.nickname || c.profile?.display_name || c.profile?.username || uiText("Contacto"),
      });
  }
  people.delete(actor);
  const participants = [
    { id: actor, name: 'Eu' },
    ...chosen.map((id) => people.get(id) || { id, name: uiText('Indisponível') }),
  ];
  const bills = (query.data?.bills || []).filter(
    (b) => tab === 3 || b.parts.some((p) => p.status === 'pending'),
  );
  const [checked, setChecked] = useState(false);
  const allocation = method === 'custom' || method === 'percent'
    ? allocationCheck(total, participants.map(p => p.id), fields, method === 'percent') : null;
  const allocationRef = useRef<HTMLDivElement>(null);
  const mismatch = !!allocation && (allocation.difference !== 0 || allocation.invalid.length > 0 || allocation.missing.length > 0);
  const invalidField = (id: string) => !!allocation && (allocation.invalid.includes(id) || (checked && allocation.missing.includes(id)));
  const displayAllocation = (value: number) => method === 'percent'
    ? new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value / 10000) : money(value);
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify({title,total,chosen,items,fields,method,phase,category,expires:Date.now()+86400000})); }
    catch { setNotice(uiText("Rascunho indisponível neste dispositivo. Mantém o ecrã aberto.")); }
  }, [storageKey,title,total,chosen,items,fields,method,phase,category]);
  const productErrors: string[] = [];
  let productTotal = 0;
  items.forEach((item, i) => {
    try { productTotal += itemAmount(item); } catch(e) { productErrors.push(uiText("Produto {{number}}: {{reason}}", { number: i + 1, reason: walletServiceText(e) })); }
    if (!item.label.trim()) productErrors.push(uiText('Dá um nome ao produto {{number}}.', { number: i + 1 }));
    if (!item.ids.length) productErrors.push(uiText('Escolhe quem consumiu o produto {{number}}.', { number: i + 1 }));
    if (item.ids.some(id=>!participants.some(p=>p.id===id))) productErrors.push(uiText('Revê os participantes do produto {{number}}.', { number: i + 1 }));
  });
  let invoiceDifference: number | null = null;
  try { if(total.trim()) invoiceDifference = parseAmount(total)-productTotal; } catch {}
  function preview() {
    setChecked(true);
    if (mismatch) { setNotice(''); allocationRef.current?.scrollIntoView({block:'center',behavior:'smooth'}); return; }
    try {
      if (!title.trim()) throw Error('Preenche o nome da despesa no início do formulário.');
      if (loading) throw Error('Aguarda o carregamento dos contactos.');
      if (!chosen.length) throw Error('Selecciona pelo menos mais uma pessoa.');
      if (chosen.some(id=>!people.has(id))) throw Error('Um participante deixou de estar disponível. Retira o participante assinalado como Indisponível e selecciona-o novamente.');
      if (method === 'items' && productErrors.length) { setNotice(productErrors[0]); return; }
      if (method === 'items' && total.trim() && (invoiceDifference === null || invoiceDifference !== 0)) throw Error('Revê o total da factura e os produtos no resumo.');
      const cents = method === 'items' ? productTotal : parseAmount(total);
      const amounts = calculate(
        cents,
        participants.map((p) => p.id),
        method,
        fields,
        items,
      );
      setDraft({
        id: crypto.randomUUID(),
        total: cents,
        parts: participants.map((p, i) => ({ ...p, amount: amounts[i] })),
      });
      setNotice('');
    } catch (e) {
      setNotice(walletServiceText(e));
    }
  }
  async function act(action: string, data: object, done?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (action === 'inspect')
        setInvite(await rpc<{ title: string; owner: string }>(actor, action, data));
      else {
        await rpc<Dashboard>(actor, action, data);
        done?.();
        await query.refetch();
      }
    } catch {
      setNotice(
        action === 'inspect' || action === 'join'
          ? uiText("Convite inválido, fechado ou expirado.")
          : uiText("Não foi possível confirmar. Consulta o histórico antes de repetir. Verifica se todos têm acesso à carteira."),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function update(i: number, patch: Partial<Item>) {
    setItems(items.map((it, j) => (i === j ? { ...it, ...patch } : it)));
  }
  return (
    <section className="space-y-4">
      <header className="rounded-2xl bg-primary p-4 text-primary-foreground">
        <h2 className="text-xl font-bold">MASSA JUNTOS</h2>
        <p className="text-sm">{uiText('O dinheiro que nos une.')}</p>
        <p className="text-sm">{uiText('Despesas e objectivos partilhados · Simulação')}</p>
      </header>
      <div className="grid grid-cols-2 gap-2">
        {tabs.map(({ id, label }, i) => (
          <Button
            key={id}
            variant={tab === i ? 'default' : 'outline'}
            disabled={busy}
            onClick={() => {
              setNotice('');
              setTab(i);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {query.isPending ? (
        <p>{uiText("A carregar…")}</p>
      ) : query.isError ? (
        <Button onClick={() => void query.refetch()}>{uiText("Serviço indisponível · Tentar novamente")}</Button>
      ) : (
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          {tab === 4 && <JuntosCollab key={actor} actor={actor} title={title} items={items} invoiceTotal={total}
            onFinish={() => { void query.refetch(); setTab(2); }} />}
          {tab === 0 && !draft && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {([
                  [uiText('Dividir uma conta'), 'after', 'À mesa'],
                  [uiText('Recolher contribuições'), 'before', 'Contribuições'],
                  [uiText('Criar um objectivo'), 'before', 'Outras'],
                  [uiText('Solidariedade'), 'before', 'Solidariedade'],
                ] as const).map(([label, timing, kind]) => (
                  <Button key={kind} variant="outline" className="h-auto min-h-12 whitespace-normal"
                    onClick={() => { setPhase(timing); setCategory(kind); }}>
                    {label}
                  </Button>
                ))}
              </div>
              <p className="text-sm">{walletCopy(phases[phase])} · {categoryLabel(category)}. {uiText("O total inclui a sua parte. Pode ajustar os valores antes de enviar os pedidos.")}</p>
              <JuntosCapture guide={{
                contacts:Array.from(people.values(),p=>({...p,alias:aliases.get(p.id)})),
                initial:{title,total,chosen},
                review:plan=>{
                  try{
                    if(loading||!plan.title.trim()||!plan.chosen.length||plan.chosen.some(id=>!people.has(id)))throw Error('Confirme os participantes.');
                    const ids=[actor,...plan.chosen];
                    const cents=parseAmount(plan.total);
                    const amounts=calculate(cents,ids,'equal',{},[]);
                    setTitle(plan.title);setTotal(plan.total);setChosen(plan.chosen);setMethod('equal');
                    setDraft({id:crypto.randomUUID(),total:cents,parts:ids.map((id,i)=>({id,name:i===0?'Eu':people.get(id)!.name,amount:amounts[i]}))});
                    setNotice('');
                  }catch(e){setNotice(walletServiceText(e))}
                }
              }} onReceipt={(added, readTotal) => {
                setItems(previous => [...previous.filter(i=>i.label.trim()||i.value.trim()), ...added]);
                if(readTotal) setTotal(readTotal);
                setMethod('items'); setNotice(uiText("Confere os produtos importados e escolhe os consumidores."));
              }} onCommand={command => {
                if(command.kind==='title') setTitle(command.title);
                if(command.kind==='total') setTotal(command.total);
                if(command.kind==='equal') setMethod('equal');
                if(command.kind==='item') {
                  setItems(previous=>[...previous.filter(i=>i.label.trim()||i.value.trim()),command.item]);
                  setMethod('items');
                }
              }} />
              <div className={panel}>
                <label className="block">
                  {uiText("Finalidade")}
                  <select
                    className={field}
                    value={phase}
                    onChange={(e) => setPhase(e.target.value as typeof phase)}
                  >
                    {Object.entries(phases).map(([k, v]) => (
                      <option key={k} value={k}>
                        {walletCopy(v)}
                      </option>
                    ))}
                  </select>
                </label>
                <select
                  aria-label={uiText("Categoria")}
                  className={field}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>{categoryLabel(c)}</option>
                  ))}
                </select>
                <Input
                  placeholder={uiText("Nome da despesa ou objectivo")}
                  aria-label={uiText("Nome da despesa")}
                  maxLength={70}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <AmountInput placeholder={method === 'items' ? uiText("Total da factura (opcional)") : uiText("Total em Kz")} aria-label={uiText("Total em Kz")} value={total} onValueChange={setTotal} />
              </div>
              <div className={panel}>
                <h3 className="font-semibold">{uiText("Quem participa?")} · {participants.length}/50</h3>
                {groups
                  .filter((g) => g.own && g.members.length > 0)
                  .map((g) => (
                    <Button
                      key={g.id}
                      variant="outline"
                      onClick={() => {
                        const ids = Array.from(new Set([...chosen, ...g.members.map((m) => m.id)]));
                        if (ids.length > 49) return setNotice(uiText("Máximo de 50 pessoas contigo."));
                        setChosen(ids);
                      }}
                    >
                      + {g.title}
                    </Button>
                  ))}
                {loading&&<p>{uiText("A carregar…")}</p>}
                {error&&<p>{uiText("Contactos indisponíveis.")}</p>}
                <ParticipantPicker actor={actor} chosen={chosen} change={setChosen} people={Array.from(people.values(),p=>({...p,alias:aliases.get(p.id),favorite:favourites.has(p.id),photo:photos.get(p.id)}))}/>
                {method==='equal'&&<ShareSummary total={total} count={participants.length}/>}
                <Button variant="outline" onClick={() => setTab(1)}>
                  {uiText("Convidar por QR ou ligação")}
                </Button>
              </div>
              <div className={panel}>
                <select
                  aria-label={uiText("Divisão")}
                  className={field}
                  value={method}
                  onChange={(e) => {
                    setMethod(e.target.value as typeof method);
                    setFields({});
                  }}
                >
                  {Object.entries(methods).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {method === 'equal' && (
                  <p>{uiText("Inclui a tua parte. Os cêntimos restantes seguem a ordem de selecção.")}</p>
                )}
                {(method === 'custom' || method === 'percent') &&
                  participants.map((p) => (
                    <label key={p.id} className="block">
                      {p.id === actor ? uiText('Eu') : p.name} · {method === 'percent' ? '%' : 'Kz'}
                      {method === 'custom' ? <AmountInput aria-invalid={invalidField(p.id)} aria-describedby={mismatch ? 'allocation-status' : undefined} className={invalidField(p.id) ? 'border-destructive ring-1 ring-destructive' : ''} value={fields[p.id] || ''} onValueChange={value => setFields({...fields,[p.id]:value})} /> :
                      <AmountInput suffix="%" aria-invalid={invalidField(p.id)} aria-describedby={mismatch ? 'allocation-status' : undefined} className={invalidField(p.id) ? 'border-destructive ring-1 ring-destructive' : ''} value={fields[p.id] || ''} onValueChange={value => setFields({...fields,[p.id]:value})} />}
                    </label>
                  ))}
                {method === 'items' && (
                  <>
                    {items.map((it, i) => (
                      <div className="space-y-2 border-t pt-3" key={i}>
                        <Input
                          placeholder={uiText("Produto")}
                          value={it.label}
                          onChange={(e) => update(i, { label: e.target.value })}
                        />
                        <label className="block">{uiText("Quantidade")}<Input inputMode="numeric" value={it.quantity ?? '1'} onChange={e=>update(i,{quantity:e.target.value})}/></label>
                        <AmountInput placeholder={uiText("Preço unitário em Kz")} value={it.value} onValueChange={value => update(i, { value })} />
                        <div className="flex gap-2"><Button variant="outline" onClick={()=>update(i,{ids:[actor]})}>{uiText("Só eu")}</Button><Button variant="outline" onClick={()=>update(i,{ids:participants.map(p=>p.id)})}>{uiText("Todos")}</Button></div>
                        {participants.map((p) => (
                          <label className="block py-2" key={p.id}>
                            <input
                              type="checkbox"
                              checked={it.ids.includes(p.id)}
                              onChange={() => update(i, { ids: toggle(it.ids, p.id) })}
                            />{' '}
                            {p.id === actor ? uiText('Eu') : p.name}
                          </label>
                        ))}
                        <Button
                          variant="ghost"
                          onClick={() => setItems(items.filter((_, j) => j !== i))}
                        >
                          {uiText("Retirar produto")}
                        </Button>
                      </div>
                    ))}
                    <Button variant="outline" onClick={() => setItems([...items, blank()])}>
                      {uiText("+ Produto")}
                    </Button>
                  </>
                )}
              </div>
              <div ref={allocationRef}>
                {method === 'items' && <div role="status" className="sticky bottom-24 rounded-xl border bg-background p-3">
                  <p>{uiText("Produtos registados ·")} <strong>{money(productTotal)}</strong></p>
                  {invoiceDifference !== null && <p>{invoiceDifference > 0 ? uiText("Faltam produtos no valor de {{amount}}", { amount: money(invoiceDifference) })
                    : invoiceDifference < 0 ? uiText("Produtos excedem a factura em {{amount}}", { amount: money(-invoiceDifference) })
                      : uiText("Diferença: {{amount}}", { amount: money(0) })}</p>}
                  {!total.trim() && <p>{uiText("O total será calculado pelos produtos.")}</p>}
                  {productErrors[0] && <p className="text-destructive">{productErrors[0]}</p>}
                </div>}
                {allocation && <div id="allocation-status" role="status" aria-live="polite" className={`rounded-xl border p-3 space-y-1 ${mismatch ? 'border-amber-500 bg-amber-500/10' : 'border-primary'}`}>
                  <p>{uiText("Total esperado ·")} <strong>{displayAllocation(allocation.expected)}</strong></p>
                  <p>{uiText("Soma introduzida ·")} <strong>{displayAllocation(allocation.sum)}</strong></p>
                  <p className="font-semibold">{allocation.difference > 0 ? uiText("Falta distribuir {{amount}}", { amount: displayAllocation(allocation.difference) })
                    : allocation.difference < 0 ? uiText("Excesso de {{amount}}", { amount: displayAllocation(-allocation.difference) }) : uiText("Total distribuído")}</p>
                  {allocation.missing.length > 0 && <p>{uiText("Parcelas por preencher: {{total}}.", { total: allocation.missing.length })}</p>}
                  {allocation.invalid.length > 0 && <p>{uiText("Corrige os campos assinalados. Usa valores válidos até ao total. As parcelas dos convidados devem ser superiores a zero.")}</p>}
                  {mismatch && !allocation.invalid.length && !allocation.missing.length && <p>{uiText("Ajusta uma ou mais parcelas. A diferença não permite identificar automaticamente qual delas está errada.")}</p>}
                </div>}
              </div>
              <Button className="w-full" onClick={preview}>
                {uiText("Conferir divisão")}
              </Button>
            </>
          )}
          {tab === 0 && draft && (
            <div className={panel}>
              <h3 className="font-semibold">
                {title} · {money(draft.total)}
              </h3>
              {draft.parts.map((p) => (
                <div className="flex justify-between gap-2" key={p.id}>
                  <span className="min-w-0 break-words">{p.id === actor ? uiText("Eu") : p.name}{aliases.get(p.id) && <small className="block text-muted-foreground">@{aliases.get(p.id)}</small>}</span>
                  <strong>{money(p.amount)}</strong>
                </div>
              ))}
              <p className="text-sm">
                {uiText("Os pedidos de teste ficam nos Pendentes de cada participante. A tua parcela não gera pedido. Cada pessoa confirma o pagamento. O organizador recebe os valores simulados.")}
              </p>
              <Button
                className="w-full"
                onClick={() =>
                  void act(
                    'bill',
                    {
                      ...draft,
                      parts: draft.parts.map(({ id, amount }) => ({ id, amount })),
                      phase,
                      title,
                      category,
                    },
                    () => {
                      rememberParticipants(actor,chosen);
                      setTab(2);
                      setTitle('');
                      setDraft(undefined);
                      setChosen([]);
                      setFields({});
                      setItems([blank()]);
                      setTotal('');
                      setNotice(uiText("Pedidos criados. Sem débitos automáticos."));
                    },
                  )
                }
              >
                {uiText("Criar {{total}} pedido(s) de teste", { total: draft.parts.length - 1 })}
              </Button>
              <Button variant="outline" onClick={() => setDraft(undefined)}>
                {uiText("Editar divisão")}
              </Button>
            </div>
          )}
          {tab === 1 && (
            <>
              <div className={panel}>
                <Input
                  placeholder={uiText("Nome do grupo permanente")}
                  maxLength={70}
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                />
                <Button
                  disabled={!group.trim()}
                  onClick={() =>
                    void act('group', { id: crypto.randomUUID(), title: group }, () => setGroup(''))
                  }
                >
                  {uiText("Criar grupo")}
                </Button>
                <Input
                  placeholder={uiText("Colar código ou ligação")}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value.trim().split('#juntos=').pop() || '');
                    setInvite(undefined);
                  }}
                />
                {!invite ? (
                  <Button
                    variant="outline"
                    disabled={!token}
                    onClick={() => void act('inspect', { token })}
                  >
                    {uiText("Ver convite")}
                  </Button>
                ) : (
                  <>
                    <p>
                      {invite.title} · {uiText("{{name}} poderá ver o teu perfil e incluir-te em despesas. Entrar não autoriza débitos.", { name: "@" + invite.owner })}
                    </p>
                    <Button
                      onClick={() =>
                        void act('join', { token }, () => {
                          setNotice(uiText("Participação confirmada. Nenhum débito foi efectuado."));
                          setToken('');
                          setInvite(undefined);
                          window.history.replaceState(
                            window.history.state,
                            '',
                            window.location.pathname + window.location.search,
                          );
                        })
                      }
                    >
                      {uiText("Quero participar")}
                    </Button>
                  </>
                )}
              </div>
              {groups.map((g) => {
                const url =
                  window.location.origin + window.location.pathname + '?tab=juntos#juntos=' + g.token;
                return (
                  <div className={panel} key={g.id}>
                    <h3 className="font-semibold">
                      {g.title} · @{g.owner}
                    </h3>
                    {g.own ? (
                      <>
                        {g.token && (
                          <>
                            <QRCodeSVG value={url} size={184} includeMargin className="mx-auto" />
                            <p className="text-sm">
                              {uiText("Convite por 24 horas. Quem receber a ligação poderá aderir. Partilha em privado.")}
                            </p>
                            <Input readOnly value={url} onFocus={(e) => e.target.select()} />
                            <Button
                              variant="outline"
                              onClick={async () => {
                                try {
                                  if (navigator.share) await navigator.share({ title: g.title, url });
                                  else {
                                    await navigator.clipboard.writeText(url);
                                    setNotice(uiText("Ligação copiada."));
                                  }
                                } catch {
                                  setNotice(uiText("Podes copiar a ligação acima."));
                                }
                              }}
                            >
                              {uiText("Partilhar convite")}
                            </Button>
                            <Button variant="ghost" onClick={() => void act('close', { id: g.id })}>
                              {uiText("Fechar convite")}
                            </Button>
                          </>
                        )}
                        {!g.token && (
                          <Button onClick={() => void act('rotate', { id: g.id })}>{uiText("Novo convite")}</Button>
                        )}
                        {g.members.map((m) => (
                          <div key={m.id} className="flex items-center justify-between gap-2">
                            @{m.name}
                            <Button
                              variant="ghost"
                              onClick={() => void act('remove', { id: g.id, member: m.id })}
                            >
                              {uiText("Retirar")}
                            </Button>
                          </div>
                        ))}
                        <Button
                          disabled={!!draft || !g.members.length}
                          onClick={() => {
                            setChosen(g.members.map((m) => m.id));
                            setTab(0);
                          }}
                        >
                          {uiText("Usar na divisão")}
                        </Button>
                      </>
                    ) : (
                      <Button variant="outline" onClick={() => void act('leave', { id: g.id })}>
                        {uiText("Sair do grupo")}
                      </Button>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {(tab === 2 || tab === 3) && (
            <>
              <Button variant="outline" onClick={() => void query.refetch()}>
                {uiText("Actualizar")}
              </Button>
              {!bills.length && <p>{uiText("Sem despesas nesta lista.")}</p>}
              {bills.map((b) => {
                return (
                  <article key={b.id} className={panel}>
                    <p className="text-sm">
                      {categoryLabel(b.category)} · {walletCopy(phases[b.phase])} ·{' '}
                      {new Date(b.created).toLocaleDateString(locale)}
                    </p>
                    <h3 className="font-semibold break-words">
                      {b.title} · {money(b.total)}
                    </h3>
                    <p>{uiText("Organizador {{name}}", { name: "@" + b.owner })}</p>
                    <Progress bill={b} />
                    {b.parts.map((p) => (
                      <div key={p.request || 'self'} className="border-t space-y-2 py-2">
                        <p>
                          @{p.name} · {money(p.amount)} · {contributionState(p.status)}
                        </p>
                        {p.request && (
                          <Button asChild variant="outline">
                            <Link to={'/payment-point/' + p.request}>
                              {!b.own && p.status === 'pending' ? uiText("Rever e pagar") : uiText("Ver pedido")}
                            </Link>
                          </Button>
                        )}
                      </div>
                    ))}
                  </article>
                );
              })}
            </>
          )}
        </fieldset>
      )}
      {notice && (
        <p role="status" className="rounded-lg border p-3">
          {notice}
        </p>
      )}
    </section>
  );
}

