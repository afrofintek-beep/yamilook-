import type { HostDesk } from './productionProtocol';
import {studioPalette} from './studioPalette';
import {BrandEditor} from './BrandEditor';
import type { StudioAudio } from '@/lib/studio-media-audio';
import { StudioMixer } from '@/lib/studio-mixer';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StudioLiveRehearsal } from './StudioLiveRehearsal';
import { RoomEvent, Track, TrackEvent, type Room } from 'livekit-client';
import { YAMILOOK_LOGO_DARK } from '@/lib/brand-assets';
import { drawRecordingLogo } from './recordingLogo';
import { drawStudioLabel, drawGraphics, emptyGraphics, type Graphics } from './studioGraphics';
import { drawScene, visualFrame, validVisual, mediaFrames, type MediaLayout, type ProgramScene, type VisualAsset } from './StudioMedia';
import { StudioFilePicker } from './StudioFilePicker';
import { StudioLibrary } from './StudioLibrary';
import { uiText } from '@/i18n/ui-copy';
import { arrange, containedFrame, frames, paint, type Settings, type Shot, type Source } from './composition';

function sources(room: Room, includeScreen: boolean) {
  const map = new Map<MediaStreamTrack, Source>();
  for (const p of [room.localParticipant, ...room.remoteParticipants.values()]) {
    for (const pub of p.trackPublications.values()) {
      const screen = pub.source === Track.Source.ScreenShare;
      const track = pub.track?.mediaStreamTrack;
      if (!track || track.readyState !== 'live' || pub.isMuted ||
          !(pub.source === Track.Source.Camera || (includeScreen && screen))) continue;
      const label = p === room.localParticipant ? uiText("Eu") : p.name || p.identity;
      map.set(track, { key: (screen ? 's:' : 'c:') + p.identity, person:p.identity, screen,
        label:screen ? label + ' · ' + uiText("Ecrã") : label });
    }
  }
  return map;
}

export function useDirector(room: Room | null, includeScreen: boolean, live = false, studio = false) {
  const [settings, set] = useState<Settings>({portrait:true, shot:'gallery', focus:'', solo:false});
  const mediaPilot=studio;
  const mixer=useMemo(()=>studio&&room?new StudioMixer(id=>id===null?
    room.localParticipant.sid:room.remoteParticipants.get(id)?.sid??''):undefined,[room,studio]);
  const [scene,setScene]=useState<ProgramScene>('cameras');
  const [nextScene,setNextScene]=useState<ProgramScene>('cameras');
  const [mediaLayout,setMediaLayout]=useState<MediaLayout>('split');
  const [nextMediaLayout,setNextMediaLayout]=useState<MediaLayout>('split');
  const [mediaCamera,setMediaCamera]=useState('');
  const [nextMediaCamera,setNextMediaCamera]=useState('');
  const [asset,setAsset]=useState<VisualAsset|null>(null);
  const [mediaStatus,setMediaStatus]=useState('');
  const [mediaName,setMediaName]=useState('');
  const [mediaSound,setMediaSound]=useState(false);
  const [mediaVolume,setMediaVolume]=useState(.5);
  const assetRef=useRef<VisualAsset|null>(null);
  const monitor=useRef<HostDesk['monitor']['current']>(null);
  const fadeUntil=useRef(0);
  const [assetId,setAssetId]=useState('');
  const loadVersion=useRef(0);
  const cancelDecode=useRef<(()=>void)|null>(null);
  const sceneVersion=useRef(0);
  const [loadingMedia,setLoadingMedia]=useState(false);
  function release(a:VisualAsset|null){
    if(!a)return;
    if(a.element instanceof HTMLVideoElement){a.element.pause();a.element.removeAttribute('src');a.element.load();}
    URL.revokeObjectURL(a.url);
  }
  const invalidateLoad=useCallback(()=>{
    loadVersion.current++;
    cancelDecode.current?.();
    cancelDecode.current=null;
  },[]);
  const releasePreview=useCallback(()=>{
    invalidateLoad();
    sceneVersion.current++;
    release(assetRef.current);
    assetRef.current=null;
  },[invalidateLoad]);
  function removePreview(){
    if(scene==='media')return;
    releasePreview();
    setAsset(null);setAssetId('');setMediaName('');
    setMediaSound(false);setMediaVolume(.5);setLoadingMedia(false);
    setNextScene(next=>next==='media'?'cameras':next);
    setMediaStatus(uiText("Pré-visualização removida. O ficheiro original foi mantido."));
  }
  useEffect(()=>{
    setScene('cameras');setNextScene('cameras');setAsset(null);setAssetId('');setMediaStatus('');setMediaName('');setMediaSound(false);setMediaVolume(.5);setLoadingMedia(false);
    return releasePreview;
  },[room,releasePreview]);
  useEffect(()=>{if(!live){sceneVersion.current++;setScene('cameras');if(assetRef.current?.element instanceof HTMLVideoElement)assetRef.current.element.pause();}},[live]);
  async function loadMedia(file:File,prepare=false,valid=()=>true){
    if(scene==='media'||!valid())return false;
    if(!validVisual(file)){setMediaStatus(uiText("Formato não suportado ou ficheiro superior a 50 MB"));return false;}
    // A previous video's play() may still be resolving while a new file is chosen.
    sceneVersion.current++;
    if(assetRef.current?.element instanceof HTMLVideoElement)assetRef.current.element.pause();
    invalidateLoad();
    const version=loadVersion.current,url=URL.createObjectURL(file);
    setLoadingMedia(true);setMediaStatus('');
    const kind=file.type.startsWith('video/')?'video':'image';
    const element=kind==='video'?document.createElement('video'):new Image();
    const candidate:VisualAsset={url,kind,element};
    try{
      await new Promise<void>((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error('timeout')),10000);
        const ok=()=>{clearTimeout(timeout);resolve();};
        const fail=()=>{clearTimeout(timeout);reject(new Error('decode'));};
        cancelDecode.current=fail;
        element.onerror=fail;
        if(element instanceof HTMLVideoElement){element.muted=true;element.playsInline=true;element.preload='auto';element.onloadeddata=ok;}
        else element.onload=ok;
        element.src=url;
      });
      if(version!==loadVersion.current||!valid()){release(candidate);return false;}
      release(assetRef.current);
      assetRef.current=candidate;
      setAsset(candidate);setAssetId(String(version));setMediaName(file.name);setMediaSound(false);
      if(prepare)setNextScene('media');
      return true;
    }catch{release(candidate);if(version===loadVersion.current)setMediaStatus(uiText("Não foi possível abrir o conteúdo"));return false;}
    finally{
      element.onerror=null;
      if(element instanceof HTMLVideoElement)element.onloadeddata=null;
      else element.onload=null;
      if(version===loadVersion.current){cancelDecode.current=null;setLoadingMedia(false);}
    }
  }
  async function applyScene(target=nextScene,layout=nextMediaLayout,camera=nextMediaCamera,valid=()=>true,fade=false){
    if(!live||!studio||loadingMedia||(target==='media'&&!asset)||!valid())return false;
    const version=++sceneVersion.current;
    if(asset?.element instanceof HTMLVideoElement){
      if(target==='media'&&scene!=='media'){
        try{asset.element.currentTime=0;await asset.element.play();}
        catch{if(version===sceneVersion.current&&asset===assetRef.current)setMediaStatus(uiText("Não foi possível reproduzir o vídeo"));return false;}
      }else if(target!=='media')asset.element.pause();
    }
    if(version!==sceneVersion.current)return false;
    if(!valid()||asset!==assetRef.current){
      if(scene!=='media'&&asset?.element instanceof HTMLVideoElement)asset.element.pause();
      return false;
    }
    fadeUntil.current=fade?performance.now()+400:0;
    setScene(target);setMediaLayout(layout);setMediaCamera(camera);
    return true;
  }
  const [graphics,setGraphics]=useState<Graphics>(emptyGraphics);
  const [graphicsDraft,setGraphicsDraft]=useState<Graphics>(emptyGraphics);
  const programTitle=graphics.title,showNames=graphics.names;
  useEffect(()=>{setGraphics(emptyGraphics);setGraphicsDraft(emptyGraphics);},[room]);
  const [resetBrand,resetEditor]=useState(0);
  const [pending, setPending] = useState<Settings | null>(null);
  useEffect(() => { setPending(null); }, [room, live]);
  const [tracks, setTracks] = useState(new Map<MediaStreamTrack, Source>());
  const preview = useRef<HTMLCanvasElement>(null);
  const programMonitor = useRef<HTMLCanvasElement>(null);
  const nextPreview = useRef<HTMLCanvasElement>(null);
  const lastPreview = useRef(0);
  const logo = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!room) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = YAMILOOK_LOGO_DARK;
    logo.current = image;
    return () => { logo.current = null; };
  }, [room]);
  const speaker = useRef({id:'', time:0});
  useEffect(() => {
    speaker.current = {id:'',time:0};
    set(s => ({ ...s, focus:'', solo:false }));
    if (!room) { setTracks(new Map()); return; }
    let camera: Track | undefined;
    const update = () => {
      const next = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (camera !== next) {
        camera?.off(TrackEvent.Restarted, update);
        camera = next;
        camera?.on(TrackEvent.Restarted, update);
      }
      setTracks(sources(room, includeScreen));
    };
    update();
    const events = [RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
      RoomEvent.ParticipantDisconnected, RoomEvent.Reconnected] as const;
    for (const event of events) room.on(event, update);
    return () => { camera?.off(TrackEvent.Restarted, update); for (const event of events) room.off(event, update); };
  }, [room, includeScreen]);

  const composition = useRef({ portrait:true, mixer, audio:null as StudioAudio|null, draw: (_ctx: CanvasRenderingContext2D, _videos: HTMLVideoElement[]) => {} });
  useEffect(() => {
    composition.current = { mixer, portrait:settings.portrait, audio:studio&&live&&scene==='media'&&mediaSound&&asset?.element instanceof HTMLVideoElement?{element:asset.element,volume:mediaVolume}:null, draw(ctx, videos) {
      const now = performance.now();
      const who = room?.activeSpeakers[0]?.identity;
      if (who && who !== speaker.current.id && (!speaker.current.id || now-speaker.current.time > 1800))
        speaker.current = {id:who,time:now};
      // Only use elements already admitted by the recorder's consent-scoped mixer.
      // Restarting a camera replaces its MediaStreamTrack and appends a new
      // element to the mixer. Keep the room order instead of the element order.
      const elements = new Map<MediaStreamTrack | undefined, HTMLVideoElement>(videos.map(video =>
        [(video.srcObject as MediaStream | null)?.getVideoTracks()[0], video] as const));
      const active = Array.from(tracks).flatMap(([track, source]) => {
        const video = elements.get(track);
        return video && track.readyState === 'live' && !track.muted ? [{...source, video}] : [];
      });
      const render = (ctx: CanvasRenderingContext2D, settings: Settings, selected:ProgramScene, layout:MediaLayout, cameraKey:string) => {
      if(mediaPilot && studio && selected!=='cameras'){
        try{
          const cameras=active.filter(item=>!item.screen);
          const camera=cameraKey?cameras.find(item=>item.key===cameraKey):cameras.find(item=>item.person===speaker.current.id)??cameras[0];
          const boxes=mediaFrames(ctx.canvas.width,ctx.canvas.height,layout,!!camera);
          if(drawScene(ctx,selected,programTitle,asset,uiText("Obrigado pela participação"),uiText("Bem-vindos"),selected==='media'?boxes.media:undefined)){
            if(selected==='media'&&camera&&boxes.camera){
              ctx.fillStyle=studioPalette.background;ctx.fillRect(boxes.camera.x,boxes.camera.y,boxes.camera.w,boxes.camera.h);
              paint(ctx,camera.video,boxes.camera,true);
              if(showNames){const participant=room?.localParticipant.identity===camera.person?room.localParticipant:room?.remoteParticipants.get(camera.person);drawStudioLabel(ctx,boxes.camera,participant?.name||'',graphics);}
            }
            if(studio)drawGraphics(ctx,graphics);
            const mark=selected==='media'&&asset?visualFrame(asset.element,boxes.media):undefined;
            drawRecordingLogo(ctx,logo.current,graphics,mark);return;
          }
        }catch{/* fallback to cameras */}
      }
      const ordered = arrange(active, settings, speaker.current.id);
      const {width:w,height:h} = ctx.canvas;
      ctx.fillStyle = studioPalette.background;
      ctx.fillRect(0,0,w,h);
      const boxes = frames(ordered.length,w,h,settings.shot !== 'gallery' || !!ordered[0]?.screen);
      ordered.forEach((item,i) => {
        paint(ctx,item.video,boxes[i],item.screen);
        if (studio && showNames && !item.screen) {
          // Do not encode account IDs or infer titles. Only a declared display name.
          const participant = room?.localParticipant.identity === item.person
            ? room.localParticipant : room?.remoteParticipants.get(item.person);
          try { drawStudioLabel(ctx, boxes[i], participant?.name || '',graphics); } catch { /* optional graphic */ }
        }
      });
      if(studio) {try{drawGraphics(ctx,graphics);}catch{/* optional graphics */}}
      if (!ordered.length) {
        ctx.fillStyle = studioPalette.text;
        ctx.font = Math.max(10, Math.round(w * 0.035)) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(uiText("Sem imagem disponível"), w/2,h/2);
      }
      // Anchor the mark to the top corner tile, excluding any screen-share bars.
      const corner=studio&&graphics.side==='left'?0:boxes.findIndex(b=>b.y===0&&Math.abs(b.x+b.w-w)<.01);
      const src=ordered[corner], box=boxes[corner];
      const mark=src?.screen?containedFrame(box,src.video.videoWidth,src.video.videoHeight):box;
      drawRecordingLogo(ctx, logo.current,studio?graphics:undefined,mark);
      };
      render(ctx, settings, scene,mediaLayout,mediaCamera);
      if(fadeUntil.current>now){
        ctx.save();
        ctx.globalAlpha=Math.min(1,(fadeUntil.current-now)/400);
        ctx.fillStyle=studioPalette.background;ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
        ctx.restore();
      }
      // Preview uses the same consent-scoped video elements, but never the recording canvas.
      if (now-lastPreview.current > 200) {
        lastPreview.current = now;
        try {
          const localMonitor=programMonitor.current;
          if(localMonitor)localMonitor.getContext('2d')?.drawImage(ctx.canvas,0,0,localMonitor.width,localMonitor.height);
          monitor.current?.(ctx.canvas);
          const small = preview.current;
          if (small) small.getContext('2d')?.drawImage(ctx.canvas,0,0,small.width,small.height);
          const next = nextPreview.current?.getContext('2d');
          if (studio && next) render(next, pending ?? settings, nextScene,nextMediaLayout,nextMediaCamera);
        } catch {
          // A preview failure must not stop or modify the recording.
        }
      }
    }};
  }, [room, mixer, settings, tracks, pending, studio, programTitle, showNames, mediaPilot, scene, nextScene, asset,mediaLayout,mediaCamera,nextMediaLayout,nextMediaCamera,live,mediaSound,mediaVolume,graphics]);

  function controls(live: boolean, panel = 'Realização') {
    const options = [...tracks.values()];
    const draft = live && studio ? pending ?? settings : settings;
    const change = (next: Settings) => {
      if (live && studio) setPending(next);
      else set(next);
    };
    const css = 'min-h-10 max-w-full rounded-lg bg-background text-foreground p-1';
    const chosen = options.some(s => s.key === draft.focus);
    if(studio&&panel==='Grafismos')return <section className="w-full space-y-3" aria-label="Editor de grafismos">
      <p>Prepara os elementos gráficos e aplica à gravação sem mudar a composição das câmaras.</p>
      {([['title','Título do programa'],['subtitle','Subtítulo'],['caption','Nome e cargo · faixa editorial'],['ticker','Faixa de notícias'],['sponsor','Patrocinador · texto']] as const).map(([key,label])=><label key={key} className="block">{label}<input className={css+' block w-full'} maxLength={key==='ticker'?160:80} value={graphicsDraft[key]} onChange={e=>setGraphicsDraft(g=>({...g,[key]:e.target.value}))}/></label>)}
      {([['names','Mostrar nomes dos participantes'],['clock','Relógio e data de Luanda'],['recording','Indicador A GRAVAR']] as const).map(([key,label])=><label key={key} className="flex gap-2"><input type="checkbox" checked={graphicsDraft[key]} onChange={e=>setGraphicsDraft(g=>({...g,[key]:e.target.checked}))}/>{label}</label>)}
      <p>Confirma nomes, cargos e direitos de utilização. O logótipo oficial YAMILOOK permanece na gravação.</p>
      <BrandEditor key={JSON.stringify([room?.name,resetBrand])} value={graphicsDraft} logo={logo} portrait={settings.portrait}
        edit={patch=>setGraphicsDraft(g=>({...g,...patch}))}/>
      <div className="flex flex-wrap gap-2"><button type="button" className={css} onClick={()=>setGraphics({...graphicsDraft})}>Aplicar grafismos</button><button type="button" className={css} onClick={()=>{resetEditor(n=>n+1);setGraphics(emptyGraphics);}}>Retirar grafismos</button><button type="button" className={css} onClick={()=>{resetEditor(n=>n+1);setGraphicsDraft({...graphics});}}>Cancelar alterações</button></div>
      <p>Apenas na gravação local. Retirar mantém o rascunho para reutilização.</p>
    </section>;
    return <>
      {studio && import.meta.env.VITE_STUDIO_LIVE_REHEARSAL==='true' && room &&
        <StudioLiveRehearsal key={room.name} title={programTitle}/>}
      {live && studio && <span className="font-semibold">{uiText("Estúdio · Preparar próxima composição")}</span>}
      {!live && <select className={css} aria-label={uiText("Formato do vídeo")} value={settings.portrait?'v':'h'}
        onChange={e => set({...settings,portrait:e.target.value === 'v'})}>
        <option value="v">{uiText("Vertical")} 9:16</option>
        <option value="h">{uiText("Horizontal")} 16:9</option>
      </select>}
      {studio?<div className="oj-shot-options" role="group" aria-label={uiText("Composição")}>
        {([['gallery','Galeria'],['speaker','Orador'],['director','Realizador']] as const).map(([shot,label])=>
          <button type="button" key={shot} aria-pressed={draft.shot===shot} onClick={()=>change({...draft,shot,solo:false})}>
            <span className={'oj-shot-icon oj-shot-'+shot} aria-hidden="true"><i/><i/><i/><i/></span>
            {uiText(label)}
          </button>)}
      </div>:<select className={css} aria-label={uiText("Composição")} value={draft.shot}
        onChange={e => change({...draft, shot:e.target.value as Shot, solo:false})}>
        <option value="gallery">{uiText("Galeria")}</option>
        <option value="speaker">{uiText("Orador")}</option>
        <option value="director">{uiText("Realizador")}</option>
      </select>}
      {draft.shot === 'director' && <>
        <select className={css} aria-label={uiText("Câmara principal")} value={draft.focus}
          onChange={e => change({...draft,focus:e.target.value,solo:!!e.target.value && draft.solo})}>
          <option value="">{uiText("Escolher câmara")}</option>
          {!chosen && draft.focus && <option value={draft.focus}>{uiText("Câmara indisponível")}</option>}
          {options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={draft.solo}
          disabled={!draft.focus} onChange={e => change({...draft,solo:e.target.checked})}/>
          {uiText("Só esta imagem")}</label>
        {draft.solo && <span>{uiText("O áudio de todos continua a ser gravado.")}</span>}
      </>}
      {studio && mediaPilot && panel === 'Multimédia' && room && <StudioLibrary key={JSON.stringify([room.localParticipant.identity,room.name])}
        owner={room.localParticipant.identity} program={room.name} live={live} blocked={scene==='media'||loadingMedia}
        select={file=>{void loadMedia(file,true);}}/>}
      {studio && mediaPilot && panel === 'Multimédia' && <section className="flex w-full min-w-0 flex-wrap gap-2 rounded border p-2">
        <strong>{uiText("Genéricos e conteúdos · piloto")}</strong>
        <select className={css} aria-label={uiText("Próxima cena")} value={nextScene} onChange={e=>setNextScene(e.target.value as ProgramScene)}>
          <option value="cameras">{uiText("Câmaras")}</option><option value="opening">{uiText("Genérico de abertura")}</option>
          <option value="closing">{uiText("Genérico de encerramento")}</option><option value="media">{uiText("Imagem ou vídeo")}</option>
        </select>
        <label className="w-full">Composição multimédia<select className={css} value={nextMediaLayout} onChange={e=>setNextMediaLayout(e.target.value as MediaLayout)}>
          <option value="split">Multimédia + câmara · adaptativo</option><option value="pip">Multimédia + câmara em janela</option><option value="full">Só multimédia</option>
        </select></label>
        {nextMediaLayout!=='full'&&<label className="w-full">Câmara no programa<select className={css} value={nextMediaCamera} onChange={e=>setNextMediaCamera(e.target.value)}>
          <option value="">Orador automático</option>
          {nextMediaCamera&&!options.some(o=>o.key===nextMediaCamera&&!o.screen)&&<option value={nextMediaCamera}>Câmara indisponível</option>}
          {options.filter(o=>!o.screen).map(o=><option key={o.key} value={o.key}>{o.label}</option>)}
        </select></label>}
        <p>16:9: lado a lado. 9:16: conteúdo em cima e câmara em baixo. Sem câmara disponível, mantém o conteúdo.</p>
        {asset&&<div className="w-full min-w-0">
          <p className="break-all">{mediaName} · {scene==='media'?uiText("No programa"):uiText("Pré-visualização local")}</p>
          {asset.kind==='image'?<img src={asset.url} alt="Conteúdo preparado" className="max-h-40 max-w-full object-contain"/>:<video key={assetId} src={asset.url} controls muted playsInline preload="metadata" className="max-h-40 max-w-full"/>}
        </div>}
        {scene==='media'?<p>{uiText("Volta às câmaras para trocar ou remover o ficheiro. A gravação continua.")}</p>
          :loadingMedia?<>
            <p role="status">{uiText("A carregar ficheiro…")}</p>
            <button type="button" className="min-h-11 rounded-lg border px-3" onClick={()=>{
              invalidateLoad();setLoadingMedia(false);setMediaStatus(uiText("Carregamento cancelado."));
            }}>{uiText("Cancelar carregamento")}</button>
          </>:<StudioFilePicker key={JSON.stringify([room?.name,room?.localParticipant.identity,assetId])} prepared={!!asset} choose={file=>void loadMedia(file,true)} remove={removePreview}/>}
        {mediaStatus&&<span className="w-full" role="status">{mediaStatus}</span>}
        {!live&&asset&&<p>{uiText("Inicia uma gravação de áudio e vídeo para inserir este ficheiro no programa.")}</p>}
        <p>JPEG, PNG, WebP, MP4 ou WebM · até 50 MB. PDF e PowerPoint ainda não suportados.</p>
        <button type="button" className={css} disabled={!live||loadingMedia||(nextScene==='media'&&!asset)} onClick={()=>void applyScene()}>{uiText("Aplicar cena ao programa")}</button>
        {live&&(scene!=='cameras'||nextScene!=='cameras')&&<button type="button" className={css+' min-h-11 border px-3'} onClick={()=>{sceneVersion.current++;if(asset?.element instanceof HTMLVideoElement)asset.element.pause();setScene('cameras');setNextScene('cameras');}}>{uiText("Voltar às câmaras")}</button>}
        {asset?.kind==='video'&&<div className="w-full space-y-2"><label><input type="checkbox" checked={mediaSound} onChange={e=>setMediaSound(e.target.checked)}/> Incluir som original do vídeo na gravação</label>
        {mediaSound&&<label className="block">Volume do vídeo · {Math.round(mediaVolume*100)}%<input type="range" min="0" max="1" step=".05" value={mediaVolume} onChange={e=>setMediaVolume(Number(e.target.value))}/></label>}</div>}
        <p>O conteúdo e o som do vídeo são inseridos apenas na gravação local, não são transmitidos aos restantes participantes. O áudio da conversa continua a ser gravado.</p>
      </section>}
      {live && studio && pending && <>
        <button type="button" className="min-h-11 rounded-lg bg-background px-3 text-foreground"
          onClick={() => { set({...pending, portrait:settings.portrait}); setPending(null); }}>{uiText("Aplicar ao programa")}</button>
        <button type="button" className="min-h-11 rounded-lg border px-3"
          onClick={() => setPending(null)}>{uiText("Cancelar alteração")}</button>
      </>}
      {live && <div className="flex w-full flex-wrap justify-center gap-2">
        {studio && <div className="min-w-0 text-center">
          <p>{uiText("Próxima composição")}</p>
          <canvas ref={nextPreview} aria-label={uiText("Próxima composição")}
            width={settings.portrait?108:192} height={settings.portrait?192:108}
            className="mx-auto max-w-full rounded border border-amber-400"/>
        </div>}
        <div className="min-w-0 text-center">
          {studio && <p>{uiText("Imagem actual do programa")}</p>}
          <canvas ref={preview} aria-label={uiText("Imagem actual da gravação")}
            width={settings.portrait?(studio?108:54):(studio?192:96)}
            height={settings.portrait?(studio?192:96):(studio?108:54)} className="mx-auto max-w-full rounded"/>
        </div>
      </div>}
    </>;
  }
  const desk:HostDesk={
    mixer,
    state:{scene,asset:assetId,kind:asset?.kind??'none',video:live,loading:loadingMedia,
      sound:mediaSound,volume:mediaVolume,playing:asset?.element instanceof HTMLVideoElement&&!asset.element.paused,portrait:settings.portrait},
    monitor,
    load:(file,valid)=>loadMedia(file,true,valid),
    async apply(cmd,valid){
      if(!studio||!valid())return false;
      if(cmd.kind==='graphics'){
        const next=cmd.value?{...cmd.value,badge:graphics.badge}:emptyGraphics;
        setGraphics(next);
        if(cmd.value)setGraphicsDraft(next);
        return true;
      }
      if(cmd.kind==='scene'){
        if(cmd.scene==='media'&&(!asset||cmd.asset!==assetId))return false;
        if(cmd.camera&&![...tracks.values()].some(s=>!s.screen&&s.key===cmd.camera))return false;
        const ok=await applyScene(cmd.scene,cmd.layout,cmd.camera,valid,cmd.fade);
        if(ok){setNextScene(cmd.scene);setNextMediaLayout(cmd.layout);setNextMediaCamera(cmd.camera);}
        return ok;
      }
      if(!asset||assetId!==cmd.asset||!(asset.element instanceof HTMLVideoElement))return false;
      if(cmd.kind==='audio'){setMediaSound(cmd.on);setMediaVolume(cmd.volume);return true;}
      if(!live||scene!=='media')return false;
      const video=asset.element;
      if(cmd.command==='pause'){video.pause();return true;}
      if(cmd.command==='restart')video.currentTime=0;
      const version=++sceneVersion.current;
      try{await video.play();}catch{return false;}
      if(version!==sceneVersion.current)return false;
      if(!valid()){video.pause();return false;}
      return true;
    }
  };
  return { desk, composition, controls, programMonitor, studio, settings, speaker, sources:[...tracks.values()],
    applyRemote: (shot: Pick<Settings,'shot'|'focus'|'solo'>) => {
      if(!studio)return;
      ++sceneVersion.current;
      if(assetRef.current?.element instanceof HTMLVideoElement)assetRef.current.element.pause();
      setScene('cameras');setNextScene('cameras');
      set(s => ({...s,...shot})); setPending(null);
    } };
}
