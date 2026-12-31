import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoomEvent, Track, type Room } from 'livekit-client';
import { archiveKey, listClips, removeClip } from '@/features/mokubico/recording/archive';
import { MyClips } from '@/features/mokubico/recording/MyClips';
import AcademiaLiveRoom from './AcademiaLiveRoom';

const state = vi.hoisted(() => ({
  user: 'mentor', room: null as Room | null, status: 'live', leave: vi.fn(), invoke: vi.fn(),
  recorder: { start: vi.fn(() => true), pause: vi.fn(() => true), update: vi.fn(() => true),
    stop: vi.fn(async () => new Blob(['test'], {type:'audio/webm'})) },
}));
vi.mock('@/hooks/useAuth', () => ({useAuth: () => ({user:{id:state.user}})}));
vi.mock('@/hooks/useCallRecorder', () => ({useCallRecorder: () => state.recorder}));
vi.mock('@/lib/audio-context', () => ({unlockCallAudio: vi.fn()}));
vi.mock('@/integrations/supabase/client', () => ({supabase:{functions:{invoke:state.invoke}}}));
vi.mock('@tanstack/react-query', () => ({useQuery: () => ({data:{
  id:'lesson', title:'Aula de teste', mentor_id:'mentor', status:state.status,
}})}));
vi.mock('../hooks/useAcademiaVideo', () => ({useAcademiaVideo: () => ({
  room:state.room, participants:[state.room!.localParticipant,...state.room!.remoteParticipants.values()],
  connection:'connected', error:'', messages:[], leave:state.leave,
})}));
vi.mock('@/components/live/VideoTrack', () => ({VideoTrack: ({track}:{track:{id:string}}) => <p>{track.id}</p>}));

const key = archiveKey('mentor','ACADEMIA');
const aiTopic = 'mokubico.record.ai.v1';
const draw = () => render(<MemoryRouter initialEntries={['/academia/live/lesson']}>
  <Routes><Route path="/academia/live/:sessionId" element={<AcademiaLiveRoom/>}/></Routes>
</MemoryRouter>);
function setup(local = 'mentor', sharing = false, name = 'academia-lesson') {
  const handlers = new Map<string, (...args:unknown[]) => void>();
  const publishData = vi.fn().mockResolvedValue(undefined);
  const share = vi.fn().mockResolvedValue(undefined);
  const people = ['mentor','student'].map(identity => ({
    identity, sid:identity, publishData, setScreenShareEnabled:share,
    isScreenShareEnabled:sharing, getTrackPublication:(source:Track.Source) =>
      source === Track.Source.ScreenShare && sharing ? {track:{id:'screen-' + identity}} : undefined,
    trackPublications:new Map([['mic',{source:Track.Source.Microphone,
      track:{mediaStreamTrack:{kind:'audio',readyState:'live'}}}]]),
  }));
  const peer = people.find(p=>p.identity !== local)!;
  state.user = local;
  state.room = { name,state:'connected',localParticipant:people.find(p=>p.identity===local),
    remoteParticipants:new Map([[peer.identity,peer]]),
    on:(event:string,cb:(...args:unknown[])=>void)=>handlers.set(event,cb),
    off:(event:string)=>handlers.delete(event),
  } as unknown as Room;
  const receive = (action:string,id:string,topic=aiTopic) => act(() => {
    handlers.get(RoomEvent.DataReceived)?.(new TextEncoder().encode(JSON.stringify({action,id,mode:'audio'})),peer,0,topic);
  });
  return {publishData,share,receive,handlers};
}
beforeEach(() => {
  vi.clearAllMocks();
  state.status='live';
  state.invoke.mockImplementation(async (_fn, {body}) => {
    const action = body.get('action');
    return {data:{text:action==='ready-academia'?'ready':action==='minutes'?'Minuta da aula':'ok'}};
  });
  vi.stubGlobal('MediaRecorder',class {});
  vi.stubGlobal('MediaStream',class { getAudioTracks() { return [{}]; } });
  vi.stubGlobal('URL',class extends URL { static createObjectURL=()=> 'blob:local'; static revokeObjectURL=vi.fn(); });
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getDisplayMedia:vi.fn()}});
});
afterEach(async () => {
  cleanup();
  for (const clip of (await listClips(key)).clips) await removeClip(key,clip);
  Reflect.deleteProperty(navigator,'mediaDevices');
  vi.unstubAllGlobals();
});

it('records with explicit AI consent, keeps the class separate and requires review before download', async () => {
  const {publishData,receive} = setup();
  const view = draw();
  fireEvent.click(await screen.findByLabelText('Pedir transcrição e acta por IA'));
  expect(state.invoke.mock.calls[0][1].body.get('room')).toBe('academia-lesson');
  fireEvent.click(screen.getByText('Gravar'));
  const [data,options] = publishData.mock.calls[0];
  expect(options.topic).toBe(aiTopic);
  const id = JSON.parse(new TextDecoder().decode(data)).id;
  receive('yes',id,'mokubico.record.v1');
  expect(state.recorder.start).not.toHaveBeenCalled();
  receive('yes',id);
  expect(state.recorder.start).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Pausar'));
  fireEvent.click(screen.getByText('Retomar'));
  fireEvent.click(screen.getByText('Parar e guardar'));
  await waitFor(async () => expect((await listClips(key)).clips[0]?.grant?.room).toBe('academia-lesson'));
  expect((await listClips('mentor')).clips).toHaveLength(0);
  expect((await listClips(archiveKey('student','ACADEMIA'))).clips).toHaveLength(0);
  view.unmount();
  vi.stubGlobal('confirm',vi.fn(()=>true));
  vi.stubGlobal('OfflineAudioContext',class {
    decodeAudioData() { return {length:2,sampleRate:16000,numberOfChannels:1,getChannelData:()=>[0,1]}; }
  });
  render(<MyClips space="ACADEMIA"/>);
  fireEvent.click(screen.getByText('As minhas gravações'));
  const button = await screen.findByText('Transcrever áudio');
  expect(screen.getByText('Descarregar')).toHaveAttribute('download',expect.stringMatching(/^ACADEMIA-/));
  fireEvent.click(button);
  fireEvent.click(await screen.findByText('Gerar acta'));
  expect(await screen.findByDisplayValue('Minuta da aula')).toBeVisible();
  expect(screen.queryByText('Descarregar acta')).toBeNull();
  fireEvent.click(screen.getByText('Confirmar revisão e guardar'));
  expect(await screen.findByText('Descarregar acta')).toBeVisible();
  expect(state.invoke.mock.calls.map(c=>c[1].body.get('action'))).toEqual(['ready-academia','transcribe','minutes']);
  fireEvent.change(screen.getByDisplayValue('Minuta da aula'),{target:{value:'Acta editada'}});
  expect(screen.queryByText('Descarregar acta')).toBeNull();
});

it('shows only the mentor screen to learners and lets them decline or withdraw', async () => {
  const {receive,publishData} = setup('student',true);
  draw();
  expect(screen.getByText('screen-mentor')).toBeVisible();
  expect(screen.queryByText('screen-student')).toBeNull();
  expect(screen.queryByText('Gravar')).toBeNull();
  expect(screen.queryByText('Parar partilha')).toBeNull();
  receive('ask','one');
  fireEvent.click(screen.getByText('Recusar'));
  expect(state.invoke).not.toHaveBeenCalled();
  receive('ask','two');
  fireEvent.click(screen.getByText('Autorizar gravação e IA'));
  fireEvent.click(await screen.findByText('Retirar autorização'));
  expect(state.invoke.mock.calls.map(c=>c[1].body.get('action'))).toEqual(['allow','withdraw']);
  expect(publishData).toHaveBeenCalledTimes(3);
  expect(state.recorder.start).not.toHaveBeenCalled();
});

it('keeps local recording and silent screen sharing when the AI service is unavailable', async () => {
  state.invoke.mockRejectedValueOnce(new Error('unavailable'));
  const {share,publishData,receive} = setup();
  draw();
  await act(async()=>fireEvent.click(screen.getByText('Partilhar ecrã')));
  expect(share).toHaveBeenCalledWith(true,{audio:false});
  expect(screen.queryByLabelText('Pedir transcrição e acta por IA')).toBeNull();
  fireEvent.change(screen.getByLabelText('Tipo de gravação'),{target:{value:'audio'}});
  fireEvent.click(screen.getByText('Gravar'));
  const [data,options] = publishData.mock.calls[0];
  expect(options.topic).toBe('mokubico.record.v1');
  receive('yes',JSON.parse(new TextDecoder().decode(data)).id,options.topic);
  fireEvent.click(screen.getByText('Parar e guardar'));
  await waitFor(async()=>expect((await listClips(key)).clips).toHaveLength(1));
  expect((await listClips(key)).clips[0].grant).toBeUndefined();
});

it('offers full capture only during mentor screen sharing and stops on a new arrival', async () => {
  const {handlers,share,publishData} = setup('mentor',true);
  draw();
  await screen.findByLabelText('Pedir transcrição e acta por IA');
  fireEvent.change(screen.getByLabelText('Tipo de gravação'),{target:{value:'full'}});
  fireEvent.click(screen.getByText('Gravar'));
  expect(JSON.parse(new TextDecoder().decode(publishData.mock.calls[0][0])).mode).toBe('full');
  act(()=>handlers.get(RoomEvent.ParticipantConnected)?.());
  expect(screen.queryByText('Cancelar pedido')).toBeNull();
  await act(async()=>fireEvent.click(screen.getByText('Parar partilha')));
  expect(share).toHaveBeenCalledWith(false,{audio:false});
});
it('does not attach consent to a different room or account', () => {
  setup('mentor',false,'academia-other');
  const view=draw();
  expect(screen.queryByText('Gravar')).toBeNull();
  view.unmount();
  setup(); state.user='student'; draw();
  expect(state.leave).toHaveBeenCalled();
  expect(state.invoke).not.toHaveBeenCalled();
});

it('excludes learner screens and system sound from a class even on older clients', async () => {
  const {inputs} = await import('@/features/mokubico/recording/media');
  vi.stubGlobal('MediaStream',class {constructor(public tracks:unknown[]) {} getTracks(){return this.tracks;}});
  setup('mentor',true);
  const room = state.room!;
  for (const p of [room.localParticipant,...room.remoteParticipants.values()]) {
    for (const source of [Track.Source.ScreenShare, Track.Source.ScreenShareAudio]) {
      const publication = {source,track:{mediaStreamTrack:{readyState:'live',id:source}}};
      (p.trackPublications as Map<string,unknown>).set(source,publication);
    }
  }
  const {local,remote} = inputs(room,'full');
  expect(local.getTracks()).toHaveLength(2);
  expect(local.getTracks()[1].id).toBe(Track.Source.ScreenShare);
  expect(remote.get('student')!.getTracks()).toHaveLength(1);
  expect(inputs(room,'video').local.getTracks()).toHaveLength(1);
});
