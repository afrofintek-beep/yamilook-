import { EmojiInput } from '@/components/chat/EmojiTextField';
import { uiText, useUiLocale, uiLocale } from '@/i18n/ui-copy';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Track, Participant, ConnectionState } from 'livekit-client';
import { ArrowLeft, Camera, Mic, PhoneOff, Volume2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { scheduledAction, type ScheduledCall, type Invitee } from './api';
import { ScheduleCallSheet } from '@/components/calls/ScheduleCallSheet';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { VideoTrack } from '@/components/live/VideoTrack';
import { AudioTrack } from '@/components/live/AudioTrack';
import { EmptyStateBack } from '@/components/common/EmptyStateBack';
import { requestScheduledVideo, useScheduledVideo } from './useScheduledVideo';

function ParticipantTile({participant,local}:{participant:Participant;local:boolean}) {
  useUiLocale();
  const camera=participant.getTrackPublication(Track.Source.Camera);
  const microphone=participant.getTrackPublication(Track.Source.Microphone);
  return <div className="relative aspect-video overflow-hidden rounded-xl bg-black border border-border">
    {camera?.track && !camera.isMuted ? <VideoTrack track={camera.track} muted className="w-full h-full object-contain" /> : <div className="h-full grid place-items-center text-muted-foreground">{uiText("Câmara desligada")}</div>}
    {!local && microphone?.track && !microphone.isMuted && <AudioTrack track={microphone.track} />}
    <div className="absolute bottom-1 left-2 right-2 flex justify-between gap-2 text-xs text-white bg-black/60 rounded px-2 py-1">
      <span className="truncate">{participant.name || uiText("Participante")}{local?uiText(" (tu)"):''}</span><span>{microphone?.isMuted===false?uiText("Microfone ligado"):uiText("Sem microfone")}</span>
    </div>
  </div>;
}
export default function ScheduledCallRoom() {
  useUiLocale();
  const {sessionId}=useParams<{sessionId:string}>();
  const navigate=useNavigate();const {user}=useAuth();
  const video=useScheduledVideo(sessionId);
  const [camera,setCamera]=useState(false);const [microphone,setMicrophone]=useState(false);
  const [saving,setSaving]=useState(false);
  const reply=async(status:string)=>{
    if(!session || saving)return;
    setSaving(true);
    setEndError('');
    try {
      await scheduledAction('rsvp',session.id,{status});
      if(status==='declined' && video.loading)video.leave();
      const result=await refetch();
      if(result.error || result.data?.invitees.find(i=>i.user_id===user?.id)?.rsvp_status!==status)
        setEndError('Não foi possível confirmar a resposta. Tenta novamente.');
    } catch(e) {
      setEndError(e instanceof Error?e.message:'Não foi possível responder.');
    } finally { setSaving(false); }
  };
  const [editing,setEditing]=useState(false);
  const [text,setText]=useState('');const [ending,setEnding]=useState(false);const [endError,setEndError]=useState('');
  const {data:session,isLoading,error,refetch,dataUpdatedAt}=useQuery({
    queryKey:['scheduled-detail',sessionId,user?.id],enabled:!!sessionId,refetchInterval:5000,
    queryFn:()=>scheduledAction<ScheduledCall & {invitees:Invitee[]}>('detail',sessionId!),
  });
  const invite=session?.invitees.find(i=>i.user_id===user?.id);
  const isHost=!!user && session?.organizer_id===user.id;
  const opensAt=new Date(new Date(session?.scheduled_at || '').getTime()-15*60*1000);
  const tooEarly=isHost && session?.status==='scheduled' && opensAt.getTime()>Math.max(Date.now(),dataUpdatedAt);
  const closed=!!session && (['completed','cancelled'].includes(session.status)||new Date(session.scheduled_at).getTime()+session.duration_minutes*60000<Math.max(Date.now(),dataUpdatedAt));
  useEffect(()=>{if(closed)video.leave();},[closed,video.leave]);
  const exit=()=>{video.leave();navigate('/calls',{replace:true});};
  const end=async()=>{
    if(!sessionId||ending)return;setEnding(true);setEndError('');
    try{await requestScheduledVideo(sessionId,'end');video.leave();await refetch();}
    catch(e){setEndError(e instanceof Error?e.message:'Não foi possível encerrar.');}
    finally{setEnding(false);}
  };
  if(isLoading)return <div className="h-screen-safe bg-background grid place-items-center">{uiText("A carregar sessão…")}</div>;
  if(error)return <EmptyStateBack message="Não foi possível carregar a sessão." fallbackRoute="/calls" />;
  if(!session)return <EmptyStateBack message="Sessão não encontrada." fallbackRoute="/calls" />;
  return <main className="fixed inset-0 h-screen-safe overflow-hidden flex flex-col bg-background">
    <header className="shrink-0 safe-top border-b border-border bg-background"><div className="h-14 px-3 flex items-center gap-2">
      <Button variant="ghost" size="icon" aria-label={uiText("Sair da sala")} onClick={exit}><ArrowLeft /></Button>
      <h1 className="min-w-0 flex-1 truncate font-semibold">{session.title}</h1>
      <span className="text-xs shrink-0">{closed?uiText("Encerrada"):video.connection===ConnectionState.Connected?uiText("Ligado"):video.connection===ConnectionState.Reconnecting?uiText("A religar…"):uiText("Chamada agendada")}</span>
    </div></header>
    <section className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
      {(video.error||endError) && <p role="alert" className="rounded-xl border border-destructive p-3 text-sm">{endError||video.error}{video.error.includes('Inicia sessão novamente') && <Button className="mt-3 block" onClick={async()=>{video.leave();await supabase.auth.signOut({scope:'local'});navigate('/login');}}>{uiText("Entrar novamente")}</Button>}</p>}
      {closed ? <div className="space-y-3"><p>{uiText("A sessão foi encerrada.")}</p><Button onClick={exit}>{uiText("Voltar às chamadas")}</Button></div> : !video.room ? <div className="max-w-lg mx-auto space-y-5">
        <h2 className="text-lg font-semibold">{isHost?uiText("Iniciar chamada"):uiText("Entrar na chamada")}</h2>
        <p className="text-sm text-muted-foreground">{isHost?(tooEarly?uiText("Esta sala abre em {{value1}}. Podes entrar 15 minutos antes da hora marcada.", { value1: (opensAt.toLocaleString(uiLocale(),{dateStyle:'short',timeStyle:'short'})) ?? "" }):uiText("Podes abrir a sala 15 minutos antes da hora marcada.")):uiText("A entrada está disponível após o organizador iniciar a sessão, para quem tem um convite.")}</p>
        {session.call_type==='video' ? (
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5" disabled={video.loading} checked={camera} onChange={e=>setCamera(e.target.checked)} />
            {uiText("Entrar com câmara")}
          </label>
        ) : <p className="text-sm">{uiText("Chamada apenas de voz. A câmara não está disponível.")}</p>}
        <label className="flex items-center gap-3"><input type="checkbox" checked={microphone} onChange={e=>setMicrophone(e.target.checked)} />{uiText("Entrar com microfone")}</label>
        <Button className="w-full" disabled={video.loading||tooEarly||saving||invite?.rsvp_status==='declined'} onClick={()=>void video.join(isHost,session.call_type==='video'&&camera,microphone)}>{video.loading?(video.waiting||uiText("A ligar…")):isHost?uiText("Iniciar / entrar"):uiText("Entrar na sala")}</Button>
        {video.loading && <div role="status" className="space-y-3">
          <p>{video.waiting || uiText("A estabelecer ligação à sala…")}</p>
          <Button variant="outline" onClick={video.leave}>{uiText("Cancelar entrada")}</Button>
        </div>}
      </div> : <>
        {video.audioBlocked && <Button className="w-full" onClick={()=>void video.room?.startAudio()}><Volume2 className="mr-2 h-4 w-4" />{uiText("Ativar som")}</Button>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{video.participants.map(p=><ParticipantTile key={p.identity} participant={p} local={p===video.room?.localParticipant} />)}</div>
        <p className="text-sm text-muted-foreground">{uiText("{{value1}} participante(s) ligado(s)", { value1: (video.participants.length) ?? "" })}</p>
        <section aria-label={uiText("Chat da sessão")} className="border border-border rounded-xl p-3 space-y-3">
          <h2 className="font-semibold">{uiText("Chat da sessão")}</h2><p className="text-xs text-muted-foreground">{uiText("Mensagens disponíveis apenas durante esta ligação.")}</p>
          <div role="log" aria-live="polite" className="max-h-64 overflow-y-auto space-y-2">{video.messages.map(m=><p key={m.id} className="text-sm break-words"><strong>{m.name}: </strong>{m.text}</p>)}</div>
          <form className="flex gap-2" onSubmit={async e=>{e.preventDefault();if(await video.send(text))setText('');}}>
            <EmojiInput wrapperClassName="flex-1" aria-label={uiText("Mensagem")} maxLength={1000} value={text} onValueChange={setText} className="min-w-0 bg-muted rounded-lg px-3 py-2" /><Button type="submit" disabled={!text.trim()}>{uiText("Enviar")}</Button>
          </form>
        </section>
      </>}
      {isHost && session.invitees.length>0 && <section className="space-y-2"><h2>{uiText("Convidados")}</h2>{session.invitees.map(i=><div key={i.user_id} className="flex items-center justify-between gap-2 border rounded p-2"><span>{i.display_name || uiText("Participante")} · {({accepted:'Aceitou',declined:'Recusou',maybe:'Talvez',pending:'Pendente'} as Record<string,string>)[i.rsvp_status]}</span>{i.waiting&&<Button onClick={async()=>{try{await scheduledAction('admit',session.id,{user_id:i.user_id});await refetch();}catch{setEndError('Não foi possível admitir. Tenta novamente.');}}}>{uiText("Admitir")}</Button>}</div>)}</section>}
      {!isHost && invite && !closed && session.status==='scheduled' && <section className="space-y-2">
        <p role="status" className="text-sm">{saving ? uiText("A guardar…") :
          invite.rsvp_status==='accepted' ? uiText("Convite aceite.") :
          invite.rsvp_status==='maybe' ? uiText("Respondeste «Talvez».") :
          invite.rsvp_status==='declined' ? uiText("Convite recusado. Altera a resposta para entrar.") :
          uiText("Responde ao convite.")}</p>
        <div className="flex flex-wrap gap-2">
          {['accepted','maybe','declined'].map((status,i)=>{
            const selected=invite.rsvp_status===status;
            return <Button key={status} type="button" className="min-h-11" disabled={saving}
              aria-pressed={selected} variant={selected?'default':'outline'}
              onClick={()=>void reply(status)}>
              {selected && '✓ '}{[uiText("Aceitar"),uiText("Talvez"),uiText("Recusar")][i]}
            </Button>;
          })}
        </div>
      </section>}
      {isHost&&session.status==='scheduled'&&<Button onClick={()=>setEditing(true)}>{uiText("Editar agendamento")}</Button>}
      <ScheduleCallSheet open={editing} onOpenChange={setEditing} existingCall={session}/>
    </section>
    {(!closed || !!endError) && <footer className="shrink-0 border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex flex-wrap justify-center gap-2">
      {video.room && <>{session.call_type==='video' && <Button variant="outline" aria-pressed={video.room.localParticipant.isCameraEnabled} onClick={()=>void video.toggle('camera')}><Camera className="h-4 w-4 mr-2" />{uiText("Câmara")}</Button>}<Button variant="outline" aria-pressed={video.room.localParticipant.isMicrophoneEnabled} onClick={()=>void video.toggle('microphone')}><Mic className="h-4 w-4 mr-2" />{uiText("Microfone")}</Button><Button variant="outline" onClick={video.leave}><PhoneOff className="h-4 w-4 mr-2" />{uiText("Desligar")}</Button></>}
      {isHost&&(session.status==='started'||!!endError)&&<Button variant="destructive" disabled={ending} onClick={()=>void end()}>{ending?uiText("A encerrar…"):uiText("Encerrar para todos")}</Button>}
    </footer>}
  </main>;
}
