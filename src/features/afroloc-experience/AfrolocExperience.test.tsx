import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {MemoryRouter,Route,Routes,useLocation} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'owner'},profile:{country_code:'AO'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke}}}));
vi.mock('@/i18n/ui-copy',()=>({useUiLocale:()=> 'pt',uiText:(value:string)=>value}));
import AfrolocExperience from './AfrolocExperience';
const Card=()=>{const location=useLocation();return <p>Selected: {location.state?.afrolocAddressId}</p>};
afterEach(()=>{cleanup();invoke.mockReset()});
it('opens the owned-card screen only for a message from the embedded AFROLOC window',async()=>{
 render(<MemoryRouter initialEntries={['/afroloc']}><Routes><Route path="/afroloc" element={<AfrolocExperience/>}/><Route path="/afroloc/cartao" element={<Card/>}/></Routes></MemoryRouter>);
 const frame=screen.getByTitle('O meu endereço AFROLOC') as HTMLIFrameElement;
 const data={type:'yamilook-afroloc-request',id:'click',action:'open-card',data:{id:'saved-address'}};
 await act(async()=>{window.dispatchEvent(new MessageEvent('message',{origin:'https://other.example',source:frame.contentWindow,data}));window.dispatchEvent(new MessageEvent('message',{origin:'https://app.afroloc.ao',source:window,data}))});
 expect(screen.getByTitle('O meu endereço AFROLOC')).toBeInTheDocument();
 await act(async()=>window.dispatchEvent(new MessageEvent('message',{origin:'https://app.afroloc.ao',source:frame.contentWindow,data})));
 expect(screen.getByText('Selected: saved-address')).toBeInTheDocument();expect(invoke).not.toHaveBeenCalled();
});

it('carries the interface language and avoids a duplicate address-back control',()=>{
 render(<MemoryRouter><AfrolocExperience/></MemoryRouter>);
 const frame=screen.getByTitle('O meu endereço AFROLOC');
 expect(frame.getAttribute('src')).toBe('https://app.afroloc.ao/experiencia/yamilook/?lang=pt');
 expect(screen.queryByRole('button',{name:'Voltar aos endereços'})).toBeNull();
 expect(screen.getByRole('link',{name:/Voltar à Yamilook/})).toBeVisible();
});
it.each([true,false])('opens a requested map only after its ID appears in the authorised list (owned=%s)',async owned=>{
 invoke.mockResolvedValue({data:{addresses:owned?[{id:'saved-address'}]:[]},error:null});
 render(<MemoryRouter initialEntries={[{pathname:'/afroloc/enderecos',state:{afrolocMapAddressId:'saved-address'}}]}><AfrolocExperience/></MemoryRouter>);
 const frame=screen.getByTitle('O meu endereço AFROLOC') as HTMLIFrameElement;
 const post=vi.spyOn(frame.contentWindow!,'postMessage');
 await act(async()=>window.dispatchEvent(new MessageEvent('message',{origin:'https://app.afroloc.ao',source:frame.contentWindow,data:{type:'yamilook-afroloc-request',id:'list',action:'list',data:{}}})));
 const navigation=post.mock.calls.filter(([message])=>message.type==='yamilook-afroloc-navigation');
 expect(navigation.length).toBe(owned?1:0);
 if(owned)expect(navigation[0]).toEqual([{type:'yamilook-afroloc-navigation',action:'map',id:'saved-address'},'https://app.afroloc.ao']);
});

const savedAddress = {
 id:'20000000-0000-4000-8000-000000000001', label:'Loja de teste', code:'AO-TEST-001',
 status:'pending', created_at:'2026-11-30T18:00:00Z',
};

async function openDeletionDialog() {
 render(<MemoryRouter><AfrolocExperience/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Apagar endereço'}));
 const dialog = within(screen.getByRole('dialog',{name:'Apagar endereço temporário'}));
 return {dialog, address:await dialog.findByRole('radio',{name:/Loja de teste/})};
}

it('deletes only the explicitly confirmed temporary address and refreshes the embedded list',async()=>{
 invoke.mockResolvedValueOnce({data:{addresses:[savedAddress],personalOnly:true},error:null})
  .mockResolvedValueOnce({data:{ok:true},error:null})
  .mockResolvedValueOnce({data:{addresses:[{...savedAddress,status:'closed'}],canReview:false},error:null});
 const {dialog,address} = await openDeletionDialog();
 expect(invoke).toHaveBeenNthCalledWith(1,'afroloc-experience',{body:{action:'list',data:{personalOnly:true}}});
 expect(dialog.getAllByRole('radio')).toEqual([address]);
 const confirm = dialog.getByRole('button',{name:'Apagar endereço'});
 expect(confirm).toBeDisabled();
 fireEvent.click(address);
 expect(invoke).toHaveBeenCalledTimes(1);
 const oldFrame = screen.getByTitle('O meu endereço AFROLOC');
 fireEvent.click(confirm);
 await screen.findByText('Endereço temporário apagado.');
 expect(invoke).toHaveBeenNthCalledWith(2,'afroloc-experience',{body:{action:'close',data:{id:savedAddress.id,personalOnly:true}}});
 const frame = screen.getByTitle('O meu endereço AFROLOC') as HTMLIFrameElement;
 expect(frame).not.toBe(oldFrame);
 expect(screen.queryByRole('dialog')).toBeNull();
 const post = vi.spyOn(frame.contentWindow!,'postMessage');
 await act(async()=>window.dispatchEvent(new MessageEvent('message',{
  origin:'https://app.afroloc.ao',source:frame.contentWindow,
  data:{type:'yamilook-afroloc-request',id:'list-after-delete',action:'list',data:{}},
 })));
 expect(post).toHaveBeenCalledWith({
  type:'yamilook-afroloc-response',id:'list-after-delete',data:{addresses:[],canReview:false},
 },'https://app.afroloc.ao');
});

it('keeps the selected address available to retry after a refused deletion and allows cancellation',async()=>{
 invoke.mockResolvedValueOnce({data:{addresses:[savedAddress],personalOnly:true},error:null})
  .mockResolvedValueOnce({data:null,error:new Error('close refused')});
 const {dialog,address} = await openDeletionDialog();
 const frame = screen.getByTitle('O meu endereço AFROLOC');
 fireEvent.click(address);
 const confirm = dialog.getByRole('button',{name:'Apagar endereço'});
 fireEvent.click(confirm);
 expect(await dialog.findByRole('alert')).toHaveTextContent('Não foi possível apagar o endereço.');
 expect(address).toBeChecked();
 expect(confirm).toBeEnabled();
 expect(screen.getByTitle('O meu endereço AFROLOC')).toBe(frame);
 fireEvent.click(dialog.getByRole('button',{name:'Cancelar'}));
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(invoke).toHaveBeenCalledTimes(2);
});

it('requires a server-confirmed list of personal addresses before offering deletion',async()=>{
 invoke.mockResolvedValueOnce({data:{addresses:[savedAddress]},error:null})
  .mockResolvedValueOnce({data:{addresses:[],personalOnly:true},error:null});
 render(<MemoryRouter><AfrolocExperience/></MemoryRouter>);
 fireEvent.click(screen.getByRole('button',{name:'Apagar endereço'}));
 const dialog = within(screen.getByRole('dialog',{name:'Apagar endereço temporário'}));
 expect(await dialog.findByRole('alert')).toHaveTextContent('Não foi possível carregar os endereços.');
 expect(dialog.queryByRole('radio')).toBeNull();
 expect(dialog.getByRole('button',{name:'Apagar endereço'})).toBeDisabled();
 fireEvent.click(dialog.getByRole('button',{name:'Tentar novamente'}));
 expect(await dialog.findByText('Não tens endereços temporários para apagar.')).toBeVisible();
});
