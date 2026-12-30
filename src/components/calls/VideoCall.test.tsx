import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VideoCall } from './VideoCall';
const { controls, checkIsHost, callState } = vi.hoisted(() => ({
  callState: {
    callStatus: 'connected',
    connectionState: 'connected',
    isVideoEnabled: true,
    isCameraChanging: false,
    isScreenSharing: false,
    remoteScreenStreams: new Map<string, MediaStream>(),
    localStream: null as MediaStream | null,
  },
  controls: {toggleMute:vi.fn(),toggleVideo:vi.fn(),toggleScreenShare:vi.fn(),flipCamera:vi.fn(),setVirtualBackground:vi.fn(),raiseHand:vi.fn(),sendReaction:vi.fn(),endCall:vi.fn()},
  checkIsHost:vi.fn().mockResolvedValue(false),
}));
vi.mock('./ActiveCallProvider', async () => {
  const { CallConnectionStatus } = await import('./CallConnectionStatus');
  return {
    useActiveCallRequired: () => ({
      ...controls,
      canEnableCameraInVoiceCall: true,
      callIndicator: <CallConnectionStatus online={callState.connectionState === 'connected'} label="A estabelecer ligação…" />,
      webRTCState: { isMuted: false, remoteStreams: new Map(), ...callState },
    }),
  };
});
vi.mock('@/hooks/useHostControls',()=>({useHostControls:()=>({checkIsHost})}));
vi.mock('./ParticipantGrid',()=>({ParticipantGrid:()=> <div data-testid="call-media" />}));
vi.mock('./CallChatPanel',()=>({CallChatPanel:({open}:{open:boolean})=> <div data-open={String(open)}>Papo aberto</div>}));
vi.mock('./CallEffects',()=>({CallEffects:()=> <div>Definições abertas</div>}));
vi.mock('./CallReactions',()=>({CallReactions:()=>null}));
vi.mock('./VirtualBackgroundPicker',()=>({VirtualBackgroundPicker:()=> <div>Fundos abertos</div>}));
vi.mock('./RecordingControls',()=>({RecordingControls:()=> <button>Gravar chamada</button>}));
vi.mock('./LiveCaptions',()=>({LiveCaptions:()=> <div>Demo captions</div>}));
vi.mock('./WaitingRoomPanel',()=>({WaitingRoomPanel:()=>null}));
vi.mock('./BreakoutRoomsPanel',()=>({BreakoutRoomsPanel:()=>null}));
vi.mock('./HostControlsPanel',()=>({HostControlsPanel:()=>null}));
const participant={id:'p',user_id:'other',display_name:'Participante de teste',avatar_url:null,is_muted:false,is_video_enabled:true,is_screen_sharing:false,is_hand_raised:false,is_spotlight:false};
beforeEach(()=>{
  callState.isScreenSharing = false;
  callState.remoteScreenStreams.clear();
  Object.assign(callState, { callStatus: 'connected', connectionState: 'connected', isVideoEnabled: true, isCameraChanging: false, localStream: null });
  Object.values(controls).forEach(mock=>mock.mockReset());
});
afterEach(cleanup);
function setup(){const onEndCall=vi.fn();render(<VideoCall callId="call" callType="video" participants={[participant]} onEndCall={onEndCall} />);return {onEndCall};}
it('wires microphone, camera, flip and hangup to the active call',()=>{
  const {onEndCall}=setup();
  fireEvent.click(screen.getByRole('button',{name:'Desligar microfone'}));
  fireEvent.click(screen.getByRole('button',{name:'Desligar câmara'}));
  fireEvent.click(screen.getByRole('button',{name:'Trocar câmara'}));
  expect(controls.toggleMute).toHaveBeenCalledOnce();expect(controls.toggleVideo).toHaveBeenCalledOnce();expect(controls.flipCamera).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Desligar chamada'}));
  expect(controls.endCall).toHaveBeenCalledOnce();expect(onEndCall).toHaveBeenCalledOnce();
});

it('shows the camera control during a voice call and keeps chat open as video is added and removed', () => {
  callState.isVideoEnabled = false;
  const onEndCall = vi.fn();
  const call = () => <VideoCall callId="call" callType="voice" participants={[participant]} onEndCall={onEndCall} />;
  const { rerender } = render(call());
  const chat = screen.getByText('Papo aberto');
  expect(screen.queryByRole('button', { name: 'Ampliar o meu vídeo' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ligar câmara' }));
  expect(controls.toggleVideo).toHaveBeenCalledTimes(1);

  callState.isCameraChanging = true;
  rerender(call());
  expect(screen.getByRole('button', { name: 'Ligar câmara' })).toBeDisabled();

  callState.isCameraChanging = false;
  callState.isVideoEnabled = true;
  callState.localStream = { getVideoTracks: () => [{ enabled: true, readyState: 'live' }] } as unknown as MediaStream;
  rerender(call());
  expect(screen.getByRole('button', { name: 'Ampliar o meu vídeo' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Desligar câmara' }));
  expect(controls.toggleVideo).toHaveBeenCalledTimes(2);

  callState.isVideoEnabled = false;
  rerender(call());
  expect(screen.queryByRole('button', { name: 'Ampliar o meu vídeo' })).toBeNull();
  expect(screen.getByText('Papo aberto')).toBe(chat);
  expect(onEndCall).not.toHaveBeenCalled();
});
it('opens participants and settings rather than only toggling unused state',async()=>{
  setup();
  fireEvent.click(screen.getByRole('button',{name:/Participantes.*2/i}));
  expect(await screen.findByText('Participante de teste')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Fechar'}));
  fireEvent.click(screen.getByRole('button',{name:'Definições da chamada'}));
  expect(screen.getByText('Definições abertas')).toBeVisible();
  expect(screen.getByTestId('call-media')).toBeInTheDocument();
  expect(controls.endCall).not.toHaveBeenCalled();
});
it('allows lowering a raised hand',async()=>{
  setup();fireEvent.click(screen.getByRole('button',{name:'Levantar a mão'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Baixar a mão'})).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button',{name:'Baixar a mão'}));
  expect(controls.raiseHand.mock.calls).toEqual([[true],[false]]);
});
it('opens chat, backgrounds and effects while preserving the call media',()=>{
  setup();
  fireEvent.click(screen.getByRole('button',{name:'Mensagem'}));
  expect(screen.getByText('Papo aberto')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Fundos'}));
  expect(screen.getByText('Fundos abertos')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Efeitos'}));
  expect(screen.getByText('Definições abertas')).toBeVisible();
  expect(screen.getByTestId('call-media')).toBeInTheDocument();
  expect(controls.endCall).not.toHaveBeenCalled();
});
it('does not offer simulated captions or unsupported screen/fullscreen actions',()=>{
  setup();expect(screen.getByRole('button',{name:'Legendas indisponíveis'})).toBeDisabled();
  expect(screen.getByRole('button',{name:'Partilhar ecrã'})).toBeDisabled();
  expect(screen.getByRole('button',{name:'Abrir ecrã inteiro'})).toBeDisabled();
  expect(screen.queryByText('Demo captions')).not.toBeInTheDocument();
});

it('uses one transport-backed status while reconnecting',()=>{
  callState.connectionState='disconnected';setup();
  expect(screen.getByRole('status')).toHaveTextContent('A estabelecer ligação');
  expect(screen.queryByText('Ligada')).not.toBeInTheDocument();
});

it('keeps recording controls outside the media stage to avoid covering thumbnails', () => {
  setup();
  expect(screen.getByTestId('call-stage')).not.toContainElement(screen.getByRole('button', { name: 'Gravar chamada' }));
  expect(screen.getByTestId('call-layout')).toContainElement(screen.getByRole('button', { name: 'Gravar chamada' }));
  expect(screen.getByTestId('call-stage')).not.toContainElement(screen.getByRole('button', { name: 'Mensagem' }));
});

it('swaps self view on tap without replacing the video element', () => {
  setup();
  const preview = screen.getByRole('button', { name: 'Ampliar o meu vídeo' });
  const video = preview.querySelector('video');
  fireEvent.click(preview);
  expect(screen.getByRole('button', { name: 'Reduzir o meu vídeo' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('remote-call-view')).toHaveClass('absolute');
  expect(screen.getByRole('button', { name: 'Reduzir o meu vídeo' }).querySelector('video')).toBe(video);
  fireEvent.click(screen.getByRole('button', { name: 'Reduzir o meu vídeo' }));
  expect(screen.getByTestId('remote-call-view')).not.toHaveClass('absolute');
  expect(controls.endCall).not.toHaveBeenCalled();
  expect(controls.toggleVideo).not.toHaveBeenCalled();
});


it('keeps media mounted and essential controls usable while the keyboard opens and closes', async () => {
  const originalWidth = window.innerWidth;
  const originalViewport = window.visualViewport;
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  try {
    setup();
    const media = screen.getByTestId('call-media');
    const video = screen.getByTestId('call-stage').querySelector('video');
    act(() => { viewport.height = 380; viewport.offsetTop = 12; viewport.dispatchEvent(new Event('resize')); });
    expect(screen.getByTestId('call-layout')).toHaveAttribute('data-compact-chat', 'true');
    expect(screen.getByTestId('call-layout')).toHaveStyle({ height: '380px', top: '12px' });
    expect(screen.getByTestId('call-stage')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('call-media')).toBe(media);
    expect(screen.getByTestId('call-stage').querySelector('video')).toBe(video);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Desligar chamada' })).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: 'Desligar microfone' }));
    expect(controls.toggleMute).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Definições da chamada' })).not.toBeInTheDocument();
    act(() => { viewport.height = 844; viewport.offsetTop = 0; viewport.dispatchEvent(new Event('resize')); });
    expect(screen.getByTestId('call-layout')).toHaveAttribute('data-compact-chat', 'false');
    expect(screen.getByTestId('call-stage')).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByRole('button', { name: 'Trocar câmara' })).toBeVisible();
    expect(screen.getByTestId('call-stage').querySelector('video')).toBe(video);
    expect(controls.endCall).not.toHaveBeenCalled();
  } finally {
    cleanup();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: originalViewport });
  }
});

it('keeps stop sharing available and restores the previous chat after presenting', () => {
  const call = () => <VideoCall callId="call" callType="video" participants={[participant]} onEndCall={vi.fn()} />;
  const { rerender } = render(call());
  const chat = screen.getByText('Papo aberto');
  const media = screen.getByTestId('call-media');
  expect(chat).toHaveAttribute('data-open', 'true');
  callState.isScreenSharing = true;
  rerender(call());
  expect(chat).toHaveAttribute('data-open', 'false');
  const stop = screen.getByRole('button', { name: 'Parar partilha de ecrã' });
  expect(stop).toBeEnabled();
  fireEvent.click(stop);
  expect(controls.toggleScreenShare).toHaveBeenCalledOnce();
  callState.isScreenSharing = false;
  rerender(call());
  expect(chat).toHaveAttribute('data-open', 'true');
  expect(screen.getByTestId('call-media')).toBe(media);
  expect(controls.endCall).not.toHaveBeenCalled();
});

it('shows a remote screen during a voice call without requiring local capture', () => {
  callState.isVideoEnabled = false;
  callState.remoteScreenStreams.set('other', {} as MediaStream);
  render(<VideoCall callId="call" callType="voice" participants={[participant]} onEndCall={vi.fn()} />);
  expect(screen.getByText('Papo aberto')).toHaveAttribute('data-open', 'false');
  expect(screen.getByTestId('call-stage')).toHaveAttribute('aria-hidden', 'false');
  expect(screen.getByRole('button', { name: 'Partilhar ecrã' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Desligar microfone' })).toBeEnabled();
  expect(controls.toggleScreenShare).not.toHaveBeenCalled();
});
