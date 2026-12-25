import { useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { callKitBridge, callKitSupported, disableCallKitLocal, safeCallId, setCallKitToken, syncVoiceSession, wantsCallKit } from './callkit';
import { wantsNativePush } from './client';

type Incoming = {id:string;type:'voice'|'video';initiator_id:string};
type Props = {
 currentCallId:string|null;
 busy:boolean;
 onAnswer:(call:Incoming)=>Promise<boolean>;
 onDecline:(call:Incoming)=>Promise<void>;
 onEnd:()=>void;
 muted:boolean;
 onMute:()=>void;
 onRinging:(ids:string[])=>void;
 incomingId:string|null;
};
export function CallKitRuntime(props:Props) {
 if (!callKitSupported()) return null;
 return <NativeCallKitRuntime {...props}/>;
}

function NativeCallKitRuntime(props:Props) {
 const {user}=useAuth();
 const latest=useRef(props);latest.current=props;
 const accepted=useRef<string|null>(null);
 const registered=useRef<string|null>(null);
 const previousCurrent=useRef<string|null>(null);
 useEffect(()=>{
  if(!user || !callKitSupported()) return;
  const plugin=callKitBridge();
  let registrationRevision=0;
  let disposed=false, running=false;
  let handle:{remove:()=>Promise<void>}|undefined;
  registered.current=null;accepted.current=null;previousCurrent.current=null;
  async function lookup(id:string):Promise<Incoming|null>{
   if(!safeCallId(id)||!user)return null;
   const [call,member]=await Promise.all([
    supabase.from('calls').select('id,type,initiator_id,status,created_at,is_group_call').eq('id',id).maybeSingle(),
    supabase.from('call_participants').select('status').eq('call_id',id).eq('user_id',user.id).maybeSingle()
   ]);
   const c=call.data;
   if(!c||c.initiator_id===user.id||c.is_group_call||c.status!=='ringing'||member.data?.status!=='ringing'||Date.now()-Date.parse(c.created_at)>90000||!['voice','video'].includes(c.type)) return null;
   return {id:c.id,type:c.type as 'voice'|'video',initiator_id:c.initiator_id};
  }
  const tick=async()=>{
   if(disposed||running)return;
   running=true;
   const revision=registrationRevision;
   try{
    const state=await plugin.snapshot();
    if(disposed)return;
    if(!wantsCallKit(user.id)||!wantsNativePush(user.id)){
     if(state.enabled)await disableCallKitLocal();
     latest.current.onRinging([]);
     return;
    }
    if(!state.enabled)await plugin.start();
    const ids=state.ringing.filter(safeCallId);
    latest.current.onRinging(safeCallId(state.nativeVoice) ? [...ids,state.nativeVoice] : ids);
    for(const event of state.events){
     if(disposed || !safeCallId(event.callId))continue;
     const id=event.callId;
     if(event.kind==='answer'){
      const call=await lookup(id);
      if(disposed)break;
      if(!call||latest.current.busy||!wantsCallKit(user.id)||!wantsNativePush(user.id)){
       await plugin.resolveAnswer({callId:id,allowed:false});
       continue;
      }
      const {accepted:ok}=await plugin.resolveAnswer({callId:id,allowed:true});
      if(!ok)continue;
      accepted.current=id;
      // No payload-triggered auto-answer: only a validated native user action can join.
      const joined=await latest.current.onAnswer(call);
      if(!joined){accepted.current=null;await plugin.finish({callId:id,failed:true});continue;}
      // If transport did not connect, the CallKit UI must not pretend it succeeded.
      window.setTimeout(()=>{
       if(!disposed&&accepted.current===id&&latest.current.currentCallId!==id){
        accepted.current=null;void plugin.finish({callId:id,failed:true});
       }
      },12000);
     }else if(event.kind==='mute'){
      if(latest.current.currentCallId===id && latest.current.muted!==event.muted) latest.current.onMute();
     }else if(event.kind==='end'){
      if(latest.current.currentCallId===id){latest.current.onEnd();accepted.current=null;}
      else {const call=await lookup(id);if(call&&!disposed)await latest.current.onDecline(call);}
     }
    }
    for(const id of ids){
     if(accepted.current===id)continue;
     if(latest.current.currentCallId===id) await plugin.finish({callId:id});
     else if(!await lookup(id)) await plugin.finish({callId:id});
    }
    const current=latest.current.currentCallId;
    if(previousCurrent.current && previousCurrent.current!==current && accepted.current===previousCurrent.current){
     await plugin.finish({callId:previousCurrent.current});accepted.current=null;
    }
    previousCurrent.current=current;
    if(state.token!==registered.current){
     if(state.token && !/^[0-9a-f]{64,200}$/.test(state.token))return;
     await setCallKitToken(user.id,state.token||null);
     // If consent was withdrawn while the registration was in flight, clear it.
     if(!wantsCallKit(user.id)||!wantsNativePush(user.id)){await setCallKitToken(user.id,null).catch(()=>{});return;}
     if (!disposed && revision === registrationRevision) registered.current=state.token;
    }

   }catch { /* retry on the next visible wake; existing in-app calling stays available */ }
   finally {running=false;}
  };
  const sync=()=>{if(!disposed)void syncVoiceSession(user.id).catch(()=>{});};
  const auth=import.meta.env.VITE_KOSOLOLA_IOS==='true' ? supabase.auth.onAuthStateChange((event,session)=>{
   if(event==='SIGNED_OUT')void plugin.voiceSession({}).catch(()=>{});
   else if(session?.user.id===user.id)window.setTimeout(sync,0);
  }).data.subscription : undefined;
  sync();
  void plugin.addListener('changed',()=>void tick()).then(h=>{if(disposed)void h.remove();else handle=h;}).catch(()=>{});
  const resync=(event:Event)=>{
   if((event as CustomEvent).detail!==user.id)return;
   registrationRevision++;
   registered.current=null;
   void tick();
  };
  window.addEventListener('kosolola:push-registered',resync);
  const timer=window.setInterval(()=>void tick(),1200);
  void tick();
  return()=>{disposed=true;auth?.unsubscribe();window.removeEventListener('kosolola:push-registered',resync);window.clearInterval(timer);void handle?.remove();};
 },[user?.id]);
 return null;
}
