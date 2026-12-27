import React,{useEffect,useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {encodeTap} from './format';
export function SiteLink({id}:{id?:string}) {
 const [site,set]=useState('');
 useEffect(()=>{
   let active=true;
   if(import.meta.env.VITE_SUPABASE_URL==='https://bloylbicrdmiuemdodpb.supabase.co'){
     void supabase.rpc('massa_tap_site' as never).then(({data,error})=>{
       const origin=String(data||'');
       if(active&&!error&&/^https:\/\/[a-z0-9][a-z0-9.-]+\.[a-z]+$/.test(origin)) set(origin);
     });
   }
   return()=>{active=false};
 },[]);
 if(!site)return <p role="status">A carteira segura ainda não está disponível. Pode testar a leitura sem débito.</p>;
 return <div className="space-y-2">
   <a className="block rounded-xl bg-teal-700 text-white text-center font-bold p-4" target="_blank" rel="noopener noreferrer"
    href={site+'/'+(id?'#'+encodeTap(id):'')}>{id?'Rever com a chave da carteira':'Abrir carteira de teste segura'}</a>
   <p>Inicie a sessão de teste no navegador antes de gerar o pedido. O prazo é de 30 segundos.</p>
 </div>;
}
