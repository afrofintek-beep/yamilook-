import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,it,expect,vi} from 'vitest';
import {ReleaseAdmin,ReleaseInbox} from './ReleaseCenter';
const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'viewer'}})}));
vi.mock('@/lib/account-sessions',()=>({accountRpc:rpc,deviceDescriptor:()=>({p_platform:'Android'})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
afterEach(()=>{cleanup();rpc.mockReset()});
function draw(child:React.ReactNode){render(<QueryClientProvider client={new QueryClient()}>{child}</QueryClientProvider>)}
it('requires review and explicit confirmation, defaulting to in-app only',async()=>{
 rpc.mockImplementation(async(_,p)=>p.op==='preview'?{total:3,mail:1,push:0}:[]);
 draw(<ReleaseAdmin/>);
 fireEvent.change(await screen.findByLabelText('Título'),{target:{value:'Teste'}});
 fireEvent.change(screen.getByLabelText('Mensagem'),{target:{value:'Texto'}});
 fireEvent.click(screen.getByText('Pré-visualizar'));
 const button=await screen.findByText('Publicar para 3 contas');
 expect(rpc.mock.calls.some(([,p])=>p.op==='publish')).toBe(false);
 fireEvent.click(button);
 await waitFor(()=>expect(rpc).toHaveBeenCalledWith('yl_admin',{op:'publish',payload:expect.objectContaining({total:3,mail:false,push:false})}));
});
it('records opening separately and keeps deferred notices in the inbox',async()=>{
 rpc.mockResolvedValue({items:[{id:'a',title:'Novo',later:'today',body:'Texto'}]});
 draw(<ReleaseInbox/>);
 fireEvent.click(await screen.findByText(/Novo ·/));
 expect(screen.getByText('Experimentar agora')).toHaveAttribute('href','https://www.yamilook.com/');
 expect(rpc).toHaveBeenCalledWith('yl_news',{op:'open',payload:{id:'a'}});
});
it('limits a pilot to explicitly selected profiles',async()=>{
 rpc.mockImplementation(async(_,p)=>p.op==='lookup'?[{username:'teste',display_name:'Teste',id:'only'}]:p.op==='preview'?{total:1,mail:0,push:0}:[]);
 draw(<ReleaseAdmin/>);
 fireEvent.change(await screen.findByLabelText('Título'),{target:{value:'Piloto'}});
 fireEvent.change(screen.getByLabelText('Mensagem'),{target:{value:'Texto'}});
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'pilot'}});
 expect(screen.getByText('Pré-visualizar')).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Procurar utilizador'),{target:{value:'@te'}});
 fireEvent.click(await screen.findByText(/Adicionar @teste/));
 fireEvent.click(screen.getByText('Pré-visualizar'));
 fireEvent.click(await screen.findByText('Publicar para 1 conta'));
 await waitFor(()=>expect(rpc).toHaveBeenCalledWith('yl_admin',{op:'publish',payload:expect.objectContaining({audience:'pilot',ids:['only'],total:1})}));
});