import { useState } from 'react';
import { PushNotifications as push } from '@capacitor/push-notifications';
import { supabase } from '@/integrations/supabase/client';

export function PreviewPushCheck({owner}:{owner:string}) {
 const [state,setState]=useState('');
 async function check(){
   if(state==='…') return;
   setState('…');
   const clean:Array<()=>Promise<void>>=[];
   let timeout:number|undefined;
   try {
     if((await push.requestPermissions()).receive!=='granted'){setState('Sem permissão');return;}
     let ok!:(t:string)=>void, fail!:()=>void;
     const token=new Promise<string>((resolve,reject)=>{ok=resolve;fail=()=>reject(new Error('FCM'));});
     void token.catch(()=>undefined);
     const success=await push.addListener('registration',v=>ok(v.value));
     clean.push(()=>success.remove());
     const failure=await push.addListener('registrationError',fail);
     clean.push(()=>failure.remove());
     timeout=window.setTimeout(fail,15000);
     void push.register().catch(fail);
     const value=await token;
     const {data,error}=await supabase.functions.invoke('kosolola-preview-register',{
       body:{app:'com.kosolola.app.preview',owner,token:value,action:'register'},signal:AbortSignal.timeout(20000)
     });
     setState(!error && data?.registered?'Registo validado. Entrega por testar.':'O servidor não confirmou o registo.');
   } catch {setState('Registo FCM por confirmar.');}
   finally {window.clearTimeout(timeout);await Promise.allSettled(clean.map(f=>f()));}
 }
 return <button type="button" disabled={state==='…'} onClick={check}>Testar registo Android (FCM) <span aria-live="polite">{state}</span></button>;
}
