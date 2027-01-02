import {LocalMixer,LevelMeter,mixerName} from '../recording/MixerPanel';
import {master} from '@/lib/studio-mixer';
import { cloneElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Mic, MicOff, Video, VideoOff, MonitorUp, MessageSquare, PhoneOff, LockKeyhole,
  ScrollText, Layers, Images, Maximize2, Minimize2, Settings, Users, Clapperboard, SwitchCamera, X, Clock3, AudioLines, SlidersHorizontal } from 'lucide-react';
import { YAMILOOK_LOGO_DARK } from '@/lib/brand-assets';
import { VideoTrack } from '@/components/live/VideoTrack';
import { AudioInterruption } from '@/components/calls/AudioInterruption';
import type { useMokubicoRoom, MokubicoPeer } from '../hooks/useMokubicoRoom';
import type { useGroupRecording } from '../recording/useGroupRecording';
import { FrameWatermark } from './FrameWatermark';
import './studio-console.css';

type Props = {
  room: ReturnType<typeof useMokubicoRoom>;
  production: ReturnType<typeof useGroupRecording>;
  host:boolean; title:string; invite:ReactNode;
  back:()=>void; leave:()=>void; end:()=>void; onChatChange:(open:boolean)=>void;
};
const modes = [['Conversa',Users],['Apresentação',MonitorUp],['Estúdio',Clapperboard]] as const;
const tools = [['Teleponto',ScrollText],['Bastidores',LockKeyhole],['Grafismos',Layers],['Multimédia',Images]] as const;
function Meter({room,desk,host}:{room:Props['room'];desk:Props['production']['director']['desk'];host:boolean}) {
  const [level,show]=useState(-60);
  useEffect(()=>{
    const live=room.liveRoom;
    if(!live)return;
    const timer=setInterval(()=>{
      if(host&&desk?.mixer&&desk.mixer.status!=='ready')show(desk.mixer.level(master));
      else{
        const peak=Math.max(live.localParticipant.audioLevel,...Array.from(live.remoteParticipants.values(),p=>p.audioLevel));
        show(peak>0?Math.max(-60,Math.round(20*Math.log10(peak))):-60);
      }
    },160);
    return ()=>clearInterval(timer);
  },[room.liveRoom,host,desk?.mixer]);
  const label=host&&desk?.mixer&&desk.mixer.status!=='ready'?'Saída da gravação':'Vozes da chamada';
  return <div className="oj-meter">{label}<LevelMeter level={level} label={label}/></div>;
}
function Timer(){
  const [start]=useState(Date.now);
  const [now,set]=useState(start);
  useEffect(()=>{const id=setInterval(()=>set(Date.now()),1000);return ()=>clearInterval(id);},[]);
  return <time title="Tempo nesta sessão"><Clock3/>{new Date(now-start).toISOString().slice(11,19)}</time>;
}
export function StudioConsole({room,production,host,title,invite,back,leave,end,onChatChange}:Props){
  const [mode,setMode]=useState('Estúdio');
  const [panel,open]=useState('');
  const [pin,select]=useState('');
  const [split,divide]=useState(false);
  const [full,maximize]=useState(false);
  const [showProgram,setShowProgram]=useState(false);
  const [text,write]=useState('');
  const [script,edit]=useState('');
  const [size,resize]=useState(28);
  const [closing,confirm]=useState(false);
  const chatEnd=useRef<HTMLDivElement>(null);
  const chat=panel==='Chat';
  const {selfId,peers}=room;
  const screens=room.screenShareAllowed ? peers.filter(p=>p.screenTrack) : [];
  const sharing=screens.some(p=>p.id===selfId);
  const presenting=mode==='Apresentação';
  const focus=(presenting?screens:peers).find(p=>p.id===pin) ?? (presenting?screens[0]:undefined) ?? peers[0];
  const other=peers.find(p=>p.id!==focus?.id);
  const browserCapture=typeof navigator.mediaDevices?.getDisplayMedia==='function';
  const shareReady=room.screenShareAllowed && browserCapture;
  const {director,recording,remote,live,video}=production;
  const mixing=panel===mixerName;
  const editing=['Grafismos','Multimédia','Realização'].includes(panel);
  const privatePanel=['Bastidores','Teleponto'].includes(panel)||(!host&&(editing||mixing));
  const programVisible=host&&live&&video&&showProgram&&mode==='Estúdio';
  const changePanel=(name:string)=>{open(name===panel?'':name);maximize(false);};
  useEffect(()=>{onChatChange(chat);},[chat]); // The room remains mounted across view changes.
  useEffect(()=>{if(chat)chatEnd.current?.scrollIntoView?.({block:'end'});},[chat,room.messages.length]);
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){maximize(false);open('');confirm(false);}};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[]);
  useEffect(()=>{if(sharing){open('');setMode('Apresentação');select(selfId);}},[sharing,selfId]);
  const second=split&&!full&&!presenting?other:undefined;
  const marked=second?.videoTrack?second:focus;
  function tile(p:MokubicoPeer,large=false,screen=false){
    const own=p.id===selfId;
    const name=own?'Tu':p.name;
    const track=screen?p.screenTrack:p.videoTrack;
    const muted=own?!room.micOn:!room.liveRoom?.remoteParticipants.get(p.id)?.isMicrophoneEnabled;
    return <button key={(screen?'s':'v')+p.id} className="oj-tile" data-speaking={p.speaking} data-large={large}
      aria-label={(large?'Ampliar ou restaurar ':'Destacar ')+(screen?'ecrã de ':'')+name}
      onClick={()=>{
        if(large){maximize(!full);open('');return;}
        select(p.id);setMode(screen?'Apresentação':presenting?'Estúdio':mode);
      }}>
      {track?<VideoTrack track={track} muted className={'h-full w-full '+(large||screen?'object-contain':'object-cover')+(own&&!screen&&!p.rearCamera?' -scale-x-100':'')}/>:
        room.avatars[p.id]?<img src={room.avatars[p.id]!} alt="" className="h-16 w-16 rounded-full object-cover"/>:<strong>{name.slice(0,1)}</strong>}
      {large&&p===marked&&<FrameWatermark track={track}/>}
      {large&&<i>{full?<Minimize2/>:<Maximize2/>}</i>}
      <span>{screen?'Ecrã · ':''}{name}{own&&host&&large?' · Anfitrião':''}
        {p.speaking?<AudioLines/>:muted?<MicOff/>:<Mic/>}</span>
    </button>;
  }
  return <div className="oj dark h-screen-safe" data-full={full}>
    <AudioInterruption stream={room.micStream} muted={!room.micOn} recover={room.recoverAudio}/>
    <header>
      <button aria-label="Voltar e minimizar" onClick={back}><ArrowLeft/></button>
      
      <b>ONJANGO Studio <em>2.0</em></b>
      <nav>{modes.map(([name,Icon])=><button key={name} aria-pressed={mode===name} onClick={()=>{setMode(name);select('');open('');divide(false);}}>
        <Icon/>{name}</button>)}</nav>
      {invite}<button aria-label="Realização" onClick={()=>changePanel('Realização')}><Settings/></button>
      <img className="oj-brand" src={YAMILOOK_LOGO_DARK} alt="YAMILOOK"/>
    </header>
    <div className="oj-info"><b>{title}</b><span>● {peers.length} {peers.length===1?'participante':'participantes'}</span><Timer/></div>
    <div className="oj-record">{recording}{host&&live&&video&&<button className="oj-program-toggle" aria-pressed={showProgram} onClick={()=>{setShowProgram(v=>!v);setMode('Estúdio');open('');}}> {showProgram?'Ver câmaras':'Ver programa gravado'}</button>}{!host&&!recording&&<p className="oj-record-note">A gravação é iniciada pelo anfitrião.</p>}</div>
    {title==='Réveillon 2027'&&<p>A chamada poderá ser projectada no salão.</p>}
    {presenting&&!screens.length&&<div className="oj-share-help">
      {shareReady?<p role="status">Selecciona Partilhar ecrã para escolher uma janela ou ecrã.</p>:<>
        <p role="status">A captura de ecrã não está disponível nesta sessão.</p>
        <button type="button" onClick={()=>changePanel('Multimédia')}>Preparar fotografia ou vídeo</button>
        <small>Alternativa para a gravação do programa, não uma transmissão do ecrã.</small>
      </>}
    </div>}
    <main>
      <div className="oj-stage" data-single={peers.length===1&&!presenting}>
        {programVisible?<div className="oj-program-view"><canvas ref={director.programMonitor} width={director.settings.portrait?360:640} height={director.settings.portrait?640:360} aria-label="Programa local da gravação"/><span>PROGRAMA · gravação local</span><button aria-label="Maximizar ou restaurar programa" onClick={()=>maximize(v=>!v)}>{full?<Minimize2/>:<Maximize2/>}</button></div>:<>
        {focus&&tile(focus,true,presenting&&!!focus.screenTrack)}
        {second&&tile(second,true)}</>}
      </div>
      {(peers.length>1||screens.length>0)&&<aside><b>Participantes</b>
        {screens.map(p=>tile(p,false,true))}
        {peers.map(p=>p.id===selfId?<button key={p.id} className="oj-self" onClick={()=>{select(selfId);if(presenting)setMode('Estúdio');}}><AudioLines/>Tu{room.micOn?<Mic/>:<MicOff/>}</button>:tile(p))}
        <Meter room={room} desk={director.desk} host={host}/>
      </aside>}
    </main>
    {mode==='Estúdio'&&<div className="oj-deck">
      <section><b>Visualização da chamada</b><div className="oj-scenes">
        {['Destaque','Lado a lado','Ecrã inteiro'].map((name,j)=><button key={name} disabled={j===1&&!other}
          aria-pressed={j===(split?1:0)} onClick={()=>{divide(j===1);maximize(j===2);open('');}}>
          <i><span/>{j!==2&&<span/>}</i>{name}</button>)}
      </div></section>
      <section><b>Produção</b><div className="oj-tools">{tools.map(([name,Icon])=>
        <button key={name} onClick={()=>changePanel(name)}><Icon/>{name}{name==='Bastidores'&&<small>Privado</small>}</button>)}
        <button type="button" className="oj-mix-open" aria-expanded={mixing} onClick={()=>changePanel(mixerName)}>
          <SlidersHorizontal/>{mixerName}
        </button>
      </div></section>
    </div>}
    {mode==='Estúdio'&&host&&!full&&!['Multimédia','Realização'].includes(panel)&&<section className="oj-record-layout" aria-label="Composição da gravação">
      <b>Composição da gravação</b>
      {!video&&<small>Selecciona Áudio e vídeo para gravar a imagem.</small>}
      {director.controls(live)}
    </section>}
    <div hidden={!panel} className="oj-panel" role="region" aria-label={panel || 'Painel'}>
      <div className="oj-heading"><b>{panel}</b><button aria-label="Fechar painel" onClick={()=>open('')}><X/></button></div>
      {chat&&<form onSubmit={e=>{e.preventDefault();if(text.trim()){room.sendMessage(text.trim());write('');}}}>
        <div role="log">{room.messages.map(msg=><p key={msg.id}><b>{msg.senderName} </b>{msg.text}</p>)}<div ref={chatEnd}/></div>
        <input aria-label="Mensagem para a sala" placeholder="Mensagem para a sala" value={text} onChange={e=>write(e.target.value)}/><button>Enviar</button>
      </form>}
      {panel==='Teleponto'&&!sharing&&<><textarea value={script} onChange={e=>edit(e.target.value)} placeholder="Escreve ou cola o teu guião privado" aria-label="Guião"/>
        <label>Tamanho <input type="range" min="18" max="56" value={size} onChange={e=>resize(+e.target.value)}/></label>
        <div className="oj-script" style={{fontSize:size}}>{script}</div></>}
      {sharing&&privatePanel&&<p>Interrompe a partilha antes de abrir o painel privado.</p>}
      <div hidden={sharing||!privatePanel}>{remote&&cloneElement(remote,{panel})}</div>
      {host&&mixing&&room.liveRoom&&<LocalMixer room={room.liveRoom} desk={director.desk}/>}
      {host&&editing&&<div className="oj-director">
        {!video&&<p>Selecciona Áudio e vídeo na barra de gravação para incluir a produção no vídeo.</p>}
        {director.controls(live,panel)}
      </div>}
    </div>
    {closing&&<div className="oj-end" role="dialog" aria-label="Terminar conversa"><b>Terminar a conversa para todos?</b>
      <button onClick={()=>confirm(false)}>Cancelar</button><button onClick={leave}>Sair da sala</button><button className="oj-danger" onClick={end}>Terminar para todos</button></div>}
    <footer>
      <button aria-label={room.micOn?'Desligar microfone':'Ligar microfone'} onClick={room.toggleMic}>{room.micOn?<Mic/>:<MicOff/>}<span>Microfone</span></button>
      <button disabled={room.cameraBusy} aria-label={room.camOn?'Desligar câmara':'Ligar câmara'} onClick={room.toggleCamera}>{room.camOn?<Video/>:<VideoOff/>}<span>Câmara</span></button>
      {room.camOn&&<button aria-label="Virar a câmara" disabled={room.cameraBusy} onClick={room.flipCamera}><SwitchCamera/></button>}
      <button className="oj-gold" disabled={room.shareBusy||(!sharing&&!shareReady)} aria-label={sharing?'Parar partilha':'Partilhar ecrã'} onClick={room.toggleScreenShare}><MonitorUp/><span>{sharing?'Parar partilha':'Partilhar ecrã'}</span></button>
      <button aria-label="Chat" onClick={()=>changePanel('Chat')}><MessageSquare/><span>Chat</span></button>
      <button className="oj-danger" aria-label={host?'Terminar':'Sair'} onClick={()=>host?confirm(true):leave()}><PhoneOff/><span>{host?'Terminar':'Sair'}</span></button>
    </footer>
    {!shareReady&&!sharing&&<div className="oj-share-status" role="status">
      {!room.screenShareAllowed&&<small>A partilha de ecrã não foi autorizada pelo servidor nesta sessão.</small>}
      {!browserCapture&&<small>Este navegador não suporta captura de ecrã. A partilha nativa móvel requer uma versão compatível da aplicação.</small>}
    </div>}
  </div>;
}
