import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {useDirector} from './Director';

vi.mock('./StudioLibrary',()=>({StudioLibrary:()=>null}));
vi.mock('./StudioLiveRehearsal',()=>({StudioLiveRehearsal:()=>null}));
vi.mock('@/i18n/ui-copy',()=>({uiText:(text:string)=>text}));
vi.mock('@/lib/brand-assets',()=>({YAMILOOK_LOGO_DARK:''}));

const revoke=vi.fn();
beforeEach(()=>{
  let id=0;
  vi.stubGlobal('URL',class extends URL{
    static createObjectURL(){return 'blob:studio-'+(++id);}
    static revokeObjectURL=revoke;
  });
  vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
  vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();revoke.mockClear();});

function setup(live=false){
  let director!:ReturnType<typeof useDirector>;
  function Host({open}:{open:boolean}){
    director=useDirector(null,false,live,true);
    return open?director.controls(live,'Multimédia'):null;
  }
  const view=render(<Host open/>);
  return {state:()=>director.desk.state,show:(open:boolean)=>view.rerender(<Host open={open}/>)};
}
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const remove='Remover da pré-visualização';
const choose=(name:string,type='image/png')=>{
  fireEvent.click(screen.getByLabelText(/Tenho autorização/));
  const input=screen.getByLabelText('Carregar ficheiro multimédia');
  fireEvent.change(input,{target:{files:[new File(['test'],name,{type})]}});
};
async function prepare(){
  choose('foto.png');
  await screen.findByAltText('Conteúdo preparado');
}

it('removes a preview after reopening the panel without recording or granting new rights',async()=>{
  const {state,show}=setup();
  expect(screen.getByRole('button',{name:'Escolher ficheiro'})).toBeDisabled();
  expect(screen.queryByText(/Inicia uma gravação/)).toBeNull();
  await prepare();
  show(false);show(true);
  expect(screen.getByText(/foto.png/)).toBeVisible();
  click(remove);
  expect(state()).toMatchObject({scene:'cameras',kind:'none',asset:'',loading:false,sound:false,video:false});
  expect(screen.getByLabelText('Próxima cena')).toHaveValue('cameras');
  expect(screen.queryByAltText('Conteúdo preparado')).toBeNull();
  expect(screen.queryByText(/foto.png|Inicia uma gravação/)).toBeNull();
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:studio-1');
  expect(screen.getByLabelText(/Tenho autorização/)).not.toBeChecked();
  await prepare();
  expect(screen.getByAltText('Conteúdo preparado')).toHaveAttribute('src','blob:studio-2');
});

it('retains the previous file on cancellation or invalid input and releases it on successful replacement',async()=>{
  const {state}=setup();
  await prepare();
  const original=state().asset;
  click('Trocar ficheiro');
  expect(screen.getByLabelText('Carregar ficheiro multimédia')).toBeDisabled();
  click('Cancelar troca');
  click('Trocar ficheiro');
  choose('texto.pdf','application/pdf');
  expect(screen.getByText(/Formato não suportado/)).toBeVisible();
  expect(state().asset).toBe(original);
  expect(revoke).not.toHaveBeenCalled();
  click('Cancelar troca');
  click('Trocar ficheiro');
  choose('nova.png');
  await screen.findByText(/nova.png/);
  expect(state().asset).not.toBe(original);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:studio-1');
});

it('cancels an unfinished decode without reviving the old selection after removal',async()=>{
  const {state}=setup();
  await prepare();
  click('Trocar ficheiro');
  choose('lento.mp4','video/mp4');
  expect(state().loading).toBe(true);
  await act(async()=>{click('Cancelar carregamento');});
  expect(state()).toMatchObject({kind:'image',loading:false});
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:studio-2');
  click(remove);
  expect(state().asset).toBe('');
  expect(screen.queryByText(/Não foi possível abrir/)).toBeNull();
  expect(revoke).toHaveBeenCalledTimes(2);
});

it('protects a video on program and clears its sound and volume after returning to cameras',async()=>{
  const {state}=setup(true);
  const play=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
  const create=vi.spyOn(document,'createElement');
  choose('clip.mp4','video/mp4');
  const decoder=create.mock.results.find(({value})=>value instanceof HTMLVideoElement)!.value as HTMLVideoElement;
  await act(async()=>{fireEvent.loadedData(decoder);});
  fireEvent.click(screen.getByLabelText(/Incluir som original/));
  fireEvent.change(screen.getByLabelText(/Volume do vídeo/),{target:{value:'0.75'}});
  await act(async()=>{click('Aplicar cena ao programa');});
  expect(play).toHaveBeenCalledOnce();
  expect(state()).toMatchObject({scene:'media',sound:true,volume:.75});
  expect(screen.queryByText(remove)).toBeNull();
  expect(screen.queryByText('Trocar ficheiro')).toBeNull();
  click('Voltar às câmaras');
  expect(state().kind).toBe('video');
  click(remove);
  expect(state()).toMatchObject({scene:'cameras',video:true,kind:'none',sound:false,volume:.5});
  expect(decoder.hasAttribute('src')).toBe(false);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:studio-1');
});
