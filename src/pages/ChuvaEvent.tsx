import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Camera, Heart, MessageCircle, Play, Image as Photo, ArrowLeft } from 'lucide-react';

const db: SupabaseClient = supabase;
const slug='reveillon-2027';
type Post={id:string;kind:string;date:string;mine:boolean;size:number;title:string};
type Thread={likes:number;liked:boolean;comments:{id:string;mine:boolean;body:string}[]};
const btn='rounded-full bg-[#164335] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60';
const field='block w-full rounded-xl border bg-background p-3';
const panel='rounded-3xl border bg-card p-5 space-y-4';
const explain=(e:unknown)=>e instanceof Error?e.message:'Tenta de novo.';
function decode(s:string){try{return decodeURIComponent(s)}catch{return ''}}
function key(s:string){
 const m=/^(?:https:\/\/(?:events\.afrofintek\.com\/(?:lugar|checkin|videos)\/?|www\.yamilook\.com\/app\/(?:chuva-de-ideias|reveillon-2027\.html))#)?(ML-[a-f0-9]{16})$/i.exec(s.trim());
 if(!m)throw Error('Usa o código ML ou o QR do teu convite individual.');
 return m[1].toUpperCase();
}
async function request(code:string,action:string,params:Record<string,string>={},form?:FormData){
 const body=form||new URLSearchParams(params);body.set('code',code);
 const r=await fetch('https://events.afrofintek.com/album/'+action,{method:'POST',body,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error(({403:'Verifica o convite ou as tuas permissões.',404:'Publicação indisponível.',413:'O limite é 50 MB.',415:'Formato incompatível. Usa JPEG, PNG, MP4 ou MOV.',429:'Limite de publicações ou comentários atingido.'} as Record<number,string>)[r.status]||'Não foi possível concluir. Verifica a ligação.');
 return r;
}
async function ticketFile(f:File){
 if(f.size>25000000)throw Error('Escolhe um ficheiro até 25 MB.');
 if(f.type==='application/pdf'||/\.pdf$/i.test(f.name)){
  const links=new Set(new TextDecoder('latin1').decode(await f.arrayBuffer()).match(/https:\/\/events\.afrofintek\.com\/lugar\/#ML-[A-F0-9]{16}/gi));
  if(links.size===1)return key([...links][0]);
 }else{
  const image=new Image(),url=URL.createObjectURL(f);
  try{
   image.src=url;await image.decode();
   const c=document.createElement('canvas'),scale=Math.min(1,2000/Math.max(image.width,image.height));
   c.width=image.width*scale;c.height=image.height*scale;
   const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0,c.width,c.height);
   const qr=(await import('jsqr')).default(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
   if(qr)return key(qr.data);
  }finally{URL.revokeObjectURL(url)}
 }
 throw Error('Não consegui ler o convite. Recorta a imagem do QR ou cola o código ML.');
}
function Entry({post,code,moderator,refresh}:{post:Post;code:string;moderator:boolean;refresh:()=>Promise<void>}){
 const [media,setMedia]=useState(''),[thread,setThread]=useState<Thread>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [hidden,setHidden]=useState(false),[comment,setComment]=useState('');
 const root=useRef<HTMLElement>(null);
 useEffect(()=>()=>{if(media)URL.revokeObjectURL(media)},[media]);
 async function run(action:string){
  setBusy(true);setError('');
  try{
   const id=post.id;
   if(action==='watch'){
    const blob=await (await request(code,action,{id})).blob();
    if(root.current)setMedia(URL.createObjectURL(blob));
   }else if(action==='remove'){
    if(confirm('Retirar esta publicação e os comentários?')){await request(code,action,{id});await refresh()}
   }else if(action==='hide'||action==='show'){
    const {data,error}=await db.rpc('chuva_moderate',{item:id,hide:!hidden});
    if(error||!data)throw Error('Confirma a tua sessão de coordenação.');
    await request(code,action,{id,proof:data});setHidden(!hidden);setMedia('');setThread(undefined);
   }else{
    if(action==='comment'){await request(code,'comment',{id,text:comment});setComment('');action='thread'}
    const erase=action.startsWith('erase:');
    setThread(await (await request(code,erase?'erase':action,{id,on:thread?.liked?'no':'yes',comment:erase?action.slice(6):''})).json());
   }
  }catch(e){setError(explain(e))}finally{setBusy(false)}
 }
 const photo=post.kind==='photo';
 return <article ref={root} className={panel}>
  <p className="text-xs text-muted-foreground">{post.mine?'Tu':'Convidado'} · {new Date(post.date).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</p>
  <h3 className="break-words font-semibold">{decode(post.title)||(photo?'Fotografia':'Vídeo da festa')}</h3>
  <fieldset disabled={busy} className="min-w-0 space-y-3">
   {!hidden&&<>
    {media?<>{photo?<img className="w-full rounded-xl" src={media} alt={decode(post.title)||'Festa'}/>:<video className="w-full rounded-xl" playsInline controls src={media}/>}<button onClick={()=>setMedia('')}>Fechar</button></>:<button className="flex w-full items-center justify-center gap-3 rounded-xl bg-[#e8eee7] py-8 text-[#153c30]" onClick={()=>run('watch')}>{photo?<Photo/>:<Play/>}Ver {photo?'foto':'vídeo'} · {(post.size/1e6).toFixed(1)} MB</button>}
    <div className="flex flex-wrap gap-5 text-sm">
     <button className="flex items-center gap-1" aria-pressed={!!thread?.liked} onClick={()=>run(thread?'react':'thread')}><Heart size={18} fill={thread?.liked?'currentColor':'none'}/>{thread?thread.likes+' gostos':'Ver gostos'}</button>
     <button className="flex items-center gap-1" onClick={()=>run('thread')}><MessageCircle size={18}/>Comentários</button>
    </div>
    {thread&&<div className="space-y-3">
     <button className="underline" onClick={()=>run('react')}>{thread.liked?'Retirar gosto':'Gosto'}</button>
     {thread.comments.map(c=><p className="break-words rounded-xl bg-muted p-3" key={c.id}><b>{c.mine?'Tu':'Convidado'} · </b>{decode(c.body)} {c.mine&&<button className="underline" onClick={()=>run('erase:'+c.id)}>Apagar</button>}</p>)}
     <form className="flex gap-2" onSubmit={e=>{e.preventDefault();run('comment')}}><input className={field+' min-w-0'} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Comenta…" aria-label="Comentário" maxLength={180}/><button className={btn} disabled={!comment.trim()}>Enviar</button></form>
    </div>}
    {post.mine&&<button className="mr-4 text-sm underline" onClick={()=>run('remove')}>Retirar publicação</button>}
   </>}
   {moderator&&<button className="text-sm underline" onClick={()=>run(hidden?'show':'hide')}>{hidden?'Anular ocultação antes de actualizar':'Ocultar do mural'}</button>}
  </fieldset>
  <p role="status">{busy?'A carregar…':error}</p>
 </article>
}

export default function ChuvaEvent(){
 const [info,setInfo]=useState({welcome:'',logo:'',cover:'',moderator:false});
 const [owner,setOwner]=useState(false),[draft,setDraft]=useState('');
 const [code,setCode]=useState(''),[posts,setPosts]=useState<Post[]>([]);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const seq=useRef(0);
 async function enter(source:string|File){
  const step=++seq.current;
  setBusy(true);setNotice('A abrir o mural…');
  try{
   const token=typeof source==='string'?key(source):await ticketFile(source);
   const data=await (await request(token,'wall')).json();
   if(step!==seq.current)return;
   setPosts(data.list);setCode(token);setNotice('');
  }catch(e){if(step===seq.current)setNotice(explain(e))}
  finally{if(step===seq.current)setBusy(false)}
 }
 function leave(){seq.current++;setPosts([]);setCode('');setNotice('');setBusy(false)}
 useEffect(()=>{
  const start=()=>{const raw=location.hash.slice(1);if(/^ML-/i.test(raw)){history.replaceState(history.state,'',location.pathname);void enter(raw)}};
  start();window.addEventListener('hashchange',start);window.addEventListener('pagehide',leave);
  async function load(){
   const [p,c]=await Promise.all([db.from('business_event_pages').select('welcome').eq('slug',slug).single(),db.rpc('chuva_event_card')]);
   const welcome=p.data?.welcome||'Filmaste a festa? Partilha as tuas fotografias e vídeos com os outros convidados.';
   setInfo({...c.data,welcome});setDraft(welcome);
   if((await db.auth.getSession()).data.session)setOwner((await db.rpc('my_business_event_pages')).data?.includes(slug)===true);
  }
  load().catch(()=>setNotice('Não foi possível carregar o perfil da empresa.'));
  return ()=>{window.removeEventListener('hashchange',start);window.removeEventListener('pagehide',leave)};
 },[]);
 async function save(){
  const r=await db.from('business_event_pages').update({welcome:draft.trim()}).eq('slug',slug).select('welcome').single();
  if(!r.data)return setNotice('Não foi possível guardar.');
  setInfo({...info,welcome:r.data.welcome});setNotice('Mensagem guardada.');
 }
 async function upload(form:HTMLFormElement){
  const body=new FormData(form),file=body.get('file') as File;
  if(!file?.size||file.size>50000000)return setNotice('Escolhe um ficheiro até 50 MB.');
  const step=seq.current;
  setBusy(true);setNotice('A enviar… Mantém a página aberta.');
  try{
   if(file.type.startsWith('image/')){
    const image=await createImageBitmap(file,{imageOrientation:'from-image'});
    const canvas=document.createElement('canvas'),scale=Math.min(1,2400/Math.max(image.width,image.height));
    canvas.width=image.width*scale;canvas.height=image.height*scale;
    canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);image.close();
    const jpg=await new Promise<Blob|null>(ok=>canvas.toBlob(ok,'image/jpeg',.9));
    if(!jpg)throw Error('Usa uma foto JPEG ou PNG.');
    body.set('file',jpg,'foto.jpg');
   }
   if(step!==seq.current)return;
   await request(code,'send',{},body);
   if(step!==seq.current)return;
   form.reset();setNotice('Publicado. A actualizar…');
   try{const result=await(await request(code,'wall')).json();if(step===seq.current){setPosts(result.list);setNotice('Publicado no mural privado.')}}catch{setNotice('Publicado. Actualiza o mural.')}
  }catch(e){setNotice(explain(e))}finally{setBusy(false)}
 }
 const safe=(url?:string)=>url?.startsWith('https://')&&!url.includes('images.unsplash.com');
 const pick=(label:string,accept:string,camera=false)=><label className="relative flex cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full border px-3 py-3 text-sm font-semibold focus-within:ring">{camera&&<Camera size={18}/>}{label}<input className="absolute inset-0 w-full cursor-pointer opacity-0" type="file" accept={accept} capture={camera?'environment':undefined} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void enter(file)}}/></label>;
 return <main className="mx-auto max-w-xl space-y-5 px-4 pb-32 pt-6">
  <nav className="flex items-center justify-between"><Link className="flex items-center gap-2 font-bold" to="/feed"><ArrowLeft size={18}/>YAMILOOK</Link>{code&&<button onClick={leave} className="text-sm underline">Sair do mural</button>}</nav>
  <header className="relative isolate overflow-hidden rounded-3xl bg-[#11392f] p-6 text-white" style={{backgroundImage:'radial-gradient(circle at 95% 0%, #857447, transparent 55%)'}}>
   {safe(info.cover)&&<img alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-30" src={info.cover}/>}
   <div className="flex items-center gap-3">{safe(info.logo)?<img alt="" src={info.logo} className="h-12 w-12 rounded-full object-cover"/>:<span className="grid h-12 w-12 place-items-center rounded-full border border-[#eed29a] font-serif text-xl text-[#eed29a]">CI</span>}<b>Chuva de Ideias</b></div>
   <h1 className="mb-2 mt-8 font-serif text-4xl">Réveillon 2027</h1>
   <p className="text-sm">Futungo de Belas · Luanda</p>
   <p className="mt-5 text-xs text-[#ffdfa9]">Patrocínio da AfroFinTek</p>
  </header>
  <p className="whitespace-pre-wrap break-words leading-relaxed">{info.welcome}</p>
  {!code?<section className={panel}>
   <h2 className="font-serif text-2xl">Mural dos convidados</h2>
   <p className="text-sm">Mostra o teu convite VIP para ver e partilhar fotos e vídeos. Não precisas de repetir o check-in.</p>
   <fieldset className="space-y-3" disabled={busy}>
    {pick('Ler QR com a câmara','image/*',true)}
    {pick('Escolher PDF ou imagem do QR','application/pdf,image/*')}
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void enter(String(new FormData(f).get('ticket')));f.reset()}}>
     <label className="block text-sm">Código ou ligação do convite<input name="ticket" type="password" autoComplete="off" placeholder="ML-…" className={field+' mt-2'} required/></label>
     <button className={btn+' w-full'}>Entrar no mural</button>
    </form>
   </fieldset>
  </section>:<>
   <div className="flex items-center justify-between"><h2 className="font-serif text-2xl">Mural privado</h2><button disabled={busy} className="underline" onClick={()=>enter(code)}>Actualizar</button></div>
   <form className={panel} onSubmit={e=>{e.preventDefault();void upload(e.currentTarget)}}>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
     <label className="block font-medium">Partilha uma foto ou um vídeo<input name="file" type="file" accept="image/*,video/mp4,video/quicktime,video/webm" className="mt-2 block w-full text-sm" required/></label>
     <p className="text-xs">Até 50 MB por ficheiro · 10 publicações por convite</p>
     <input className={field} aria-label="Legenda" name="title" maxLength={75} placeholder="Escreve uma legenda…"/>
     <label className="block text-sm"><input name="consent" value="yes" type="checkbox" required/> Tenho autorização para partilhar este conteúdo com os convidados.</label>
     <button className={btn+' w-full'}>Publicar no mural</button>
    </fieldset>
   </form>
  </>}
  <p role="status" aria-live="polite">{notice}</p>
  {code&&!posts.length&&<p>Ainda não há publicações. Partilha a primeira memória da festa!</p>}
  {code&&posts.map(post=><Entry key={post.id} post={post} code={code} moderator={info.moderator} refresh={()=>enter(code)}/>)}
  {owner&&<details><summary>Gerir mensagem pública</summary><textarea className={field} value={draft} rows={5} maxLength={500} onChange={e=>setDraft(e.target.value)}/><button className={btn} disabled={!draft.trim()} onClick={()=>save().catch(()=>setNotice('Erro ao guardar.'))}>Guardar</button></details>}
  <Link className="block text-center underline" to="/reveillon">Acessos do MOKUBICO</Link>
 </main>
}
