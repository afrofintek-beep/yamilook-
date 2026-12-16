import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money, parseAmount } from './api';
import { itemAmount, type Item } from './juntos';
import { supabase } from '@/integrations/supabase/client';

type Room={id:string;title:string;revision:number;own:boolean;closed:boolean;bill:string|null;token:string|null;
 items:{index:number;label:string;amount:number;mine:boolean;count:number}[];
 participants:{id:string;name:string;amount:number;confirmed:boolean}[]};
async function action<T>(actor:string,verb:string,data:object={}){
 const r=await supabase.rpc('massa_juntos_collab' as never,{p_action:verb,p_data:{...data,actor}} as never);
 if(r.error)throw new Error(r.error.code==='40001'?'A divisão mudou. Actualiza e confirma novamente.':'Não foi possível concluir. Verifica o convite, os acessos e as confirmações.');
 return r.data as T;
}
export function JuntosCollab({actor,title,items,invoiceTotal,onFinish}:{actor:string;title:string;items:Item[];invoiceTotal:string;onFinish:()=>void}){
 const [id,setId]=useState('');
 const [token,setToken]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('juntos-sala')||'');
 const [invitation,setInvitation]=useState<{id:string;title:string;owner:string}|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const cache=useQueryClient();
 const list=useQuery({queryKey:['juntos-rooms',actor],queryFn:()=>action<{id:string;title:string;closed:boolean;bill:string|null}[]>(actor,'list'),retry:false,refetchInterval:15000});
 const room=useQuery({queryKey:['juntos-room',actor,id],enabled:!!id,queryFn:()=>action<Room>(actor,'get',{id}),retry:false,refetchInterval:3000});
 async function run(verb:string,data:object={},revision?:number){
   if(busy)return;setBusy(true);setNotice('');
   try{
     if(verb==='inspect'){setInvitation(await action(actor,verb,{token}));return;}
     const r=await action<Room & {left?:boolean}>(actor,verb,{id,...data,...revision!==undefined?{revision}:{}});
     if(r.left){setId('');await list.refetch();return;}
     setId(r.id);cache.setQueryData(['juntos-room',actor,r.id],r);
     await list.refetch();
     if(verb==='join'){setInvitation(null);setToken('');}
     if(verb==='finish')onFinish();
   }catch(e){setNotice((e as Error).message);if(id)await room.refetch();}
   finally{setBusy(false);}
 }
 function create(){
   try{
     if(!title.trim()||!items.length||items.some(i=>!i.label.trim()))throw Error('Preenche o título e os produtos na Nova despesa.');
     const prepared=items.map(i=>({label:(i.quantity||'1')+' × '+i.label,amount:itemAmount(i)}));
     if(invoiceTotal.trim() && parseAmount(invoiceTotal)!==prepared.reduce((s,i)=>s+i.amount,0))throw Error('A soma dos produtos não corresponde ao total da factura. Revê a Nova despesa.');
     if(prepared.reduce((s,i)=>s+i.amount,0)>100000000)throw Error('Total acima do limite de teste.');
     if(window.confirm(money(prepared.reduce((s,i)=>s+i.amount,0))+' · '+prepared.length+' produtos. Abrir esta despesa para escolha de consumos? Os participantes poderão ver os produtos, nomes e parcelas. Os produtos ficam fixos nesta sessão.'))
       void run('create',{id:crypto.randomUUID(),title,items:prepared});
   }catch(e){setNotice((e as Error).message);}
 }
 const r=room.isError?undefined:room.data;
 const allReady=!!r&&r.participants.length>=2&&r.participants.every(p=>p.confirmed)&&r.items.every(i=>i.count>0);
 const url=r?.token?window.location.origin+window.location.pathname+'?tab=juntos#juntos-sala='+r.token:'';
 return <section className="rounded-2xl border p-4 space-y-3">
   <h3 className="text-lg font-semibold">Escolher consumos em conjunto</h3>
   <p className="text-sm">Cada pessoa marca os seus produtos. Actualização automática a cada 3 segundos. Entrar e confirmar consumos não faz um pagamento.</p>
   {list.isError?<Button onClick={()=>void list.refetch()}>Colaboração indisponível · Tentar novamente</Button>:<>
     <Button disabled={busy||list.isPending} onClick={create}>Abrir com os produtos do rascunho</Button>
     <Input aria-label="Convite de colaboração" value={token} placeholder="Colar ligação ou código" onChange={e=>{setToken(e.target.value.trim().split('#juntos-sala=').pop()||'');setInvitation(null);}}/>
     <Button disabled={busy||!token} variant="outline" onClick={()=>void run('inspect')}>Ver convite</Button>
     {invitation&&<div className="rounded-lg border p-3"><p>{invitation.title} · @{invitation.owner}</p><p>Os participantes verão o teu nome e a tua parcela.</p><Button disabled={busy} onClick={()=>void run('join',{token})}>Entrar e escolher consumos</Button></div>}
     <div className="grid gap-2">{list.data?.map(a=><Button key={a.id} variant="outline" disabled={busy} onClick={()=>setId(a.id)}>{a.title} · {a.closed?'Fechada':'Em curso'}</Button>)}</div>
   </>}
   {id&&room.isError&&<p role="alert">Não foi possível actualizar esta despesa. <button className="underline" onClick={()=>void room.refetch()}>Actualizar</button></p>}
   {id&&room.isPending&&<p>A carregar despesa…</p>}
   {r&&<div className="space-y-3 border-t pt-3">
     <h4 className="font-semibold">{r.title}</h4>
     {r.token&&<details><summary>Convidar por QR ou ligação</summary><QRCodeSVG size={180} includeMargin value={url}/><Input readOnly value={url} onFocus={e=>e.target.select()}/><Button onClick={async()=>{try{await navigator.clipboard.writeText(url);setNotice('Convite copiado.');}catch{setNotice('Selecciona e copia a ligação acima.');}}}>Copiar convite</Button><p>Convite válido durante 24 horas. Partilha em privado.</p></details>}
     {r.items.map(i=><label key={i.index} className="flex gap-3 items-start border-t py-3">
       <input type="checkbox" checked={i.mine} disabled={busy||r.closed} onChange={e=>void run('claim',{item:i.index,selected:e.target.checked},r.revision)}/>
       <span>{i.label} · {money(i.amount)}<small className="block">{i.count} pessoa(s) · {i.count?money(Math.floor(i.amount/i.count))+' por pessoa, com ajuste dos cêntimos':'Sem consumidor'}</small></span>
     </label>)}
     {r.participants.map(p=><p key={p.id}>@{p.name} · <strong>{money(p.amount)}</strong> · {p.confirmed?'Confirmado':'Por confirmar'}</p>)}
     {!r.closed&&<>
       <p className="text-sm">Uma alteração aos participantes ou consumos exige nova confirmação de todos.</p>
       <Button disabled={busy||!r.items.every(i=>i.count>0)} onClick={()=>void run('confirm',{},r.revision)}>Confirmar a minha parcela</Button>
       {r.own?<><Button disabled={busy||!allReady} onClick={()=>{if(window.confirm('Criar os pedidos de teste com estas parcelas? Cada pessoa confirma o pagamento na carteira.'))void run('finish',{},r.revision);}}>Criar pedidos confirmados</Button>
         <Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm('Fechar esta colaboração sem criar pedidos?'))void run('close',{},r.revision);}}>Fechar colaboração</Button></>
       :<Button variant="outline" disabled={busy} onClick={()=>void run('leave',{},r.revision)}>Sair da despesa</Button>}
     </>}
     {r.bill&&<><p>Pedidos de teste criados. Cada pessoa paga a sua parcela nos Pendentes.</p><Button onClick={onFinish}>Ver pendentes</Button></>}
     {r.closed&&!r.bill&&<p>Colaboração fechada sem pedidos.</p>}
     <Button variant="ghost" onClick={()=>setId('')}>Fechar detalhe</Button>
   </div>}
   {notice&&<p role="status">{notice}</p>}
 </section>;
}

