import {it,expect,vi,afterEach} from 'vitest';
import type {Room} from 'livekit-client';
import {StudioMixer,decibels,master,voice,media} from '@/lib/studio-mixer';
import {CallRecordingInputs} from '@/lib/call-recording-inputs';
import {StudioMediaAudio} from '@/lib/studio-media-audio';
import {adjust,readRequest,snapshot,type Change} from './mixerProtocol';
import type {HostDesk} from './productionProtocol';

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
function setup(){
  const node=()=>({gain:{value:1},connect:vi.fn(),disconnect:vi.fn(),getFloatTimeDomainData:vi.fn((a:Float32Array)=>a.fill(.5))});
  const source=node(),destination=node(),mic=node(),remote=node();
  const createMediaStreamSource=vi.fn().mockReturnValueOnce(mic).mockReturnValue(remote);
  const context={createGain:node,createAnalyser:node,currentTime:2,createMediaStreamSource,createMediaElementSource:()=>source} as unknown as AudioContext;
  const mixer=new StudioMixer(id=>id===null?'host':'guest');
  const room={localParticipant:{sid:'host',isMicrophoneEnabled:true},
    remoteParticipants:new Map([['phone',{sid:'guest',isMicrophoneEnabled:false}]])} as unknown as Room;
  const state={asset:'clip',kind:'video',volume:.5,sound:false,scene:'media'} as HostDesk['state'];
  const apply=vi.fn().mockResolvedValue(true);
  const desk={mixer,state,apply} as unknown as HostDesk;
  const dest=destination as unknown as MediaStreamAudioDestinationNode;
  const connect=()=>mixer.connect(context,dest,['phone']);
  return {context,mixer,dest,mic,remote,source,room,desk,connect,apply,createMediaStreamSource};
}
it('assigns distinct participant inputs, keeps consent boundaries on refresh and preserves mute on track change',()=>{
  const {mixer,context,dest,mic,remote,connect,createMediaStreamSource}=setup();
  class Stream{
    constructor(public tracks:unknown[]){}
    getAudioTracks(){return this.tracks;}
    getVideoTracks(){return [];}
  }
  vi.stubGlobal('MediaStream',Stream);
  const stream=()=>new Stream([{readyState:'live',enabled:true,stop:vi.fn()}]) as unknown as MediaStream;
  const local=stream(),guest=stream(),other=stream();
  const graph=connect();
  const inputs=new CallRecordingInputs(context,dest,['phone'],graph.channel);
  inputs.sync(local,new Map([['phone',guest],['unexpected',other]]));
  expect(mic.connect).toHaveBeenCalledWith(graph.channel(null));
  expect(remote.connect).toHaveBeenCalledWith(graph.channel('phone'));
  expect(createMediaStreamSource).toHaveBeenCalledTimes(2);
  expect(()=>graph.channel('unexpected')).toThrow();
  mixer.set(voice('guest'),{muted:true,volume:70});
  inputs.sync(local,new Map([['phone',stream()]]));
  expect(graph.channel('phone').gain.value).toBe(0);
  expect(graph.channel(null).gain.value).toBe(1);
  expect(guest.getAudioTracks()[0].enabled).toBe(true);
  expect(mixer.level(voice('guest'))).toBe(-60);
  expect(mixer.level(master)).toBe(-6);
  graph.pause(true);expect(mixer.level(master)).toBe(-60);
  graph.pause(false);expect(mixer.level(master)).toBe(-6);
  inputs.dispose();graph.dispose();
  expect(guest.getAudioTracks()[0].stop).not.toHaveBeenCalled();
  expect(mixer.status).toBe('ready');
});
it('routes media through the master and preserves its volume on pause/resume',()=>{
  const {mixer,context,source,connect}=setup();
  const graph=connect();
  const mediaAudio=new StudioMediaAudio(context,graph.media);
  const element={muted:true} as HTMLVideoElement;
  mediaAudio.sync({element,volume:.35});
  const gain=source.connect.mock.calls[0][0];
  expect(gain.connect).toHaveBeenCalledWith(graph.media);
  const output=vi.mocked(graph.media.connect).mock.calls[1][0] as unknown as GainNode;
  mixer.set(master,{muted:false,volume:60});
  expect(output.gain.value).toBe(.6);
  expect(gain.gain.value).toBe(.35);
  expect(graph.channel(null).gain.value).toBe(1);
  mediaAudio.sync(null);expect(element.muted).toBe(true);
  mediaAudio.sync({element,volume:.35});
  expect(source.connect.mock.calls.at(-1)![0].gain.value).toBe(.35);
  mediaAudio.dispose();graph.dispose();
});
it('rejects replay, wrong lease, privilege escalation and unsupported patches',()=>{
  const packet={type:'adjust',token:'ok',seq:1,change:{id:master,asset:'',epoch:0,patch:{volume:50}}};
  expect(readRequest(packet,'ok',0)).toBeTruthy();
  expect(readRequest(packet,'ok',1)).toBeNull();
  expect(readRequest(packet,'expired',0)).toBeNull();
  for(const patch of [{volume:200},{volume:-1},{volume:NaN},{muted:true,volume:15},{stop:true},{microphoneEnabled:true}]){
    expect(readRequest({...packet,change:{...packet.change,patch}},'ok',0)).toBeNull();
  }
});
it('changes only the addressed channel and enforces the current take, grant, source and media identity',async()=>{
  const {mixer,connect,desk,room,apply}=setup();
  const command:Change={epoch:0,id:voice('guest'),asset:'clip',patch:{volume:65}};
  const send=(patch:Partial<Change>={},allowed=true)=>adjust(room,desk,{...command,...patch},()=>allowed);
  expect(await send()).toBe(true);
  expect(await send({patch:{muted:true}})).toBe(true);
  expect(mixer.get(voice('guest'))).toEqual({volume:65,muted:true});
  expect(mixer.get(master).volume).toBe(100);
  expect(await send({id:voice('host')},false)).toBe(false);
  expect(await send({id:voice('missing')})).toBe(false);
  expect(await send({id:master,patch:{volume:101}})).toBe(false);
  expect(await send({id:media,asset:'old'})).toBe(false);
  expect(await send({id:media})).toBe(true);
  expect(apply).toHaveBeenCalledWith({kind:'audio',asset:'clip',volume:.65,on:false},expect.any(Function));
  expect(await send({id:media,patch:{muted:false}})).toBe(true);
  expect(apply).toHaveBeenLastCalledWith({kind:'audio',asset:'clip',volume:.5,on:true},expect.any(Function));
  const graph=connect();
  expect(await send()).toBe(false);
  const state=snapshot(room,desk)!;
  expect(state.channels.map(c=>c.id)).toEqual([master,media,voice('host'),voice('guest')]);
  expect(state.channels[3].signal).toBe(false);
  expect(await send({epoch:state.epoch,patch:{muted:false}})).toBe(true);
  expect(graph.channel('phone').gain.value).toBe(.65);
  graph.dispose();
  expect(await send({epoch:state.epoch})).toBe(false);
});
it('reports dBFS and overload without displaying invalid values',()=>{
  expect([0,.1,.5,1,2,NaN].map(decibels)).toEqual([-60,-20,-6,0,6,-60]);
});
