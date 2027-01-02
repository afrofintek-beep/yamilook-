// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {StudioConsole} from './StudioConsole';
vi.mock('@/components/calls/AudioInterruption',()=>({AudioInterruption:()=>null}));
vi.mock('@/components/live/VideoTrack',()=>({VideoTrack:()=> <video/>}));
afterEach(cleanup);
function setup(host=true,allowed=true,live=false){
  const leave=vi.fn(),end=vi.fn(),share=vi.fn(),send=vi.fn();
  const room={selfId:'a',avatars:{},micOn:true,peers:[{id:'a',name:'Ana'},{id:'b',name:'Manuel',screenTrack:{}}],
    messages:[],screenShareAllowed:allowed,toggleScreenShare:share,sendMessage:send};
  const production={director:{controls:()=> <div>Controlos</div>,settings:{portrait:true},programMonitor:{current:null}},live,video:true,recording:<button>Gravar</button>};
  render(<StudioConsole room={room as never} production={production as never} host={host} title="Sala"
    invite={null} back={vi.fn()} onChatChange={vi.fn()} leave={leave} end={end}/>);
  return {leave,end,share,send};
}
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
it('switches views and enlarges a screen without hanging up or losing recording controls',()=>{
  const {leave,end}=setup();
  click('Conversa');click('Apresentação');click('Ampliar ou restaurar ecrã de Manuel');
  expect(screen.getByText('Gravar')).toBeTruthy();
  fireEvent.keyDown(window,{key:'Escape'});click('Estúdio');click('Lado a lado');
  expect(leave).not.toHaveBeenCalled();expect(end).not.toHaveBeenCalled();
  click('Terminar');expect(end).not.toHaveBeenCalled();click('Terminar para todos');expect(end).toHaveBeenCalledOnce();
});
it('never starts publishing without server permission',()=>{
  const {share}=setup(false,false);click('Partilhar ecrã');expect(share).not.toHaveBeenCalled();
  expect(screen.queryByText('Terminar')).toBeNull();
});
it('keeps the script out of group chat',()=>{
  const {send}=setup();click('Teleponto');
  fireEvent.change(screen.getByLabelText('Guião'),{target:{value:'Privado'}});
  click('Chat');expect(screen.queryByText('Privado',{selector:'textarea'})).toBeNull();
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Mensagem para a sala'),{target:{value:'Olá'}});
  click('Enviar');expect(send).toHaveBeenCalledWith('Olá');
});

it('keeps the official brand and recording composition accessible in Studio',()=>{
  setup();
  expect(screen.getByAltText('YAMILOOK')).toBeTruthy();
  expect(screen.getByAltText('YAMILOOK · pré-visualização')).toBeTruthy();
  expect(screen.getByRole('region',{name:'Composição da gravação'})).toBeTruthy();
  expect(screen.getByText('Controlos')).toBeTruthy();
  expect(screen.getByRole('button',{name:'Gravar'})).toBeTruthy();
});
it('does not expose host recording composition to a guest',()=>{
  setup(false);
  expect(screen.queryByRole('region',{name:'Composição da gravação'})).toBeNull();
});

it('shows the actual local program only to the recording host and restores cameras without leaving',()=>{
 const {leave,end}=setup(true,true,true);
 click('Ver programa gravado');
 expect(screen.getByLabelText('Programa local da gravação')).toBeTruthy();
 click('Maximizar ou restaurar programa');
 click('Ver câmaras');
 expect(screen.queryByLabelText('Programa local da gravação')).toBeNull();
 expect(leave).not.toHaveBeenCalled();expect(end).not.toHaveBeenCalled();
});

it('tracks the visible screen on resize and never duplicates the watermark',()=>{
  setup();click('Apresentação');
  const logo=screen.getByAltText('YAMILOOK · pré-visualização');
  const video=logo.parentElement!.querySelector('video')!;
  expect(logo.style.visibility).toBe('hidden');
  Object.defineProperties(video,{clientWidth:{value:1448},clientHeight:{value:1392},
    videoWidth:{value:1920,configurable:true},videoHeight:{value:1080}});
  fireEvent.loadedMetadata(video);
  expect(parseFloat(logo.style.top)).toBeGreaterThan(288);
  expect(logo.style.visibility).toBe('visible');
  Object.defineProperty(video,'videoWidth',{value:540});
  fireEvent(video,new Event('resize'));
  expect(parseFloat(logo.style.top)).toBeLessThan(50);
  expect(parseFloat(logo.style.left)+parseFloat(logo.style.width)).toBeLessThan(1072);
  click('Estúdio');click('Lado a lado');
  expect(screen.getAllByAltText('YAMILOOK · pré-visualização')).toHaveLength(1);
});

 it('reports both blockers independently and offers a non-screen recording alternative',()=>{
  const {share,leave}=setup(true,false);
  click('Apresentação');
  expect(screen.getByText(/não foi autorizada pelo servidor/)).toBeTruthy();
  expect(screen.getByText(/não suporta captura de ecrã/)).toBeTruthy();
  expect(screen.getByRole('button',{name:'Partilhar ecrã'})).toBeDisabled();
  click('Preparar fotografia ou vídeo');
  expect(screen.getByRole('region',{name:'Multimédia'})).toBeTruthy();
  expect(share).not.toHaveBeenCalled();expect(leave).not.toHaveBeenCalled();
 });
