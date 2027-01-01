import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';

const db: SupabaseClient = supabase;
const slug = 'reveillon-2027';
export default function ChuvaEvent(){
  const [page,setPage] = useState<{title:string; welcome:string} | null>(null);
  const [owner,setOwner] = useState(false);
  const [status,setStatus] = useState('A carregar…');
  const [draft,setDraft] = useState('');
  useEffect(()=>{
    let live=true;
    async function load(){
      const {data,error}=await db.from('business_event_pages').select('title,welcome').eq('slug',slug).single();
      if(!live)return;
      if(error || !data){ setStatus('Página indisponível. Tenta novamente.'); return; }
      setPage(data);setDraft(data.welcome);setStatus('');
      const session=await db.auth.getSession();
      if(session.data.session){
        const result=await db.rpc('my_business_event_pages');
        if(live)setOwner(result.data?.includes(slug)===true);
      }
    }
    load().catch(()=>{if(live)setStatus('Verifica a ligação à Internet.')});
    return ()=>{live=false};
  },[]);
  async function save(){
    if(!page || !draft.trim())return;
    setStatus('A guardar…');
    const {data,error}=await db.from('business_event_pages').update({welcome:draft.trim()}).eq('slug',slug).select('title,welcome').single();
    if(error || !data){setStatus('Não foi possível guardar. Confirma a conta da empresa.');return}
    setPage(data);setStatus('Mensagem guardada.');
  }
  return <main className="mx-auto max-w-xl space-y-6 px-5 pb-32 pt-10">
    <Link to="/feed" className="font-medium">← YAMILOOK</Link>
    {page && <>
      <header className="rounded-3xl bg-[#153c30] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#efdcab]">Chuva de Ideias</p>
        <h1 className="my-5 font-serif text-4xl">{page.title}</h1>
        <p>Futungo de Belas · Luanda</p>
        <p className="mt-6 text-sm">Patrocínio da AfroFinTek</p>
      </header>
      <p className="whitespace-pre-wrap break-words leading-relaxed">{page.welcome}</p>
      <section className="space-y-4 rounded-3xl border p-5">
        <h2 className="font-serif text-2xl">Memórias da festa</h2>
        <p>Usa o PDF ou o código do convite VIP para ver e enviar vídeos. Podes entrar mesmo que não tenhas feito o check-in.</p>
        <a className="block rounded-full bg-[#21503c] p-4 text-center font-semibold text-white" href="/app/reveillon-2027.html">Ver e partilhar vídeos</a>
      </section>
      <Link className="block underline" to="/reveillon">Acessos do MOKUBICO</Link>
      {owner && <details><summary>Gerir a mensagem da Chuva de Ideias</summary>
        <label>Mensagem pública<textarea className="my-3 block w-full rounded-xl border bg-background p-3" rows={5} maxLength={500} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
        <button className="rounded-full bg-primary px-5 py-3 text-primary-foreground" disabled={!draft.trim()} onClick={()=>save().catch(()=>setStatus('Erro ao guardar.'))}>Guardar mensagem</button>
      </details>}
    </>}
    <p role="status">{status}</p>
  </main>
}