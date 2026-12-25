import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { nativeApi, wantsNativePush } from './client';
import { supabase } from '@/integrations/supabase/client';
export type CallKitEvent = { kind: 'answer' | 'end'; callId: string } | {kind:'mute';callId:string;muted:boolean};
export type CallKitSnapshot = { nativeVoice?: string; enabled: boolean; token: string; ringing: string[]; events: CallKitEvent[] };
type Bridge = {
 voiceSession(arg:{user?:string;access?:string;expires?:number}):Promise<void>;
 start(): Promise<void>; stop(): Promise<void>; snapshot(): Promise<CallKitSnapshot>;
 resolveAnswer(arg: {callId:string;allowed:boolean}):Promise<{accepted:boolean}>;
 finish(arg:{callId:string;failed?:boolean}):Promise<void>;
 addListener(name:'changed',callback:()=>void):Promise<PluginListenerHandle>;
};
export const callKitSupported = () => Capacitor.getPlatform()==='ios' && Capacitor.isPluginAvailable('KosololaCallKit');
// Lazy bridge construction so existing web/YAMILOOK clients and mocks are unaffected.
let bridge: Bridge | undefined;
export const callKitBridge = () => bridge ??= registerPlugin<Bridge>('KosololaCallKit');
const ownerKey=import.meta.env.VITE_KOSOLOLA_IOS==='true'?'kosolola-callkit-owner':'yamilook-callkit-owner';
export const wantsCallKit=(userId:string)=>localStorage.getItem(ownerKey)===userId;
export async function setCallKitToken(userId:string,token:string|null) {
 const {data}=await supabase.auth.getSession();
 if(data.session?.user.id!==userId) throw new Error('Sessão alterada.');
 await nativeApi({action:'voip-token',expectedUserId:userId,token},data.session.access_token);
}
export async function syncVoiceSession(userId:string) {
 if(import.meta.env.VITE_KOSOLOLA_IOS!=='true'||!wantsCallKit(userId)||!wantsNativePush(userId))return;
 const {data:{session}}=await supabase.auth.getSession();
 if(!session||session.user.id!==userId||!wantsCallKit(userId)||!wantsNativePush(userId))return;
 await callKitBridge().voiceSession({user:userId,access:session.access_token,expires:session.expires_at});
}
export async function enableCallKit(userId:string) {
 if(!callKitSupported()||!wantsNativePush(userId)) throw new Error('Activa primeiro os alertas iOS.');
 localStorage.setItem(ownerKey,userId);
 try {await callKitBridge().start();await syncVoiceSession(userId);} catch(e){await disableCallKitLocal();throw e;}
}
export async function disableCallKitLocal() {
 localStorage.removeItem(ownerKey);
 if(callKitSupported()) await callKitBridge().stop();
}
export async function disableCallKit(userId:string) {
 await disableCallKitLocal();
 await setCallKitToken(userId,null);
}
export const safeCallId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
