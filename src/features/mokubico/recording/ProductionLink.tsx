import {MixerLink} from './MixerLink';
import {mixerName} from './MixerPanel';
import { useEffect, useRef, useState } from 'react';
import { RoomEvent, type Room, type RemoteParticipant } from 'livekit-client';
import { deskTopic, mediaTopic, readAction, readVisual, sendVisual, stateSchema,
  type Action, type DeskState, type HostDesk } from './productionProtocol';
import type { Source } from './composition';
import type { Grant } from './remoteDirectorProtocol';
import { ProductionControls } from './ProductionControls';

type Props={
  room:Room; host:boolean; peer:string; sid:string; token:string; expires:number; active:()=>boolean;
  desk:HostDesk; sources:Source[]; panel:string;
};

// One instance per nomination. Never expose a recording or room-management command here.
export function ProductionLink(props:Props){
  const {room,host,peer,sid,token,desk,panel,sources}=props;
  const latest=useRef(props);
  latest.current=props;
  const [info,setInfo]=useState<DeskState|null>(null);
  const [feedback,setFeedback]=useState(false);
  const [picture,setPicture]=useState('');
  const [busy,setBusy]=useState(false);
  const [uploaded,setUploaded]=useState<File|null>(null);
  const sendingFile=useRef<File|null>(null);
  const [message,setMessage]=useState('');
  const mounted=useRef(false), sequence=useRef(0), waiting=useRef(0), deadline=useRef(0);
  const received=useRef(0), pictured=useRef(0);
  const available=()=>mounted.current&&latest.current.active()&&room.state==='connected'&&
    !!peer&&!!sid&&room.remoteParticipants.get(peer)?.sid===sid;
  const publish=(body:object)=>{
    if(!available())return Promise.reject(new Error('inactive'));
    return room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({...body,token})),
      {topic:deskTopic,reliable:true,destinationIdentities:[peer]});
  };
  function finish(n:number,text:string){
    if(!mounted.current||waiting.current!==n)return;
    waiting.current=0;sendingFile.current=null;setBusy(false);setMessage(text);
  }
  async function submit(command:Action|File){
    if(host||waiting.current||!available()||Date.now()-received.current>4000)return;
    const seq=++sequence.current;
    waiting.current=seq;deadline.current=Date.now()+15000;
    setBusy(true);setMessage('A aguardar confirmação do anfitrião…');
    try{
      if(command instanceof File){
        sendingFile.current=command;
        deadline.current=Date.now()+60000;
        await sendVisual(room,peer,command,token,seq,()=>available()&&waiting.current===seq,progress=>{
          if(waiting.current!==seq||!mounted.current)return;
          deadline.current=Date.now()+60000;
          setMessage(progress===100?'A preparar o ficheiro no computador…':'A enviar · '+progress+'%');
        });
      }else await publish({type:'desk',seq,action:command});
    }catch{finish(seq,'Não foi possível enviar. Verifica a ligação.');}
  }
  useEffect(()=>{
    mounted.current=true;
    const grant:Grant={peer,sid,token,expires:props.expires,seq:0};
    let processing=false, lastAction=0, pendingState=false;
    let transfer:AbortController|undefined;
    const sendState=()=>{
      if(!host||pendingState||!available())return;
      pendingState=true;
      void publish({type:'state',value:latest.current.desk.state}).catch(()=>{}).finally(()=>{pendingState=false;});
    };
    const ack=(seq:number,ok:boolean)=>{
      if(available())void publish({type:'result',seq,ok}).catch(()=>{});
    };
    const handle=async(data:Uint8Array,p?:RemoteParticipant,_kind?:unknown,topic?:string)=>{
      if(topic!==deskTopic||p?.identity!==peer||p.sid!==sid||!available()||data.length>(host?4096:12000))return;
      let msg;try{msg=JSON.parse(new TextDecoder().decode(data));}catch{return;}
      if(!msg||msg.token!==token)return;
      if(!host){
        if(msg.type==='result'&&waiting.current&&msg.seq===waiting.current&&typeof msg.ok==='boolean'){
          if(msg.ok&&sendingFile.current)setUploaded(sendingFile.current);
          finish(msg.seq,msg.ok?'Confirmado pelo anfitrião.':'Não aplicado. Verifica a gravação, a câmara e o ficheiro.');
        }else if(msg.type==='state'){
          const state=stateSchema.safeParse(msg.value);
          if(state.success){received.current=Date.now();setInfo(state.data);if(!state.data.video)setPicture('');}
        }else if(msg.type==='frame'&&typeof msg.jpeg==='string'&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(msg.jpeg)){
          pictured.current=Date.now();setPicture(msg.jpeg);
        }else if(msg.type==='clear')setPicture('');
        return;
      }
      const keys=new Set(latest.current.sources.filter(s=>!s.screen).map(s=>s.key));
      const cmd=readAction(msg,grant,p,keys);
      if(!cmd)return;
      grant.seq=cmd.seq;
      if(processing||Date.now()-lastAction<120){ack(cmd.seq,false);return;}
      const needsVideo=cmd.action.kind==='scene'||cmd.action.kind==='playback';
      const valid=()=>available()&&(!needsVideo||latest.current.desk.state.video);
      processing=true;lastAction=Date.now();
      try{ack(cmd.seq,valid()&&await latest.current.desk.apply(cmd.action,valid));}
      catch{ack(cmd.seq,false);}
      finally{processing=false;sendState();}
    };
    if(host)room.registerByteStreamHandler(mediaTopic,async(reader,sender)=>{
      const {size,mimeType,attributes}=reader.info;
      const seq=Number(attributes?.seq);
      if(sender.identity!==peer||!available()||attributes?.token!==token||!Number.isSafeInteger(seq)||seq<=grant.seq)return;
      grant.seq=seq;
      const valid=()=>available()&&latest.current.desk.state.scene!=='media';
      if(processing||!valid()||latest.current.desk.state.loading||!size){ack(seq,false);return;}
      processing=true;
      const controller=new AbortController();
      transfer=controller;
      reader.signal=controller.signal;
      const timeout=setTimeout(()=>controller.abort(),5*60000);
      const allowed=()=>!controller.signal.aborted&&valid();
      try{
        const file=await readVisual(reader,size,mimeType,allowed);
        const ok=!!file&&allowed()&&await latest.current.desk.load(file,allowed);
        ack(seq,ok);
        if(ok)setMessage('O realizador preparou um ficheiro no computador.');
      }catch{ack(seq,false);}
      finally{clearTimeout(timeout);processing=false;transfer=undefined;sendState();}
    });
    const timer=setInterval(()=>{
      if(!available())transfer?.abort();
      if(host){sendState();return;}
      const now=Date.now();
      if(!available()||now-received.current>4000)setInfo(null);
      if(!available()||now-pictured.current>3000)setPicture('');
      if(waiting.current&&now>deadline.current)finish(waiting.current,'Sem confirmação. Verifica o estado do programa antes de repetir.');
    },1000);
    room.on(RoomEvent.DataReceived,handle);
    sendState();
    return ()=>{
      mounted.current=false;waiting.current=0;transfer?.abort();clearInterval(timer);
      room.off(RoomEvent.DataReceived,handle);
      if(host)room.unregisterByteStreamHandler(mediaTopic);
    };
  },[room,host,peer,sid,token]);
  useEffect(()=>{
    if(!host||!feedback||!desk.state.video)return;
    const sample=document.createElement('canvas');
    let last=0,sending=false;
    const snapshot=(canvas:HTMLCanvasElement)=>{
      if(!available()||!latest.current.desk.state.video||sending||Date.now()-last<1000)return;
      last=Date.now();
      const scale=224/Math.max(canvas.width,canvas.height);
      sample.width=Math.round(canvas.width*scale);sample.height=Math.round(canvas.height*scale);
      const ctx=sample.getContext('2d');if(!ctx)return;
      ctx.drawImage(canvas,0,0,sample.width,sample.height);
      const jpeg=sample.toDataURL('image/jpeg',.45);
      if(jpeg.length>11500)return;
      sending=true;
      void publish({type:'frame',jpeg}).catch(()=>{}).finally(()=>{sending=false;});
    };
    desk.monitor.current=snapshot;
    return ()=>{
      if(desk.monitor.current===snapshot)desk.monitor.current=null;
      if(available())void publish({type:'clear'}).catch(()=>{});
    };
  },[host,feedback,desk.state.video,desk.monitor,token]);
  const mixing=panel===mixerName;
  const link=<MixerLink room={room} token={token} peer={peer} sid={sid} host={host}
    desk={desk} visible={mixing} available={available}/>;
  if(host)return <div className="w-full">
    {link}
    <p>O realizador pode mudar a imagem, os grafismos e a mistura de vozes e multimédia da gravação. Só tu podes iniciar e guardar a gravação.</p>
    <label><input type="checkbox" checked={feedback} onChange={e=>setFeedback(e.target.checked)}/> Enviar ao realizador uma prévia do programa gravado a cada segundo</label>
    <p role="status">{message}</p>
  </div>;
  return <section className="oj-desk w-full">
    {link}
    {!mixing&&<>
    {info?.video&&picture&&<figure><img alt="Programa recebido do anfitrião" src={picture}/><figcaption>Programa · prévia do computador</figcaption></figure>}
    {info?<ProductionControls panel={panel} info={info} sources={sources} busy={busy} uploaded={uploaded} submit={submit}/>:<p role="status">A sincronizar com o computador do anfitrião. Se demorar, confirma que ambos actualizaram a página antes da chamada.</p>}
    <p role="status" aria-live="polite">{message}</p>
    </>}
  </section>;
}
