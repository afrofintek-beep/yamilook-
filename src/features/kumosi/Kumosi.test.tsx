import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), start: vi.fn(), stop: vi.fn(), connect: vi.fn(), send: vi.fn(), accept: vi.fn(), reject: vi.fn(), listener: null as any, native: true, automatic: true, incoming: [] as any[], profile: vi.fn() }));
vi.mock('./bridge', async importOriginal => ({ ...(await importOriginal<any>()), hasKumosi: () => mock.native, automaticKumosiEnabled: () => mock.automatic, kumosi: { start: mock.start, stop: mock.stop, connect: mock.connect, addListener: async (_: string, cb: any) => { mock.listener = cb; return { remove: vi.fn() }; } } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'alice' } }) }));
vi.mock('@/hooks/useContacts', () => ({ useContacts: () => ({ contacts: [], friendRequests: mock.incoming, sendFriendRequest: mock.send, acceptFriendRequest: mock.accept, rejectFriendRequest: mock.reject }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.profile }) }) }) } }));
vi.mock('./Access', () => ({ AccessGate: ({children}: any) => children, exchange: async(op:string, ref_id?:string) => {const r=await mock.rpc('kumosi_exchange',{op,ref_id});if(r.error)throw r.error;return r.data;} }));
import Kumosi from './Kumosi';
import { validToken, tokenFromLink } from './bridge';
const token = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const mount = () => render(<MemoryRouter><Kumosi /></MemoryRouter>);
beforeEach(() => {
 vi.clearAllMocks(); mock.native = true; mock.automatic = true; mock.incoming = []; mock.listener = null;
 mock.start.mockImplementation(async (options: any) => { mock.listener({kind:"state",state:"ready",runId:options.runId}); }); mock.stop.mockResolvedValue(undefined); mock.connect.mockResolvedValue(undefined);
 mock.send.mockResolvedValue({ error: null }); mock.accept.mockResolvedValue({ error: null }); mock.reject.mockResolvedValue({ error: null });
 mock.rpc.mockImplementation(async (_: string, args: any) => ({ data: args.op === 'host' ? token : args.op === 'request' ? true : args.op === 'list' ? [{ token, state: 'active', variant: 'personal' }] : args.ref_id === token ? 'alice' : 'bob', error: null }));
 mock.profile.mockResolvedValue({ data: { id: 'bob', username: 'bob', display_name: 'Bruno' }, error: null });
});
it('rejects malformed links without navigating to arbitrary destinations', () => {
 expect(validToken(token)).toBe(true); expect(validToken(token+'\n')).toBe(false);
 expect(tokenFromLink('https://www.kosolola.com/papos-app/profile?card='+token)).toBe(token);
 for(const v of ['javascript:alert(1)', 'https://evil.test/papos-app/profile?card='+token, 'https://www.kosolola.com.evil.test/papos-app/profile?card='+token]) expect(tokenFromLink(v)).toBeNull();
});
function openManualMode(label: string) {
 fireEvent.click(screen.getByText('Opções avançadas'));
 fireEvent.click(screen.getByRole('button', {name:label}));
}

it('keeps both manual modes collapsed until requested without starting Bluetooth', async () => {
 mount(); await screen.findByRole('option',{name:'Pessoal'});
 const summary = screen.getByText('Opções avançadas');
 const panel = summary.closest('details');
 expect(panel?.open).toBe(false);
 expect(screen.getByRole('button',{name:'Ligar por perto'}).closest('details')).toBeNull();
 fireEvent.click(summary);
 expect(panel?.open).toBe(true);
 for (const name of ['Mostrar apenas o meu cartão','Procurar apenas outras pessoas']) {
  expect(screen.getByRole('button',{name}).closest('details')).toBe(panel);
 }
 fireEvent.click(summary);
 expect(panel?.open).toBe(false);
 expect(mock.start).not.toHaveBeenCalled();
});

it('only advertises after an explicit gesture and fresh owner resolution', async () => {
 const view=mount();await screen.findByRole('option', {name:'Pessoal'}); expect(mock.start).not.toHaveBeenCalled();
 openManualMode('Mostrar apenas o meu cartão');
 await waitFor(() => expect(mock.start).toHaveBeenCalledWith(expect.objectContaining({mode:'host',token})));
 view.unmount();await waitFor(() => expect(mock.stop).toHaveBeenCalled());
});
it('does not create contact on discovery or profile resolution; requires explicit confirmation', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});openManualMode('Procurar apenas outras pessoas');
 await waitFor(() => expect(mock.start).toHaveBeenCalled());
 act(() => mock.listener({kind:'found',id:'device'}));fireEvent.click(await screen.findByText('Ver cartão 1'));
 await waitFor(() => expect(mock.connect).toHaveBeenCalledWith({id:'device'}));
 act(() => mock.listener({kind:'token',token:other}));await screen.findByText('Bruno');expect(mock.send).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText('Confirmar e pedir contacto'));await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'request',ref_id:other}));
});
it('revoked cards cannot send contact requests', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});
 openManualMode('Procurar apenas outras pessoas');await waitFor(()=>expect(mock.start).toHaveBeenCalled());act(()=>mock.listener({kind:'found',id:'device'}));fireEvent.click(await screen.findByText('Ver cartão 1'));act(()=>mock.listener({kind:'token',token:other}));await screen.findByText('Bruno');
 mock.rpc.mockResolvedValue({data:null,error:new Error('revoked')});fireEvent.click(screen.getByText('Confirmar e pedir contacto'));
 await screen.findByText('Operação não confirmada. Consulte os pedidos de contacto.');expect(mock.send).not.toHaveBeenCalled();
});
it('receiver must explicitly accept an incoming request', async () => {
 mock.incoming=[{id:'request',receiver_id:'alice',sender_id:'bob',status:'pending',sender_profile:{display_name:'Bruno',username:'bob'}}];
 mount();await screen.findByText('Aceitar contacto');expect(mock.accept).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText('Aceitar contacto'));await waitFor(() => expect(mock.accept).toHaveBeenCalledWith('request'));
});
it('web fallback never attempts native permissions or fake discovery', async () => {
 mock.native=false;mount();await screen.findByRole('option',{name:'Pessoal'});
 expect(screen.queryByText('Procurar por perto')).toBeNull();expect(mock.start).not.toHaveBeenCalled();
});
it('rejects a suspended card without revealing a peer or sending a request', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});openManualMode('Procurar apenas outras pessoas');await waitFor(()=>expect(mock.start).toHaveBeenCalled());mock.rpc.mockResolvedValue({data:null,error:new Error('suspended')});act(()=>mock.listener({kind:'found',id:'device'}));fireEvent.click(await screen.findByText('Ver cartão 1'));act(()=>mock.listener({kind:'token',token:other}));await screen.findByText('Não foi possível verificar o cartão. Verifique a Internet ou tente outro cartão activo.');
 expect(mock.profile).not.toHaveBeenCalled();expect(mock.send).not.toHaveBeenCalled();
});
it('ignores a radio result received after explicit stop', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});openManualMode('Procurar apenas outras pessoas');
 await waitFor(() => expect(mock.start).toHaveBeenCalled());fireEvent.click(screen.getByText('Parar'));
 await waitFor(() => expect(screen.queryByText('Parar')).toBeNull());
 act(() => mock.listener({kind:'token',token:other}));expect(mock.profile).not.toHaveBeenCalled();expect(mock.send).not.toHaveBeenCalled();
});
it('handles denied Bluetooth without claiming discovery or sending contacts', async () => {
 mock.start.mockRejectedValue(new Error('Permission denied'));mount();await screen.findByRole('option',{name:'Pessoal'});
 openManualMode('Procurar apenas outras pessoas');await screen.findByText('Não foi possível iniciar. Verifique Bluetooth, permissões e ligação à Internet.');expect(mock.send).not.toHaveBeenCalled();
});


it('starts both roles only after the explicit automatic button and fresh server authorization', async () => {
 mount(); await screen.findByRole('option', {name:'Pessoal'});
 expect(mock.start).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Ligar por perto'}));
 await waitFor(() => expect(mock.start).toHaveBeenCalledWith(expect.objectContaining({mode:'auto',token})));
 expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'check',ref_id:undefined});
 expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'host',ref_id:token});
 await screen.findByText('A mostrar o cartão e a procurar por perto.');
});
it('keeps the advertised session alive during a simultaneous read and requires a separate request', async () => {
 mount(); await screen.findByRole('option',{name:'Pessoal'});
 fireEvent.click(screen.getByRole('button',{name:'Ligar por perto'}));
 await screen.findByText('A mostrar o cartão e a procurar por perto.');
 mock.rpc.mockClear(); mock.stop.mockClear();
 act(() => mock.listener({kind:'found',id:'device'}));
 act(() => mock.listener({kind:'token',token:other}));
 expect(mock.profile).not.toHaveBeenCalled();
 fireEvent.click(await screen.findByText('Ver cartão 1'));
 act(() => mock.listener({kind:'token',token:other}));
 await screen.findByText('Bruno');
 expect(mock.stop).not.toHaveBeenCalled();
 expect(mock.rpc).not.toHaveBeenCalledWith('kumosi_exchange',{op:'stop',ref_id:undefined});
 expect(mock.rpc).not.toHaveBeenCalledWith('kumosi_exchange',{op:'request',ref_id:other});
 fireEvent.click(screen.getByText('Confirmar e pedir contacto'));
 await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'request',ref_id:other}));
 fireEvent.click(screen.getByText('Parar'));
 await waitFor(() => expect(mock.stop).toHaveBeenCalled());
 await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'stop',ref_id:undefined}));
});
it('does not advertise when the backend denies the automatic session', async () => {
 mount(); await screen.findByRole('option',{name:'Pessoal'});
 mock.rpc.mockImplementation(async (_:string,args:any)=>args.op==='check'?{data:null,error:new Error('suspended')}:{data:true,error:null});
 fireEvent.click(screen.getByRole('button',{name:'Ligar por perto'}));
 await screen.findByText('Não foi possível iniciar. Verifique Bluetooth, permissões e ligação à Internet.');
 expect(mock.start).not.toHaveBeenCalled();
});
it('removes the automatic button on non-pilot builds', async () => {
 mock.automatic=false; mount(); await screen.findByRole('option',{name:'Pessoal'});
 expect(screen.queryByRole('button',{name:'Ligar por perto'})).toBeNull();
 expect(screen.getByText('Mostrar por Bluetooth')).toBeTruthy();
 expect(screen.getByText('Procurar por perto')).toBeTruthy();
});
it('does not claim readiness before both native roles report ready and ignores an obsolete session', async () => {
 mock.start.mockResolvedValue(undefined);
 mount(); await screen.findByRole('option',{name:'Pessoal'});
 fireEvent.click(screen.getByRole('button',{name:'Ligar por perto'})); await waitFor(()=>expect(mock.start).toHaveBeenCalled());
 expect(screen.queryByText('A mostrar o cartão e a procurar por perto.')).toBeNull();
 act(()=>mock.listener({kind:'state',state:'ready',runId:'obsolete'}));
 expect(screen.queryByText('A mostrar o cartão e a procurar por perto.')).toBeNull();
 const runId=mock.start.mock.calls[0][0].runId;
 act(()=>mock.listener({kind:'state',state:'ready',runId}));
 await screen.findByText('A mostrar o cartão e a procurar por perto.');
});
it('withdraws a host token returned after the user already stopped', async () => {
 let hostReturned: (value:any)=>void = ()=>{};
 mock.rpc.mockImplementation(async (_:string,args:any)=>{
  if(args.op==='host') return new Promise(resolve=>{hostReturned=resolve;});
  if(args.op==='list') return {data:[{token,state:'active',variant:'personal'}],error:null};
  return {data:true,error:null};
 });
 mount(); await screen.findByRole('option',{name:'Pessoal'});
 fireEvent.click(screen.getByRole('button',{name:'Ligar por perto'}));
 await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'host',ref_id:token}));
 fireEvent.click(screen.getByText('Parar'));
 await act(async()=>hostReturned({data:token,error:null}));
 await waitFor(()=>expect(mock.rpc.mock.calls.filter(([,args])=>args.op==='stop').length).toBeGreaterThanOrEqual(3));
 expect(mock.start).not.toHaveBeenCalled();
});

it('keeps the active business card selected in the profile, including its QR', async () => {
  mock.rpc.mockResolvedValue({ data: [
    { token, state: 'active', variant: 'personal' },
    { token: other, state: 'active', variant: 'business' },
  ], error: null });
  const view = render(<MemoryRouter initialEntries={[{pathname:'/kumosi',state:{cardVariant:'business'}}]}><Kumosi /></MemoryRouter>);
  await screen.findByRole('option',{name:'Empresarial'});
  expect(screen.getByRole('combobox')).toHaveValue(other);
  expect(view.container.querySelector('.kumosi-qr svg')).toBeTruthy();
  expect(mock.start).not.toHaveBeenCalled();
});
it('keeps QR visible without the native module and hides discovery instructions', async () => {
  mock.native = false;
  const view = mount();
  await screen.findByRole('option',{name:'Pessoal'});
  expect(view.container.querySelector('.kumosi-qr svg')).toBeTruthy();
  expect(screen.queryByText(/Uma pessoa mostra/)).toBeNull();
  expect(screen.queryByRole('button',{name:'Ligar por perto'})).toBeNull();
});
