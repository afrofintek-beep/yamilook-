import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, it, expect, vi } from 'vitest';
const mock=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
vi.mock('@/i18n/ui-copy',()=>({uiText:(s:string)=>s,useUiLocale:()=> 'ar'}));
import { AccessGate } from './Access';
const mount=()=>render(<MemoryRouter><AccessGate><p>Protected Bluetooth</p></AccessGate></MemoryRouter>);
beforeEach(()=>vi.clearAllMocks());
it('fails closed when the server is unavailable',async()=>{mock.rpc.mockResolvedValue({error:new Error('offline')});mount();await screen.findByText('Não foi possível confirmar o acesso.');expect(screen.queryByText('Protected Bluetooth')).toBeNull();});
it('requests access without granting it and uses RTL',async()=>{mock.rpc.mockImplementation(async(_:string,args:any)=>({data:{state:args.op==='request'?'pending':'none',allowed:false},error:null}));const v=mount();await waitFor(()=>expect(screen.getByRole('button',{name:'Solicitar acesso'})).toBeEnabled());expect(v.container.querySelector('[dir="rtl"]')).not.toBeNull();fireEvent.click(screen.getByRole('button',{name:'Solicitar acesso'}));await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('kumosi_access_action',expect.objectContaining({op:'request'})));expect(screen.queryByText('Protected Bluetooth')).toBeNull();});
it('only mounts Bluetooth for an approved unexpired grant',async()=>{mock.rpc.mockResolvedValue({data:{state:'approved',allowed:true},error:null});mount();await screen.findByText('Protected Bluetooth');});
it('does not expose administrative controls to ordinary users',async()=>{mock.rpc.mockResolvedValue({data:{state:'suspended',allowed:false,admin:false},error:null});mount();await screen.findByText('Acesso suspenso');expect(screen.queryByText('Administrar acessos KUMOSI')).toBeNull();});

it('recovers from missing RPC without offering an unsafe request',async()=>{
 mock.rpc.mockResolvedValueOnce({error:{code:'PGRST202'}}).mockResolvedValue({data:{state:'none',allowed:false,admin:false},error:null});
 mount();await screen.findByText('Não foi possível confirmar o acesso.');
 expect(screen.queryByRole('button',{name:'Solicitar acesso'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Solicitar acesso'})).toBeEnabled());
 expect(screen.queryByText('Protected Bluetooth')).toBeNull();
});
it('shows pending after successful request and never mounts Bluetooth',async()=>{
 let pending=false;
 mock.rpc.mockImplementation(async(_:string,args:any)=>{if(args.op==='request')pending=true;return {data:{state:pending?'pending':'none',allowed:false,admin:false},error:null};});
 mount();fireEvent.click(await screen.findByRole('button',{name:'Solicitar acesso'}));
 await screen.findByText('A aguardar aprovação');
 expect(screen.queryByRole('button',{name:'Solicitar acesso'})).toBeNull();
 expect(screen.queryByText('Protected Bluetooth')).toBeNull();
});
it('rejects malformed approval responses',async()=>{
 mock.rpc.mockResolvedValue({data:{state:'none',allowed:true},error:null});
 mount();await screen.findByText('Não foi possível confirmar o acesso.');
 expect(screen.queryByText('Protected Bluetooth')).toBeNull();
});
it('clears the gate and offers retry after an unsuccessful request',async()=>{
 mock.rpc.mockImplementation(async(_:string,args:any)=>args.op==='request'?{error:{code:'42501'}}:{data:{state:'none',allowed:false,admin:false},error:null});
 mount();fireEvent.click(await screen.findByRole('button',{name:'Solicitar acesso'}));
 await screen.findByText('Não foi possível confirmar o acesso.');
 expect(screen.queryByRole('button',{name:'Solicitar acesso'})).toBeNull();
 expect(screen.queryByText('Protected Bluetooth')).toBeNull();
});
