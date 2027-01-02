import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { RoomEvent, type Room, type RemoteParticipant } from 'livekit-client';
import { uiText } from '@/i18n/ui-copy';
import { validateCommand, validateEditorial, type Editorial, type EditorialCommand, type Grant, type RemoteShot } from './remoteDirectorProtocol';
import type { Source, Settings } from './composition';
import { RemoteMonitor } from './RemoteMonitor';
import { BackstagePanel, type BackstageLine } from './BackstagePanel';
import { readBackstage, cleanBackstage, type BackstageKind } from './backstageProtocol';

const topic='mokubico.studio.director.v1';
const backstagePilot=import.meta.env.VITE_STUDIO_BACKSTAGE_PILOT!=='false';
type Lease={token:string;expires:number};
export function RemoteDirector({room,hostId,enabled,sources,apply,applyEditorial,settings,speaker}:{room:Room;hostId:string;enabled:boolean;sources:Source[];apply:(shot:RemoteShot)=>void;applyEditorial?:(command:EditorialCommand)=>Promise<boolean>;settings:Settings;speaker:{current:{id:string}}}) {
  const host=room.localParticipant.identity===hostId;
  const crew = useQuery({
    queryKey:['onjango-crew',room.name,room.localParticipant.identity],
    queryFn:async () => {
      const {data,error}=await supabase.rpc('onjango_crew_v2' as never,{room_name:room.name} as never);
      if(error || !Array.isArray(data)) throw new Error('crew unavailable');
      return data as string[];
    }, refetchInterval:10000, gcTime:0, retry:false
  });
  const ids = useRef<string[]>([]);
  ids.current = crew.isError ? [] : crew.data ?? [];
  const eligible = (peer:RemoteParticipant) => ids.current.includes(peer.identity);
  const [selected,setSelected]=useState('');
  const [assigned,setAssigned]=useState('');
  const [lease,setLease]=useState<Lease|null>(null);
  const [status,setStatus]=useState('');
  const [lines,setLines]=useState<BackstageLine[]>([]);
  const [cue,setCue]=useState('');
  const backSeq=useRef(0), backSeen=useRef(0), backLast=useRef(0), lineId=useRef(0);
  function clearBackstage(){setLines([]);setCue('');backSeq.current=0;backSeen.current=0;backLast.current=0;}
  function appendLine(mine:boolean,text:string){const id=++lineId.current;setLines(old=>[...old.slice(-49),{id,mine,text}]);}
  const [program,setProgram]=useState<{settings:Settings;speaker:string;received:number}|null>(null);
  const [clock,setClock]=useState(Date.now());
  const [shot,setShot]=useState<RemoteShot>({shot:'gallery',focus:'',solo:false});
  const [editorial,setEditorial]=useState<Editorial>({title:'',subtitle:'',caption:'',ticker:'',sponsor:'',names:false,clock:false});
  const grant=useRef<Grant|null>(null);
  const remote=useRef<Lease|null>(null);
  const seq=useRef(0);
  const last=useRef(0);
  const latest=useRef({enabled,sources,apply,applyEditorial,settings,speaker});
  latest.current={enabled,sources,apply,applyEditorial,settings,speaker};
  const send=(to:string,msg:object)=>room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(msg)),{topic,reliable:true,destinationIdentities:[to]});
  function revoke() {
    const g=grant.current;grant.current=null;setAssigned('');clearBackstage();
    if(g) void send(g.peer,{type:'revoke',token:g.token}).catch(()=>{});
  }
  useEffect(()=>{
    function reset(){revoke();remote.current=null;setLease(null);setProgram(null);setStatus('');}
    function receive(data:Uint8Array,peer?:RemoteParticipant,_kind?:unknown,channel?:string){
      if(channel!==topic || !peer || !eligible(peer) || data.length>4096 || room.state!=='connected' || room.remoteParticipants.get(peer.identity)?.sid!==peer.sid) return;
      let m;try{m=JSON.parse(new TextDecoder().decode(data));}catch{return;}
      if(!m || typeof m!=='object')return;
      if(m.type==='backstage'){
        if(!backstagePilot||room.localParticipant.isScreenShareEnabled)return;
        const now=Date.now(),g=grant.current,l=remote.current;
        const token=host?(latest.current.enabled&&g&&g.peer===peer.identity&&g.sid===peer.sid&&g.expires>now?g.token:null)
          :(peer.identity===hostId&&l&&l.expires>now?l.token:null);
        if(!token||now-backLast.current<250)return;
        const msg=readBackstage(m,token,backSeen.current,host);
        if(!msg)return;
        backSeen.current=msg.seq;backLast.current=now;
        if(msg.kind==='chat')appendLine(false,msg.text);
        else if(host)setCue(msg.kind==='clear'?'':msg.text);
        return;
      }
      if(data.length>1024&&m.type!=='editorial')return;
      if(host){
        if(!latest.current.enabled || Date.now()-last.current<250)return;
        const g=grant.current;
        const edit=validateEditorial(g,peer,m,Date.now());
        if(edit&&g&&latest.current.applyEditorial){g.seq=m.seq;last.current=Date.now();const n=g.seq;void latest.current.applyEditorial(edit).then(ok=>{if(grant.current===g)void send(peer.identity,{type:'editorialAck',token:g.token,seq:n,ok}).catch(()=>{});}).catch(()=>{});return;}
        const next=validateCommand(g,peer,m,Date.now(),new Set(latest.current.sources.map(s=>s.key)));
        if(!next || !g)return;
        g.seq=m.seq;last.current=Date.now();latest.current.apply(next);
        void send(peer.identity,{type:'ack',token:g.token,seq:g.seq}).catch(()=>{});
      }else if(peer.identity===hostId){
        if(m.type==='grant' && typeof m.token==='string' && m.token.length<=80 && typeof m.expires==='number' && Number.isFinite(m.expires) && m.expires>Date.now() && m.expires<=Date.now()+46*60000){
          clearBackstage();remote.current={token:m.token,expires:m.expires};seq.current=0;setLease(remote.current);setProgram(null);setStatus('');
        }else if(m.token===remote.current?.token && m.type==='revoke'){remote.current=null;setLease(null);setProgram(null);clearBackstage();setStatus('');}
        else if(remote.current && m.token===remote.current.token && m.type==='state' && remote.current.expires>Date.now() &&
          typeof m.portrait==='boolean' && ['gallery','speaker','director'].includes(m.shot) &&
          typeof m.focus==='string' && m.focus.length<=200 && typeof m.solo==='boolean' && typeof m.speaker==='string' && m.speaker.length<=200){
          const received=Date.now();setClock(received);setProgram({settings:{portrait:m.portrait,shot:m.shot,focus:m.focus,solo:m.solo},speaker:m.speaker,received});
        }
        else if(m.token===remote.current?.token && m.type==='editorialAck' && m.seq===seq.current)setStatus(m.ok===true?'Alteração confirmada pelo anfitrião':'Alteração indisponível no anfitrião');
        else if(m.token===remote.current?.token && m.type==='ack' && m.seq===seq.current)setStatus(uiText("Composição confirmada pelo anfitrião"));
      }
    }
    const timer=setInterval(()=>{
      const now=Date.now();setClock(now);
      const g=grant.current;
      if(g && (!ids.current.includes(g.peer) || g.expires<=now))revoke();
      else if(host && g && latest.current.enabled && room.state==='connected' && room.remoteParticipants.get(g.peer)?.sid===g.sid){
        void send(g.peer,{type:'state',token:g.token,...latest.current.settings,speaker:latest.current.speaker.current.id}).catch(()=>{});
      }
      if(remote.current && (!ids.current.includes(hostId) || remote.current.expires<=now)){remote.current=null;setLease(null);setProgram(null);clearBackstage();}
    },1000);
    room.on(RoomEvent.DataReceived,receive);
    const boundaries=[RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.Reconnecting,RoomEvent.Disconnected] as const;
    for(const event of boundaries)room.on(event,reset);
    return()=>{clearInterval(timer);room.off(RoomEvent.DataReceived,receive);for(const event of boundaries)room.off(event,reset);const g=grant.current;grant.current=null;remote.current=null;if(g)void send(g.peer,{type:'revoke',token:g.token}).catch(()=>{});};
  },[room,hostId,host]);
  useEffect(()=>{if(!enabled && host)revoke();},[enabled,host]);
  async function nominate(){
    if(!host || !enabled || room.state!=='connected')return;
    const peer=room.remoteParticipants.get(selected);if(!peer || !eligible(peer))return;
    revoke();
    const g={peer:peer.identity,sid:peer.sid,token:crypto.randomUUID(),expires:Date.now()+45*60000,seq:0};
    grant.current=g;setAssigned(peer.name||uiText("Participante"));
    try{await send(peer.identity,{type:'grant',token:g.token,expires:g.expires});}
    catch{if(grant.current===g)revoke();setStatus(uiText("Não foi possível nomear o realizador"));}
  }
  async function submit(){
    const g=remote.current;if(!g || g.expires<=Date.now() || room.state!=='connected')return;
    const n=++seq.current;setStatus(uiText("A aguardar confirmação do anfitrião"));
    try{await send(hostId,{type:'apply',token:g.token,seq:n,...shot});}
    catch{setStatus(uiText("Não foi possível enviar a composição"));}
  }
  async function submitEditorial(command:EditorialCommand){const g=remote.current;if(!g||g.expires<=Date.now()||room.state!=='connected'||!ids.current.includes(hostId))return;const n=++seq.current;setStatus('A aguardar confirmação do anfitrião');try{await send(hostId,{type:'editorial',token:g.token,seq:n,...command});}catch{setStatus('Não foi possível enviar a alteração');}}
  async function sendBackstage(kind:BackstageKind,text:string){
    const g=grant.current,l=remote.current,now=Date.now();
    const active=host?g:l;
    const to=host?g?.peer:hostId;
    if(!to||!ids.current.includes(to)||!backstagePilot||room.localParticipant.isScreenShareEnabled||!active||active.expires<=now||room.state!=='connected'||(host&&(!latest.current.enabled||kind!=='chat'||room.remoteParticipants.get(to)?.sid!==g?.sid)))return false;
    const msg={type:'backstage',token:active.token,seq:++backSeq.current,kind,text:cleanBackstage(text)};
    if(!readBackstage(msg,active.token,0,!host))return false;
    try{await send(to,msg);
      if((host?grant.current:remote.current)!==active)return false;
      if(kind==='chat')appendLine(true,msg.text);
      return true;
    }catch{return false;}
  }
  const css='min-h-11 rounded-lg bg-background p-2 text-foreground max-w-full';
  if(crew.isError) return <p role="alert">Não foi possível validar a equipa.</p>;
  if(!ids.current.includes(hostId)) return <p>Os bastidores requerem uma Sala com anfitrião autorizado.</p>;
  if(host) return enabled?<section className="flex w-full flex-wrap items-center gap-2">
    <strong>{uiText("Realizador independente · piloto")}</strong>
    <select className={css} aria-label={uiText("Nomear realizador")} value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="">{uiText("Escolher participante")}</option>
      {[...room.remoteParticipants.values()].filter(eligible).map(p=><option key={p.identity} value={p.identity}>{p.name||uiText("Participante")}</option>)}
    </select><button type="button" className={css} disabled={!selected} onClick={()=>void nominate()}>{uiText("Nomear realizador")}</button>
    {assigned&&<><span>{assigned}</span><button type="button" className={css} onClick={revoke}>{uiText("Revogar")}</button></>}
    <span role="status">{status}</span>
    {backstagePilot&&assigned&&!room.localParticipant.isScreenShareEnabled&&<BackstagePanel key={grant.current?.token} host lines={lines} cue={cue} send={sendBackstage}/>}
  </section>:null;
  if(!lease)return <p>A aguardar nomeação pelo anfitrião.</p>;
  return <section className="flex w-full flex-wrap items-center gap-2">
    <strong>{uiText("Mesa de realização · piloto")}</strong>
    <div className="flex w-full gap-2">
      <RemoteMonitor room={room} sources={sources} settings={program && clock-program.received<4000?{...program.settings,...shot}:null}
        speaker={program?.speaker||''} label={uiText("Pré-visualização")}/>
      <RemoteMonitor room={room} sources={sources} settings={program && clock-program.received<4000?program.settings:null}
        speaker={program?.speaker||''} label={uiText("Programa · reconstrução local")}/>
    </div>
    <p>{uiText("Monitores reconstruídos com as câmaras recebidas neste dispositivo; não são uma cópia exacta do ficheiro gravado.")}</p>
    {(!program || clock-program.received>=4000)&&<p role="status">{uiText("A aguardar sincronização do programa")}</p>}
    <select className={css} aria-label={uiText("Composição")} value={shot.shot} onChange={e=>setShot({shot:e.target.value as RemoteShot['shot'],focus:'',solo:false})}>
      <option value="gallery">{uiText("Galeria")}</option><option value="speaker">{uiText("Orador")}</option><option value="director">{uiText("Realizador")}</option>
    </select>
    {shot.shot==='director'&&<><select className={css} aria-label={uiText("Câmara principal")} value={shot.focus} onChange={e=>setShot({...shot,focus:e.target.value,solo:false})}>
      <option value="">{uiText("Escolher câmara")}</option>{sources.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
    </select><label><input type="checkbox" checked={shot.solo} disabled={!shot.focus} onChange={e=>setShot({...shot,solo:e.target.checked})}/>{uiText("Só esta imagem")}</label></>}
    <button type="button" className={css} disabled={shot.shot==='director'&&!sources.some(s=>s.key===shot.focus)} onClick={()=>void submit()}>{uiText("Aplicar ao programa")}</button>
    {backstagePilot&&!room.localParticipant.isScreenShareEnabled&&<BackstagePanel key={lease.token} host={false} lines={lines} cue="" send={sendBackstage}/>}
    <section className="w-full space-y-2"><strong>Grafismos delegados</strong>{(['title','subtitle','caption','ticker','sponsor'] as const).map((key,i)=><label className="block" key={key}>{['Título','Subtítulo','Nome e cargo','Faixa de notícias','Patrocinador'][i]}<input className={css+' block w-full'} maxLength={key==='ticker'?160:80} value={editorial[key]} onChange={e=>setEditorial(g=>({...g,[key]:e.target.value}))}/></label>)}{(['names','clock'] as const).map((key,i)=><label key={key} className="block"><input type="checkbox" checked={editorial[key]} onChange={e=>setEditorial(g=>({...g,[key]:e.target.checked}))}/>{['Mostrar nomes','Relógio'][i]}</label>)}<button className={css} onClick={()=>void submitEditorial({kind:'graphics',graphics:editorial})}>Aplicar grafismos</button><strong className="block">Cenas do anfitrião</strong>{(['cameras','opening','closing','media'] as const).map((scene,i)=><button key={scene} className={css} onClick={()=>void submitEditorial({kind:'scene',scene})}>{['Câmaras','Abertura','Encerramento','Multimédia preparada'][i]}</button>)}<p>Os ficheiros devem estar previamente carregados pelo anfitrião.</p></section>
    <span role="status">{status}</span><p>{uiText("O anfitrião mantém o controlo da gravação. Usa a galeria da sala para ver as câmaras.")}</p>
  </section>;
}
