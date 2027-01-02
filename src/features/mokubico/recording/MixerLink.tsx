import {useEffect,useRef,useState} from 'react';
import {RoomEvent,type RemoteParticipant,type Room} from 'livekit-client';
import type {HostDesk} from './productionProtocol';
import {MixerPanel} from './MixerPanel';
import {adjust,mixTopic,readRequest,response,snapshot,type Change,type MixState} from './mixerProtocol';

type Props={host:boolean;room:Room;token:string;peer:string;sid:string;desk:HostDesk;visible:boolean;available:()=>boolean};

// Dedicated sequence and acknowledgements keep faders responsive during file transfers.
export function MixerLink(props:Props){
  const latest=useRef(props);latest.current=props;
  const {host,room,token,peer,sid,visible}=props;
  const [state,setState]=useState<MixState|null>(null);
  const [message,setMessage]=useState('');
  const send=useRef<((change:Change)=>void)|null>(null);
  useEffect(()=>{
    let closed=false,seen=0,seq=0,watchUntil=0,received=0,lastWatch=0,lastSent=0,windowStart=0,edits=0;
    let acknowledged=0,ok=true,publishing=false,pending=0;
    const valid=()=>!closed&&latest.current.available();
    function emit(data:object){
      if(!valid())return Promise.reject(new Error('inactive'));
      const bytes=new TextEncoder().encode(JSON.stringify({...data,token}));
      if(bytes.length>12000)return Promise.reject(new Error('oversized'));
      return room.localParticipant.publishData(bytes,{reliable:true,topic:mixTopic,destinationIdentities:[peer]});
    }
    function levels(){
      if(!host||!valid()||publishing||Date.now()>watchUntil||Date.now()-lastSent<100)return;
      const state=snapshot(room,latest.current.desk);
      if(!state)return;
      lastSent=Date.now();publishing=true;
      void emit({type:'levels',seq:acknowledged,ok,state}).catch(()=>{}).finally(()=>{publishing=false;});
    }
    function watch(){
      if(host||!valid()||!latest.current.visible)return;
      lastWatch=Date.now();
      void emit({type:'watch',seq:++seq}).catch(()=>{});
    }
    send.current=change=>{
      if(host||!valid()||!latest.current.visible||Date.now()-received>1800)return;
      pending=++seq;
      void emit({type:'adjust',seq,change}).catch(()=>{if(!closed)setMessage('Falha de ligação ao anfitrião.');});
    };
    async function receive(bytes:Uint8Array,p?:RemoteParticipant,_kind?:unknown,topic?:string){
      if(topic!==mixTopic||!valid()||p?.identity!==peer||p.sid!==sid||bytes.length>(host?1024:12000))return;
      let msg;try{msg=JSON.parse(new TextDecoder().decode(bytes));}catch{return;}
      if(!host){
        if(!latest.current.visible)return;
        const result=response.safeParse(msg);
        if(!result.success||result.data.token!==token||result.data.seq<acknowledged)return;
        received=Date.now();acknowledged=result.data.seq;
        setState(result.data.state);
        if(pending&&acknowledged>=pending){
          pending=0;setMessage(result.data.ok?'':'Alteração recusada. Confirma o canal e o ficheiro.');
        }
        return;
      }
      const request=readRequest(msg,token,seen);
      if(!request)return;
      seen=request.seq;
      if(request.type==='watch'){
        watchUntil=Date.now()+2500;levels();return;
      }
      if(Date.now()>watchUntil)return;
      let accepted=false;
      if(Date.now()-windowStart>=1000){windowStart=Date.now();edits=0;}
      if(++edits<=35){
        try{accepted=await adjust(room,latest.current.desk,request.change,valid);}catch{/* keep the current mix */}
      }
      if(!valid()||request.seq<=acknowledged)return;
      acknowledged=request.seq;ok=accepted;
    }
    room.on(RoomEvent.DataReceived,receive);
    const timer=setInterval(()=>{
      if(host){levels();return;}
      if(!latest.current.visible||!valid()||Date.now()-received>1800)setState(null);
      if(Date.now()-lastWatch>=1000)watch();
    },180);
    watch();
    return ()=>{closed=true;send.current=null;clearInterval(timer);room.off(RoomEvent.DataReceived,receive);};
  },[room,host,token,peer,sid]);
  useEffect(()=>{if(!visible){setState(null);setMessage('');}},[visible]);
  if(host||!visible)return null;
  if(!state)return <p role="status">A sincronizar a mesa com o anfitrião…</p>;
  return <MixerPanel room={room} state={state} message={message}
    send={(id,patch)=>send.current?.({id,patch,epoch:state.epoch,asset:state.asset})}/>;
}
