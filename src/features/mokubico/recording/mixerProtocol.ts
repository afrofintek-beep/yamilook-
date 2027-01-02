import type { Room } from 'livekit-client';
import {z} from 'zod';
import { master, media, voice } from '@/lib/studio-mixer';
import type { HostDesk } from './productionProtocol';

export const mixTopic='mokubico.studio.mixer.v1';
const key=z.string().min(1).max(130);
const seq=z.number().int().safe().nonnegative();
const row=z.object({
  id:key,volume:z.number().int().min(0).max(150),muted:z.boolean(),
  level:z.number().int().min(-60).max(12),signal:z.boolean()
}).strict();
export const mixState=z.object({
  epoch:seq,phase:z.enum(['ready','recording','paused']),asset:z.string().max(80),
  channels:z.array(row).max(100)
}).strict();
const change=z.object({
  epoch:seq,id:key,asset:z.string().max(80),
  patch:z.union([z.object({volume:row.shape.volume}).strict(),z.object({muted:z.boolean()}).strict()])
}).strict();
const envelope={token:z.string().min(1).max(80),seq};
const request=z.discriminatedUnion('type',[
  z.object({...envelope,type:z.literal('watch')}).strict(),
  z.object({...envelope,type:z.literal('adjust'),change}).strict()
]);
export const response=z.object({...envelope,type:z.literal('levels'),state:mixState,ok:z.boolean()}).strict();
export type MixState=z.infer<typeof mixState>;
export type Change=z.infer<typeof change>;
export type Channel=z.infer<typeof row>;
export type Patch=Change['patch'];
export function readRequest(msg:unknown,token:string,seen:number){
  const m=request.safeParse(msg);
  return m.success&&m.data.token===token&&m.data.seq>seen?m.data:null;
}

export function people(room:Room){return [room.localParticipant,...room.remoteParticipants.values()].filter(p=>!!p.sid);}

export function snapshot(room:Room,desk:HostDesk):MixState|null{
  const mix=desk.mixer;
  if(!mix)return null;
  const {asset,kind,sound,scene,volume}=desk.state;
  const channels:Channel[]=[
    {id:master,...mix.get(master),level:mix.level(master),signal:mix.status==='recording'},
    {id:media,volume:Math.round(volume*100),muted:!sound,level:mix.level(media),signal:scene==='media'&&kind==='video'}
  ];
  for(const person of people(room)){
    const id=voice(person.sid);
    channels.push({id,...mix.get(id),level:mix.level(id),signal:!!person.isMicrophoneEnabled});
  }
  return {phase:mix.status,epoch:mix.epoch,asset:kind==='video'?asset:'',channels};
}

// Authoritative checks run at the recorder. No track/microphone permissions are modified.
export async function adjust(room:Room,desk:HostDesk,edit:Change,valid:()=>boolean){
  const mix=desk.mixer;
  if(!valid()||!mix||edit.epoch!==mix.epoch||!change.safeParse(edit).success)return false;
  const {id,patch}=edit;
  if(id===media){
    const state=desk.state;
    if(!edit.asset||state.kind!=='video'||state.asset!==edit.asset)return false;
    if('volume' in patch&&patch.volume>100)return false;
    return desk.apply({kind:'audio',asset:edit.asset,
      volume:'volume' in patch?patch.volume/100:state.volume,
      on:'muted' in patch?!patch.muted:state.sound},valid);
  }
  if(id!==master&&!people(room).some(p=>voice(p.sid)===id))return false;
  return mix.set(id,{...mix.get(id),...patch});
}
