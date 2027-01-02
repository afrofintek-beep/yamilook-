import {useEffect,useRef,useState} from 'react';
import type {Room} from 'livekit-client';
import {Volume2,VolumeX,Mic,Music2,AudioLines} from 'lucide-react';
import {master,media,voice} from '@/lib/studio-mixer';
import type {HostDesk} from './productionProtocol';
import {adjust,people,snapshot,type MixState,type Channel,type Change,type Patch} from './mixerProtocol';
import './mixer.css';

export const mixerName='Mesa de mistura';
const db=(value:number)=>value<=-60?'−∞':(value>0?'+':'')+value;
export function LevelMeter({level,label}:{level:number;label:string}){
  const fraction=Math.min(1,Math.max(0,(level+60)/60));
  return <div className="oj-level" role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0}
    aria-valuenow={Math.min(level,0)} aria-valuetext={db(level)+' dBFS'}>
    <div style={{width:(1-fraction)*100+'%'}}/>
  </div>;
}

type Send=(id:string,patch:Patch)=>void;
function Strip({row,name,note,disabled,send}:{row:Channel;name:string;note:string;disabled:boolean;send:Send}){
  const [draft,setDraft]=useState<number|null>(null);
  const pending=useRef<number|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  const settle=useRef<ReturnType<typeof setTimeout>>();
  const latest=useRef(send);latest.current=send;
  const value=draft??row.volume;
  const max=row.id===master||row.id===media?100:150;
  const Icon=row.id===master?AudioLines:row.id===media?Music2:Mic;
  function flush(){
    clearTimeout(timer.current);timer.current=undefined;
    const n=pending.current;pending.current=null;
    if(n!==null&&!disabled)latest.current(row.id,{volume:n});
  }
  function move(n:number){
    pending.current=n;setDraft(n);
    if(timer.current===undefined)timer.current=setTimeout(flush,110);
    clearTimeout(settle.current);
    settle.current=setTimeout(()=>setDraft(null),550);
  }
  useEffect(()=>()=>{clearTimeout(timer.current);clearTimeout(settle.current);},[]);
  const muted=row.muted,hot=row.level>=-1;
  return <div className="oj-strip" data-master={row.id===master} data-muted={muted}>
    <div className="oj-channel-title"><Icon/><strong>{name}</strong>
      <output className={hot?'oj-hot':''}>{db(row.level)} dBFS</output>
    </div>
    <LevelMeter level={row.level} label={'Nível · '+name}/>
    <div className="oj-fader">
      <button type="button" disabled={disabled} aria-pressed={muted}
        aria-label={(muted?'Incluir na mistura · ':'Silenciar na mistura · ')+name}
        onClick={()=>send(row.id,{muted:!muted})}>{muted?<VolumeX/>:<Volume2/>}</button>
      <input type="range" min="0" max={max} step="1" disabled={disabled} aria-label={'Volume · '+name}
        aria-valuetext={value+'%'} value={value} onChange={e=>move(e.currentTarget.valueAsNumber)}
        onPointerUp={flush} onKeyUp={flush} onBlur={flush}
        style={{backgroundSize:(100*value/max)+'% 4px, 100% 4px'}}/>
      <button type="button" className="oj-gain" disabled={disabled} aria-label={'Repor volume · '+name}
        onClick={()=>{pending.current=null;setDraft(null);send(row.id,{volume:row.id===media?50:100});}}>{value}%</button>
    </div>
    <small>{note}{muted&&!disabled?' · Silenciado na mistura':''}{hot?' · Reduz o volume':''}</small>
  </div>;
}

export function MixerPanel({room,state,send,message}:{room:Room;state:MixState;send:Send;message:string}){
  const names=new Map(people(room).map(p=>[voice(p.sid),p===room.localParticipant?'Tu':p.name||'Participante']));
  return <section className="oj-mixer" aria-label="Mistura da gravação">
    <p><b>{state.phase==='ready'?'Preparação':state.phase==='paused'?'Em pausa':'A gravar'}</b> · Só altera a gravação. O som da chamada mantém-se.</p>
    {state.phase==='ready'&&<p>Os níveis aparecem quando a gravação começar.</p>}
    {state.channels.map(row=>{
      const output=row.id===master,file=row.id===media;
      const name=output?'Saída geral':file?'Multimédia':names.get(row.id);
      if(!name)return null;
      const note=output?'Programa final':file?!state.asset?'Prepara um vídeo em Multimédia':row.signal?'Som do vídeo':'Vídeo preparado':
        row.signal?'Microfone ligado':'Microfone desligado';
      return <Strip key={JSON.stringify([state.epoch,row.id,file?state.asset:''])}
        row={row} name={name} note={note} disabled={file&&!state.asset} send={send}/>;
    })}
    <p>Toca na percentagem para repor o volume. A zona vermelha indica risco de distorção.</p>
    {message&&<p className="oj-mix-status" role="status">{message}</p>}
  </section>;
}

export function LocalMixer({room,desk}:{room:Room;desk:HostDesk}){
  const [,tick]=useState(0);
  const [message,setMessage]=useState('');
  useEffect(()=>{const t=setInterval(()=>tick(i=>i+1),130);return ()=>clearInterval(t);},[]);
  const state=snapshot(room,desk);
  if(!state)return null;
  function send(id:string,patch:Patch){
    if(!state)return;
    const edit:Change={epoch:state.epoch,id,asset:state.asset,patch};
    void adjust(room,desk,edit,()=>true).then(ok=>{
      setMessage(ok?'':'O canal mudou. Verifica a mistura.');
      tick(i=>i+1);
    });
  }
  return <MixerPanel room={room} state={state} message={message} send={send}/>;
}
