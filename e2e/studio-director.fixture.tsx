// Two in-memory room endpoints, no network, microphones or real accounts.
// Use the real console, director, file reader, canvas and image decoder.
import {createRoot} from 'react-dom/client';
import {RoomEvent, type Room} from 'livekit-client';
import {useDirector} from '@/features/mokubico/recording/Director';
import {RemoteDirector} from '@/features/mokubico/recording/RemoteDirector';
import {StudioConsole} from '@/features/mokubico/components/StudioConsole';
import {useEffect} from 'react';

type Callback=(...args:any[])=>void;
function endpoint(identity:string){
  const handlers=new Map<string,Set<Callback>>(),streams=new Map<string,Callback>();
  return {
    name:'test',state:'connected',remoteParticipants:new Map(),activeSpeakers:[],
    localParticipant:{identity,name:identity,sid:'sid-'+identity,audioLevel:0,trackPublications:new Map(),
      getTrackPublication:()=>undefined,publishData:null as unknown as Callback,streamBytes:null as unknown as Callback},
    on(event:string,fn:Callback){if(!handlers.has(event))handlers.set(event,new Set());handlers.get(event)!.add(fn);},
    off(event:string,fn:Callback){handlers.get(event)?.delete(fn);},
    emit(event:string,...args:unknown[]){handlers.get(event)?.forEach(fn=>fn(...args));},
    streams,registerByteStreamHandler(topic:string,fn:Callback){streams.set(topic,fn);},
    unregisterByteStreamHandler(topic:string){streams.delete(topic);}
  };
}
const pc=endpoint('pc'),phone=endpoint('phone');
for(const [from,to] of [[pc,phone],[phone,pc]]){
  from.remoteParticipants.set(to.localParticipant.identity,to.localParticipant);
  function targeted(options:{destinationIdentities:string[]}){
    if(options.destinationIdentities.join(',')!==to.localParticipant.identity)throw Error('unexpected audience');
  }
  from.localParticipant.publishData=async(bytes,options)=>{
    targeted(options);
    setTimeout(()=>to.emit(RoomEvent.DataReceived,bytes,from.localParticipant,undefined,options.topic),12);
  };
  from.localParticipant.streamBytes=async options=>{
    targeted(options);
    const chunks:Uint8Array[]=[];
    return {
      write:async(chunk:Uint8Array)=>{chunks.push(chunk);},
      close:async()=>to.streams.get(options.topic)!({
        info:{size:options.totalSize,mimeType:options.mimeType,attributes:options.attributes},
        async *[Symbol.asyncIterator](){yield* chunks;}
      },{identity:from.localParticipant.identity})
    };
  };
}
const track={
  on:()=>{},off:()=>{},detach:()=>{},
  attach(video:HTMLVideoElement){
    Object.defineProperties(video,{videoWidth:{value:1280,configurable:true},videoHeight:{value:720,configurable:true}});
    video.dispatchEvent(new Event('loadedmetadata'));
  }
};
function Device({sdk}:{sdk:typeof pc}){
  const liveRoom=sdk as unknown as Room;
  const d=useDirector(liveRoom,false,true,true);
  const host=sdk===pc;
  const peers=['pc','phone'].map(id=>({id,name:id,videoTrack:track}));
  const room={micOn:true,camOn:true,liveRoom,selfId:sdk.localParticipant.identity,peers,avatars:{},messages:[],screenShareAllowed:true};
  const remote=<RemoteDirector room={liveRoom} enabled={host} hostId="pc" sources={d.sources} apply={d.applyRemote}
    desk={d.desk} settings={d.settings} speaker={d.speaker}/>;
  const production={director:d,video:true,live:true,remote,recording:<b>Ensaio</b>};
  useEffect(()=>{
    if(!host)return;
    const canvas=document.createElement('canvas');
    canvas.width=720;canvas.height=1280;
    const ctx=canvas.getContext('2d')!;
    const timer=setInterval(()=>d.composition.current.draw(ctx,[]),100);
    return ()=>clearInterval(timer);
  },[]);
  if(host)document.body.dataset.scene=d.desk.state.scene;
  return <StudioConsole room={room as never} production={production as never} title="Ensaio" onChatChange={()=>{}}
    host={host} invite={null} back={()=>{}} leave={()=>{}} end={()=>{}}/>;
}
createRoot(document.getElementById('pc')!).render(<Device sdk={pc}/>);
createRoot(document.getElementById('phone')!).render(<Device sdk={phone}/>);
