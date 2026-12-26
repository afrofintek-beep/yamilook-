import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { access } from './Access';
import { kumosiCopy } from './copy';
import { uiText, useUiLocale } from '@/i18n/ui-copy';

type Decision = 'approved' | 'denied' | 'suspended';
type Entry = { user_id: string; display_name: string | null; username: string | null; state: Decision | 'pending'; expires_at: string | null };
type Audit = { id: number; actor: string | null; subject: string | null; state: Decision; created_at: string };
const labels = { pending: 'A aguardar aprovação', approved: 'Acesso autorizado', denied: 'Acesso recusado', suspended: 'Acesso suspenso' } as const;
const actions = [['approved', 'Aprovar por 30 dias'], ['denied', 'Recusar'], ['suspended', 'Suspender']] as const;

export default function AdminKumosi() {
 const locale = useUiLocale();
 const copy = kumosiCopy();
 const [rows, setRows] = useState<Entry[]>([]);
 const [audit, setAudit] = useState<Audit[]>([]);
 const [busy, setBusy] = useState(true);
 const [error, setError] = useState(false);
 const [confirm, setConfirm] = useState<{row: Entry; decision: Decision; label: string} | null>(null);
 const [search, setSearch] = useState('');
 const [filter, setFilter] = useState('all');
 const [loaded, setLoaded] = useState(false);
 async function refresh() {
  const status = await access('status');
  if (status?.admin !== true) throw new Error('admin_required');
  const [entries, history] = await Promise.all([access('list'), access('audit')]);
  if (!Array.isArray(entries) || !Array.isArray(history)) throw new Error('invalid_admin_response');
  setRows(entries); setAudit(history); setLoaded(true);
 }
 async function run(task: () => Promise<void>) {
  setBusy(true); setError(false);
  try { await task(); } catch { setError(true); setLoaded(false); setRows([]); setAudit([]); setConfirm(null); }
  finally { setBusy(false); }
 }
 useEffect(() => { void run(refresh); }, []);
 const stateOf = (row: Entry) => row.state === 'approved' && (!row.expires_at || Date.parse(row.expires_at) <= Date.now()) ? 'expired' : row.state;
 const visible = rows.filter(row => (filter === 'all' || stateOf(row) === filter) && [row.display_name,row.username].some(value => (value ?? '').toLowerCase().includes(search.trim().toLowerCase())));
 const name = (id: string | null) => rows.find(row => row.user_id === id)?.display_name || id || '—';
 return <section className="space-y-4" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
  <h2 className="text-lg font-semibold">{copy['Administrar acessos KUMOSI']}</h2>
  <Button disabled={busy} variant="outline" onClick={() => void run(refresh)}>{uiText('Actualizar pedidos')}</Button>
  {busy && <p role="status">{uiText('A carregar utilizadores...')}</p>}
  {error && <p role="alert">{copy['Não foi possível confirmar o acesso.']}</p>}
  {loaded && <>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{(['pending','approved','expired','denied','suspended'] as const).map(state => <button key={state} type="button" aria-pressed={filter===state} onClick={() => setFilter(filter===state?'all':state)} className="rounded-xl border p-3 text-start aria-pressed:bg-muted"><strong className="block">{rows.filter(row=>stateOf(row)===state).length}</strong>{copy[state==='expired'?'Acesso expirado':labels[state]]}</button>)}</div>
   <input className="w-full rounded-lg border bg-background p-3" aria-label={uiText('Pesquisar utilizadores')} placeholder={uiText('Pesquisar utilizadores')} value={search} onChange={e=>setSearch(e.target.value)}/>
   {visible.length===0 && <p>{uiText('Nenhum utilizador corresponde aos filtros e à pesquisa.')}</p>}
   {visible.map(row=><article key={row.user_id} className="space-y-2 rounded-xl border p-3">
    <p className="font-medium"><bdi>{row.display_name || row.user_id}</bdi> <bdi>{row.username && '@'+row.username}</bdi></p>
    <p>{copy[stateOf(row)==='expired'?'Acesso expirado':labels[row.state]]}</p>
    {row.expires_at && <time dateTime={row.expires_at}>{new Date(row.expires_at).toLocaleString(locale,{timeZone:'Africa/Luanda'})}</time>}
    <div className="flex flex-wrap gap-2">{actions.map(([decision,label])=><Button key={decision} variant={decision==='approved'?'default':'outline'} disabled={busy||!!confirm} onClick={()=>setConfirm({row,decision,label})}>{copy[label]}</Button>)}</div>
   </article>)}
   {confirm && <div role="group" className="rounded-xl border p-3 space-y-2"><p>{copy[confirm.label]} · {confirm.row.display_name || confirm.row.user_id}</p><div className="flex gap-2"><Button disabled={busy} onClick={()=>{const target=confirm;setConfirm(null);void run(async()=>{await access('decide',target.row.user_id,target.decision);await refresh();});}}>{uiText('Confirmar')}</Button><Button variant="outline" onClick={()=>setConfirm(null)}>{uiText('Cancelar')}</Button></div></div>}
   <h3 className="font-semibold">{uiText('Histórico de operações')}</h3>
   {audit.map(item=><article key={item.id} className="rounded-xl border p-3 text-sm"><p><bdi>{name(item.actor)}</bdi> {locale==='ar'?'←':'→'} <bdi>{name(item.subject)}</bdi></p><p>{copy[labels[item.state]]}</p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(locale,{timeZone:'Africa/Luanda'})}</time></article>)}
  </>}
 </section>;
}
