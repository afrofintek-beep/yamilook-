import { z } from 'zod';
import type { Room } from 'livekit-client';
import { validVisual } from './StudioMedia';
import type { Grant } from './remoteDirectorProtocol';

export const deskTopic='mokubico.studio.desk.v1';
export const mediaTopic='mokubico.studio.asset.v1';
const scene=z.enum(['cameras','opening','closing','media']);
const layout=z.enum(['split','pip','full']);
const label=z.string().max(80);
const graphic=z.object({
  title:label,subtitle:label,caption:label,sponsor:label,ticker:z.string().max(160),
  names:z.boolean(),clock:z.boolean(),recording:z.boolean(),
  scale:z.number().min(.2).max(.38).optional(),side:z.enum(['left','right']).optional()
}).strict();
const action=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('scene'),scene,layout,camera:z.string().max(200),asset:label,fade:z.boolean()}).strict(),
  z.object({kind:z.literal('graphics'),value:graphic.nullable()}).strict(),
  z.object({kind:z.literal('playback'),asset:label,command:z.enum(['play','pause','restart'])}).strict(),
  z.object({kind:z.literal('audio'),asset:label,on:z.boolean(),volume:z.number().min(0).max(1)}).strict()
]);
const envelope=z.object({type:z.literal('desk'),token:label,seq:z.number().int().positive().safe(),action}).strict();
export const stateSchema=z.object({
  scene,asset:label,kind:z.enum(['image','video','none']),video:z.boolean(),loading:z.boolean(),
  sound:z.boolean(),volume:z.number().min(0).max(1),playing:z.boolean(),portrait:z.boolean()
}).strict();
export type DeskState=z.infer<typeof stateSchema>;
export type Action=z.infer<typeof action>;
export type Titles=z.infer<typeof graphic>;
export type HostDesk={
  mixer?:import('@/lib/studio-mixer').StudioMixer;
  state:DeskState;
  load:(file:File,valid:()=>boolean)=>Promise<boolean>;
  apply:(command:Action,valid:()=>boolean)=>Promise<boolean>;
  monitor:{current:((canvas:HTMLCanvasElement)=>void)|null};
};

export function readAction(value:unknown,grant:Grant,peer:{identity:string;sid:string},cameras:ReadonlySet<string>) {
  if(peer.identity!==grant.peer||peer.sid!==grant.sid||grant.expires<=Date.now())return;
  const result=envelope.safeParse(value);
  if(!result.success||result.data.token!==grant.token||result.data.seq<=grant.seq)return;
  const cmd=result.data.action;
  if(cmd.kind==='scene'&&cmd.camera&&!cameras.has(cmd.camera))return;
  return result.data;
}

export async function sendVisual(room:Room,host:string,file:File,token:string,seq:number,valid:()=>boolean,progress:(n:number)=>void){
  if(!host||!validVisual(file)||!valid())throw new Error('invalid transfer');
  const writer=await room.localParticipant.streamBytes({topic:mediaTopic,destinationIdentities:[host],
    totalSize:file.size,mimeType:file.type,name:'studio',attributes:{token,seq:String(seq)}});
  try{
    for(let pos=0;pos<file.size;pos+=32768){
      const chunk=await file.slice(pos,pos+32768).arrayBuffer();
      if(!valid())throw new Error('cancelled');
      await writer.write(new Uint8Array(chunk));
      progress(Math.min(100,Math.floor(100*(pos+chunk.byteLength)/file.size)));
    }
  }finally{await writer.close();}
}

export async function readVisual(stream:AsyncIterable<Uint8Array>,size:number,type:string,valid:()=>boolean){
  if(!Number.isSafeInteger(size)||!validVisual({size,type})||!valid())return null;
  const data=new Uint8Array(size);
  let pos=0;
  for await(const bytes of stream){
    if(!valid()||!bytes.length||pos+bytes.length>size)return null;
    data.set(bytes,pos);
    pos+=bytes.length;
  }
  return pos===size&&valid()?new File([data.buffer],'Multimédia do realizador',{type}):null;
}
