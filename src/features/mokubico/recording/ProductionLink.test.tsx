// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {RoomEvent,type Room} from 'livekit-client';
import {RemoteDirector} from './RemoteDirector';
import {useDirector} from './Director';
import {deskTopic,mediaTopic} from './productionProtocol';

vi.mock('./StudioLibrary',()=>({StudioLibrary:()=>null}));
vi.mock('./StudioLiveRehearsal',()=>({StudioLiveRehearsal:()=>null}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
vi.mock('@tanstack/react-query',()=>({useQuery:()=>({data:['pc','phone']})}));
vi.mock('@/i18n/ui-copy',()=>({uiText:(text:string)=>text}));
vi.mock('./RemoteMonitor',()=>({RemoteMonitor:()=>null}));
afterEach(()=>{cleanup();vi.restoreAllMocks();});

function connection(){
  type Listener=(...args:any[])=>void;
  function end(identity:string){
    const handlers=new Map<string,Set<Listener>>();
    const localParticipant={identity,sid:'sid-'+identity,name:identity,trackPublications:new Map(),getTrackPublication:()=>undefined,publishData:vi.fn()};
    return {
      state:'connected',name:'test',localParticipant,remoteParticipants:new Map(),activeSpeakers:[],
      on(event:string,fn:Listener){if(!handlers.has(event))handlers.set(event,new Set());handlers.get(event)!.add(fn);},
      off(event:string,fn:Listener){handlers.get(event)?.delete(fn);},
      emit(event:string,...args:unknown[]){handlers.get(event)?.forEach(fn=>fn(...args));},
      registerByteStreamHandler:vi.fn(),unregisterByteStreamHandler:vi.fn()
    };
  }
  const pc=end('pc'),phone=end('phone');
  for(const [from,to] of [[pc,phone],[phone,pc]]){
    from.remoteParticipants.set(to.localParticipant.identity,to.localParticipant);
    from.localParticipant.publishData.mockImplementation(async(bytes:Uint8Array,opt:{topic:string;destinationIdentities:string[]})=>{
      expect(opt.destinationIdentities).toEqual([to.localParticipant.identity]);
      to.emit(RoomEvent.DataReceived,bytes,from.localParticipant,undefined,opt.topic);
    });
  }
  return {pc,phone};
}

it('nomination unlocks guest panels across switches, drives the host canvas and revocation closes them',async()=>{
  const {pc,phone}=connection();
  let host!:ReturnType<typeof useDirector>;
  function Device({room,panel}:{room:typeof pc;panel:string}){
    const sdk=room as unknown as Room;
    const d=useDirector(sdk,false,true,true);
    if(room===pc)host=d;
    return <RemoteDirector room={sdk} hostId="pc" panel={panel} enabled={room===pc}
      desk={d.desk} sources={d.sources} apply={d.applyRemote} settings={d.settings} speaker={d.speaker}/>;
  }
  const pair=(panel:string)=><><Device room={pc} panel="Bastidores"/><Device room={phone} panel={panel}/></>;
  const ui=render(pair('Multimédia'));
  expect(screen.queryByText('Aplicar cena ao programa')).toBeNull();
  fireEvent.change(screen.getByLabelText('Nomear realizador'),{target:{value:'phone'}});
  fireEvent.click(screen.getByRole('button',{name:'Nomear realizador'}));
  await screen.findByText('Aplicar cena ao programa',{}, {timeout:2500});
  expect(pc.registerByteStreamHandler).toHaveBeenCalledWith(mediaTopic,expect.any(Function));
  fireEvent.change(screen.getByLabelText('Próxima cena'),{target:{value:'opening'}});
  fireEvent.click(screen.getByText('Aplicar cena ao programa'));
  await waitFor(()=>expect(host.desk.state.scene).toBe('opening'));
  expect(host.desk.monitor.current).toBeNull();
  fireEvent.click(screen.getByLabelText(/Enviar ao realizador/));
  expect(host.desk.monitor.current).toBeTypeOf('function');
  ui.rerender(pair('Grafismos'));
  fireEvent.change(screen.getByLabelText('Título do programa'),{target:{value:'ATITUDE'}});
  const now=Date.now();
  vi.spyOn(Date,'now').mockReturnValue(now+500);
  fireEvent.click(screen.getByText('Aplicar grafismos'));
  await screen.findByText('Confirmado pelo anfitrião.');
  const ctx={canvas:{width:720,height:1280},drawImage:vi.fn(),fillRect:vi.fn(),fillText:vi.fn(),save:vi.fn(),restore:vi.fn()};
  fireEvent.click(screen.getByLabelText(/Enviar ao realizador/));
  host.composition.current.draw(ctx as unknown as CanvasRenderingContext2D,[]);
  expect(ctx.fillText.mock.calls.some(([text])=>text==='ATITUDE')).toBe(true);
  const packet=phone.localParticipant.publishData.mock.calls.find(([_,o])=>o.topic===deskTopic)![0];
  fireEvent.click(screen.getByText('Revogar'));
  expect(screen.queryByText('Aplicar grafismos')).toBeNull();
  expect(pc.unregisterByteStreamHandler).toHaveBeenCalledWith(mediaTopic);
  expect(host.desk.monitor.current).toBeNull();
  await act(async()=>{pc.emit(RoomEvent.DataReceived,packet,phone.localParticipant,undefined,deskTopic);});
  expect(host.desk.state.scene).toBe('opening');
  expect(host.settings.portrait).toBe(true);
});

it('uses the same host media control for the remote fader, mute and volume reset',async()=>{
  const {pc,phone}=connection();
  const apply=vi.fn().mockResolvedValue(true);
  function Device({room}:{room:typeof pc}){
    const sdk=room as unknown as Room;
    const d=useDirector(sdk,false,true,true);
    const host=room===pc;
    const desk=host?{...d.desk,apply,state:{...d.desk.state,kind:'video' as const,asset:'demo',sound:true}}:d.desk;
    return <RemoteDirector room={sdk} hostId="pc" panel={host?'Bastidores':'Mesa de mistura'} enabled={host}
      desk={desk} sources={d.sources} apply={d.applyRemote} settings={d.settings} speaker={d.speaker}/>;
  }
  render(<><Device room={pc}/><Device room={phone}/></>);
  fireEvent.change(screen.getByLabelText('Nomear realizador'),{target:{value:'phone'}});
  fireEvent.click(screen.getByRole('button',{name:'Nomear realizador'}));
  const slider=await screen.findByRole('slider',{name:'Volume · Multimédia'}, {timeout:2500});
  fireEvent.change(slider,{target:{value:'32'}});
  await waitFor(()=>expect(apply).toHaveBeenCalledWith({kind:'audio',asset:'demo',on:true,volume:.32},expect.any(Function)));
  fireEvent.click(screen.getByLabelText('Silenciar na mistura · Multimédia'));
  await waitFor(()=>expect(apply).toHaveBeenCalledWith({kind:'audio',asset:'demo',on:false,volume:.5},expect.any(Function)));
  fireEvent.click(screen.getByLabelText('Repor volume · Multimédia'));
  await waitFor(()=>expect(apply).toHaveBeenCalledWith({kind:'audio',asset:'demo',on:true,volume:.5},expect.any(Function)));
  fireEvent.click(screen.getByText('Revogar'));
  expect(screen.queryByRole('slider',{name:'Volume · Multimédia'})).toBeNull();
});
