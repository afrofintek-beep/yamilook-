import { useEffect, useRef } from 'react';
import { Track, type Room } from 'livekit-client';
import { arrange, frames, type Settings, type Source } from './composition';
import { uiText } from '@/i18n/ui-copy';

function Tile({track,screen}:{track:MediaStreamTrack;screen:boolean}){
  const ref=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    const v=ref.current;if(!v)return;
    v.srcObject=new MediaStream([track]);void v.play().catch(()=>{});
    return()=>{v.pause();v.srcObject=null;}; // Never stop a shared track.
  },[track]);
  return <video ref={ref} muted playsInline autoPlay className={'h-full w-full '+(screen?'object-contain':'object-cover')}/>;
}

export function RemoteMonitor({room,sources,settings,speaker,label}:{room:Room;sources:Source[];settings:Settings|null;speaker:string;label:string}){
  const active=sources.flatMap(source=>{
    const p=source.person===room.localParticipant.identity?room.localParticipant:room.remoteParticipants.get(source.person);
    const pub=p?.getTrackPublication(source.screen?Track.Source.ScreenShare:Track.Source.Camera);
    const track=pub?.track?.mediaStreamTrack;
    return track && track.readyState==='live' && !track.muted && !pub?.isMuted?[{...source,track}]:[];
  });
  const ordered=settings?arrange(active,settings,speaker):[];
  const w=settings?.portrait?720:1280,h=settings?.portrait?1280:720;
  const boxes=frames(ordered.length,w,h,settings?.shot!=='gallery'||!!ordered[0]?.screen);
  return <div className="min-w-0 flex-1">
    <p className="font-semibold">{label}</p>
    <div className="relative overflow-hidden rounded border border-white/40 bg-black" style={{aspectRatio:w+'/'+h}}>
      {ordered.map((s,i)=>{const b=boxes[i];return <div key={s.key} className="absolute overflow-hidden" style={{left:b.x/w*100+'%',top:b.y/h*100+'%',width:b.w/w*100+'%',height:b.h/h*100+'%'}}>
        <Tile track={s.track} screen={s.screen}/>
      </div>})}
      {!ordered.length&&<div className="absolute inset-0 grid place-items-center p-2 text-center text-white">{uiText("Sem imagem disponível")}</div>}
    </div>
  </div>;
}
