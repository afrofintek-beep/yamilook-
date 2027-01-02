import { useLayoutEffect, useRef } from 'react';
import { YAMILOOK_LOGO_DARK } from '@/lib/brand-assets';
import { containedFrame } from '../recording/composition';
import { logoFrame } from '../recording/recordingLogo';

// Follow the pixels of the contained video, including iOS rotation and track restarts.
// Keep the mark outside the mirrored camera element so the text stays legible.
export function FrameWatermark({track}:{track:unknown}) {
  const mark=useRef<HTMLImageElement>(null);
  useLayoutEffect(()=>{
    const image=mark.current;
    if(!image)return;
    const video=image.parentElement?.querySelector('video');
    image.style.visibility='hidden';
    if(!video)return;
    const place=()=>{
      const w=video.clientWidth, h=video.clientHeight;
      if(!w||!h||!video.videoWidth||!video.videoHeight){
        image.style.visibility='hidden';
        return;
      }
      const frame=containedFrame({x:video.offsetLeft,y:video.offsetTop,w,h},video.videoWidth,video.videoHeight);
      const box=logoFrame(frame);
      Object.assign(image.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px',visibility:'visible'});
    };
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(place):null;
    observer?.observe(video);
    const events=['loadedmetadata','resize','playing','emptied'];
    events.forEach(name=>video.addEventListener(name,place));
    window.addEventListener('resize',place);
    place();
    return ()=>{
      observer?.disconnect();
      events.forEach(name=>video.removeEventListener(name,place));
      window.removeEventListener('resize',place);
    };
  },[track]);
  return <img ref={mark} className="oj-watermark" src={YAMILOOK_LOGO_DARK} alt="YAMILOOK · pré-visualização"/>;
}
