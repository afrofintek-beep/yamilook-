import {it,expect,vi} from 'vitest';
import {render,fireEvent,screen} from '@testing-library/react';
import {useDirector} from './Director';
vi.mock('./StudioLibrary',()=>({StudioLibrary:()=>null}));
vi.mock('./StudioLiveRehearsal',()=>({StudioLiveRehearsal:()=>null}));
vi.mock('@/i18n/ui-copy',()=>({uiText:(s:string)=>s}));
vi.mock('@/lib/brand-assets',()=>({YAMILOOK_LOGO_DARK:''}));

it('keeps the draft separate and restores it without changing camera composition',()=>{
  const mock=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
  let director:ReturnType<typeof useDirector>;
  function Panel(){
    director=useDirector(null,false,true,true);
    return director.controls(true,'Grafismos');
  }
  const c={canvas:{width:720,height:1280},save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),fillText:vi.fn()};
  function hasTitle(){
    c.fillText.mockClear();
    director.composition.current.draw(c as unknown as CanvasRenderingContext2D,[]);
    expect(director.settings.shot).toBe('gallery');
    return c.fillText.mock.calls.some(([title])=>title==='ATITUDE');
  }
  const view=render(<Panel/>);
  try{
    expect(screen.queryByText('Galeria')).toBeNull();
    fireEvent.change(screen.getByLabelText('Título do programa'),{target:{value:'ATITUDE'}});
    expect(hasTitle()).toBe(false);
    fireEvent.click(screen.getByText('Aplicar grafismos'));
    expect(hasTitle()).toBe(true);
    fireEvent.click(screen.getByText('Retirar grafismos'));
    expect(hasTitle()).toBe(false);
    fireEvent.click(screen.getByText('Aplicar grafismos'));
    expect(hasTitle()).toBe(true);
  }finally{view.unmount();mock.mockRestore();}
});
