import { expect, it, vi } from 'vitest';
import { readAction, readVisual, sendVisual, mediaTopic } from './productionProtocol';
import { emptyGraphics } from './studioGraphics';
import type { Room } from 'livekit-client';

const grant={peer:'phone',sid:'A',expires:Date.now()+60000,token:'test',seq:2};
const peer={identity:'phone',sid:'A'};
const cameras=new Set(['c:host']);
const scene={kind:'scene',scene:'media',layout:'split',camera:'c:host',asset:'1',fade:false};
const command={type:'desk',token:'test',seq:3,action:scene};
it('scopes commands to the assigned participant, session, expiry and monotonic sequence',()=>{
  expect(readAction(command,grant,peer,cameras)?.action).toEqual(scene);
  for(const changes of [{peer:'other'},{sid:'B'},{token:'stale'},{seq:3},{expires:Date.now()}]){
    expect(readAction(command,{...grant,...changes},peer,cameras)).toBeUndefined();
  }
});
it('rejects recording controls, invalid inputs, external resources and unavailable cameras',()=>{
  for(const action of [{kind:'stop'},{...scene,stop:true},{...scene,camera:'c:other'},{...scene,layout:'scripts'},
    {...scene,url:'https://example.org/'},{kind:'graphics',value:{...emptyGraphics,badge:'url'}},
    {kind:'graphics',value:{...emptyGraphics,ticker:'x'.repeat(161)}},{kind:'audio',asset:'1',on:true,volume:2}]){
    expect(readAction({...command,action},grant,peer,cameras)).toBeUndefined();
  }
});
it('receives only complete, bounded visuals and rechecks access between chunks',async()=>{
  async function* data(){yield new Uint8Array([1,2]);yield new Uint8Array([3]);}
  expect((await readVisual(data(),3,'video/mp4',()=>true))?.size).toBe(3);
  for(const size of [0,2,4,50*1024*1024+1]){
    expect(await readVisual(data(),size,'image/png',()=>true)).toBeNull();
  }
  expect(await readVisual(data(),3,'image/svg+xml',()=>true)).toBeNull();
  let checks=0;
  expect(await readVisual(data(),3,'image/jpeg',()=>++checks<3)).toBeNull();
});
it('sends only to the host, stops on revocation and always closes the stream',async()=>{
  const close=vi.fn(),write=vi.fn();
  const streamBytes=vi.fn(async()=>({write,close}));
  const room={localParticipant:{streamBytes}} as unknown as Room;
  const file={size:65536,type:'video/mp4',slice:()=>({arrayBuffer:async()=>new ArrayBuffer(32768)})} as unknown as File;
  await expect(sendVisual(room,'host',file,'test',3,()=>write.mock.calls.length===0,vi.fn())).rejects.toThrow();
  expect(streamBytes).toHaveBeenCalledWith(expect.objectContaining({destinationIdentities:['host'],topic:mediaTopic}));
  expect(write).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});
