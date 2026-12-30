import {useEffect, useRef, useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {Button} from '@/components/ui/button';
import {VideoTrack} from '@/components/live/VideoTrack';
import {useMokubicoRoom} from '../hooks/useMokubicoRoom';

type Entry = {id:string;code:string;guests:number};
type Action = 'list'|'start'|'check'|'stop';
type Active = Entry & {media:string;operator:string};
const client=supabase as unknown as {
  rpc:(name:'ci27_booth',args:{p_action:Action;p_room:string|null}) =>
    Promise<{data:{rooms?:Entry[];media?:string;stopped?:boolean}|null;error:unknown}>;
};

async function booth(action:Action,id:string|null=null) {
  const {data,error}=await client.rpc('ci27_booth',{p_action:action,p_room:id});
  if (error || !data) throw Error();
  return data;
}

// Only video and sound go to the stage. Never load the room's chat, send
// read receipts or publish the operator's camera/mic.
function Stage({active,close}:{active:Active;close:()=>void}) {
  const call=useMokubicoRoom(null,active.media,false);
  const stage=useRef<HTMLDivElement>(null);
  const [show,setShow]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    void call.connect(false);
    let keep=true,checking=false;
    const check=async()=>{
      if(checking) return;
      checking=true;
      try{
        const answer=await Promise.race([booth('check',active.id),
          new Promise<never>((_,reject)=>setTimeout(reject,6000))]);
        if(answer.media!==active.media) throw Error();
      }catch{
        if(keep) { setFailed(true);setShow(false);call.leave(); }
      }finally{checking=false;}
    };
    const timer=window.setInterval(check,5000);
    return ()=>{keep=false;window.clearInterval(timer);};
    // The parent remounts for every selection. Connection must not restart on a mute event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[active.id,active.media]);
  useEffect(()=>{
    const exit=()=>{if (!document.fullscreenElement) setShow(false);};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setShow(false);};
    document.addEventListener('fullscreenchange',exit);
    window.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('fullscreenchange',exit);window.removeEventListener('keydown',key);};
  },[]);
  const peers=call.peers.filter(p=>p.videoTrack && p.id!==call.selfId);
  function stop(){
    setShow(false);call.leave();
    if(document.fullscreenElement===stage.current) void document.exitFullscreen().catch(()=>{});
    close();
  }
  return <div className="space-y-4">
    <h2 className="font-semibold">Sala {active.code}</h2>
    <p role="status">{failed || call.error?'Ligação interrompida. Volta à lista de salas.':call.connected?
      'A receber vídeo de '+peers.length+' pessoas. Toca na imagem ou prime Esc para sair da tela.':'A ligar à sala…'}</p>
    <Button disabled={failed || !call.connected} onClick={()=>{
      setShow(true);
      if(stage.current?.requestFullscreen) void stage.current.requestFullscreen().catch(()=>{});
      void call.recoverAudio().catch(()=>{});
    }}>Projectar em ecrã inteiro</Button>
    <Button variant="outline" onClick={stop}>Parar e sair da sala</Button>
    <div ref={stage} onClick={()=>{if(show)stop();}}
      className={show?'fixed inset-0 z-[9999] grid h-dvh w-screen place-items-center bg-black text-white':'h-0 overflow-hidden bg-black'}>
      {show && call.connected && !failed && (peers.length ?
        <div className="grid h-full w-full gap-1" style={{gridTemplateColumns:'repeat('+(peers.length<2?1:peers.length<=4?2:3)+',minmax(0,1fr))',gridAutoRows:'minmax(0,1fr)'}}>
          {peers.map(p=><VideoTrack key={p.id} track={p.videoTrack!} muted className="h-full w-full object-contain"/>)}
        </div> : <div className="font-serif text-5xl">Réveillon 2027</div>)}
    </div>
  </div>;
}

export default function ReveillonProjection(){
  const {user}=useAuth();
  const [active,setActive]=useState<Active|null>(null);
  const [entries,setEntries]=useState<{uid:string;rows:Entry[]}|null>(null);
  const [issue,setIssue]=useState('');
  const [busy,setBusy]=useState(false);
  const [attempt,reload]=useState(0);
  const uid=user?.id;
  useEffect(()=>{
    if (!uid || active) return;
    let current=true,loading=false;
    const list=async()=>{
      if(loading) return;
      loading=true;
      try{
        const data=await booth('list');
        if(current && data.rooms){setEntries({uid,rows:data.rooms});setIssue('');}
      }catch{
        if(current){setEntries(null);setIssue('Painel indisponível. Usa a conta de projecção designada pela organização.');}
      }finally{loading=false;}
    };
    void list();
    const timer=window.setInterval(list,20000);
    return ()=>{current=false;window.clearInterval(timer);};
  },[uid,active,attempt]);
  async function select(entry:Entry) {
    if(!uid || busy)return;
    setBusy(true);setIssue('');
    try{
      const {media}=await booth('start',entry.id);
      if(!media)throw Error();
      setActive({...entry,media,operator:uid});
    }catch{setIssue('Esta sala não está disponível. Actualiza a lista.');}
    finally{setBusy(false);}
  }
  function close() {
    if(active) void booth('stop',active.id).catch(()=>setIssue('Confirma a saída antes de voltar a ligar.'));
    setActive(null);setEntries(null);
  }
  const rows=entries?.uid===uid?entries?.rows:null;
  return <main className="mx-auto max-w-2xl space-y-5 p-5">
    <h1 className="text-2xl font-bold">Réveillon 2027 · Projecção</h1>
    {active && active.operator===uid ? <Stage key={active.id} active={active} close={close}/> :
     <>
       <p>Escolhe a sala pelo código indicado pelo anfitrião. Mantém o painel de controlo fora da tela.</p>
       <Button onClick={()=>reload(n=>n+1)}>Actualizar lista</Button>
       <p role="status">{issue || (rows ? rows.length?'':'Ainda não há salas abertas.':'A consultar as salas…')}</p>
       {rows?.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3">
        <strong>Sala {row.code}</strong><span>{row.guests} de 5 convidados</span>
        <Button disabled={busy} onClick={()=>void select(row)}>Entrar na sala</Button>
       </div>)}
     </>}
  </main>;
}
