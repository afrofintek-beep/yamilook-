import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { pdf } from './swegDemoPdf.js';

const labels = {Pending:'Pendente',Issued:'Emitido',Rejected:'Rejeitado'};
const style = 'rounded-lg border px-3 py-2 text-sm';
function number(row, credit) {
  return (credit ? 'NC ' : 'FT ') + row.id.slice(0,13).toUpperCase();
}
function preview(row, credit) {
  const base = row.cents * row.qty;
  const tax = Math.round(base * 14 / 100);
  return URL.createObjectURL(pdf({
    credit, base, tax, total:base+tax, channel:row.channel,
    merchant:'SIM-'+row.business_id.slice(0,8), payment:'SIM-'+row.id.slice(0,13),
    payload:{
      documentNo:number(row,credit),companyName:'CLIENTE FICTICIO',
      documentDate:(credit ? row.credit_at : row.created_at).slice(0,10),
      lines:[{productDescription:'TESTE ART-01',quantity:row.qty,unitPrice:row.cents/100,
        referenceInfo:{reference:number(row,false)}}]
    }
  }));
}

export default function SwegDemo({ businessId, ownerId }) {
  const [rows,setRows] = useState([]);
  const [page,setPage] = useState(0);
  const [query,setQuery] = useState('');
  const [version,reload] = useState(0);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [url,setUrl] = useState('');
  const [filter,setFilter] = useState('');
  const [kind,setKind] = useState('');
  const [selected,select] = useState(null);
  const [subtotal,setSubtotal] = useState(250000);
  const money = cents => (cents/100).toLocaleString('pt-PT',{minimumFractionDigits:2})+' Kz';
  useEffect(()=>()=>{ if(url) URL.revokeObjectURL(url); },[url]);
  useEffect(()=>{
    let active=true;
    setBusy(true);
    setRows([]);
    setUrl('');
    const request=supabase.from('sweg_demo').select('*').eq('business_id',businessId)
      .eq('owner_id',ownerId).order('created_at',{ascending:false}).order('id')
      .range(page*20,page*20+20);
    Promise.resolve(request).then(({data,error:failure})=>{
      if(!active) return;
      setRows(data || []);
      setError(failure ? 'Histórico indisponível. Verifique o acesso e a configuração da demonstração.' : '');
      setBusy(false);
    });
    return ()=>{active=false;};
  },[businessId,ownerId,page,version]);

  async function save(request) {
    if(busy) return;
    setBusy(true);
    setUrl('');
    try {
      const {error:failure}=await request.select('id').single();
      if(failure) throw failure;
      setQuery(''); setFilter(''); setKind('');
      setPage(0);
      reload(v=>v+1);
    } catch {
      setError('Operação não confirmada. Actualize o histórico antes de repetir.');
      setBusy(false);
    }
  }
  function create(event) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    save(supabase.from('sweg_demo').insert({business_id:businessId,
      qty:Number(form.get('qty')),cents:Math.round(Number(form.get('price'))*100),channel:form.get('channel')}));
  }
  function change(row,field,status) {
    save(supabase.from('sweg_demo').update({[field]:status}).eq('id',row.id)
      .eq('business_id',businessId).eq('owner_id',ownerId));
  }
  const docs=rows.slice(0,20).flatMap(row=>(row.nc ? ['nc','ft'] : ['ft']).map(field=>{
    const credit=field==='nc';
    const title=number(row,credit);
    const status=row[field];
    const day=(credit ? row.credit_at : row.created_at).slice(0,10);
    const total=row.qty*row.cents;
    if((filter && filter!==status) || (kind && kind!==field)) return null;
    if(![title,labels[status],row.channel,day].join(' ').toLowerCase().includes(query.toLowerCase())) return null;
    return <article key={row.id+field} className="border-t py-3 space-y-2">
      <strong>{title} · {labels[status]}</strong>
      <p>{row.channel} · {day} · {credit?'−':''}{((total+Math.round(total*14/100))/100).toFixed(2)} Kz</p>
      <div className="flex flex-wrap gap-2">
        {status==='Pending' && ['Issued','Rejected'].map(next=>
          <button className={style} key={next} onClick={()=>change(row,field,next)}>{next==='Issued'?'Aprovar':'Rejeitar'}</button>)}
        {status==='Issued' && <button className={style} onClick={()=>{select({title,day,total,row,credit});setUrl(preview(row,credit));}}>Ver PDF</button>}
        {!credit && status==='Issued' && !row.nc && <button className={style} onClick={()=>change(row,'nc','Pending')}>Nota de crédito integral</button>}
      </div>
    </article>;
  })).filter(Boolean);
  return <section className="space-y-3 rounded-xl border p-4">
    <h2 className="font-semibold">Facturação SWEG · Demonstração</h2>
    <p className="text-sm">Sem valor fiscal. Venda fictícia com IVA simulado de 14%. Histórico privado do titular.</p>
    {error && <p role="alert">{error}</p>}
    <button className={style} disabled={busy} onClick={()=>reload(v=>v+1)}>Actualizar histórico</button>
    <fieldset disabled={busy || !!error} className="min-w-0 space-y-3">
      <form onInput={e=>{
        const data = new FormData(e.currentTarget);
        setSubtotal(Number(data.get('qty'))*Math.round(Number(data.get('price'))*100));
      }} onSubmit={create} className="grid gap-2">
        <select className={style} name="channel" aria-label="Aplicação"><option>YAMILOOK</option><option>KOSOLOLA</option></select>
        <label>Quantidade<input className={style+' w-full'} name="qty" type="number" min="1" max="999" required defaultValue="1"/></label>
        <label>Preço unitário (Kz)<input className={style+' w-full'} name="price" type="number" min="0.01" max="1000000" step="0.01" required defaultValue="2500"/></label>
        <output className="rounded-lg bg-muted p-3 text-sm">
          IVA · {money(Math.round(subtotal*14/100))}<br/>
          <strong>Total · {money(subtotal+Math.round(subtotal*14/100))}</strong>
        </output>
        <button className={style+' bg-primary text-primary-foreground'}>Simular venda</button>
      </form>
      <h3 className="font-semibold">Histórico · Página {page+1}</h3>
      <div className="grid grid-cols-2 gap-2">
        <select className={style+' min-w-0'} aria-label="Documento" value={kind} onChange={e=>setKind(e.target.value)}>
          <option value="">Todos os tipos</option><option value="ft">Facturas</option><option value="nc">Notas de crédito</option>
        </select>
        <select className={style+' min-w-0'} aria-label="Estado" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">Todos os estados</option>
          {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <input type="search" className={style+' w-full'} placeholder="Pesquisar nesta página" aria-label="Pesquisar nesta página" value={query} onChange={e=>setQuery(e.target.value)}/>
      {busy?'A actualizar…':docs.length?docs:'Sem documentos nesta selecção.'}
      <div className="flex justify-between">
        <button disabled={!page} className={style} onClick={()=>setPage(page-1)}>Anterior</button>
        <button disabled={rows.length<=20} className={style} onClick={()=>setPage(page+1)}>Seguinte</button>
      </div>
    </fieldset>
    {url && <dialog ref={node=>{if(node && !node.open) node.showModal();}} onClose={()=>setUrl('')} className="m-auto w-11/12 max-w-xl rounded-xl p-3">
      <div className="flex flex-wrap gap-3"><button onClick={()=>setUrl('')}>Fechar</button>
      <a target="_blank" rel="noopener" href={url}>Abrir PDF</a><a href={url} download={'DEMO-'+selected.title.replace(' ','-')+'.pdf'}>Descarregar</a></div>
      <div className="my-3 rounded-xl border p-3 text-sm">
        <strong>{selected.title} · Sem valor fiscal</strong>
        <p>{selected.day} · {selected.row.channel}</p>
        {selected.credit && <p>Factura original · {number(selected.row,false)}</p>}
        <p>{selected.row.qty} × {money(selected.row.cents)} · IVA {money(Math.round(selected.total*14/100))}</p>
        <strong>{selected.credit?'Total a creditar':'Total'} · {money(selected.total+Math.round(selected.total*14/100))}</strong>
      </div>
      <iframe title="PDF sem valor fiscal" src={url} className="h-[65vh] w-full"/>
    </dialog>}
  </section>;
}
