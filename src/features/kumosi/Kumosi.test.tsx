import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), start: vi.fn(), stop: vi.fn(), connect: vi.fn(), send: vi.fn(), accept: vi.fn(), reject: vi.fn(), listener: null as any, native: true, incoming: [] as any[], profile: vi.fn() }));
vi.mock('./bridge', async importOriginal => ({ ...(await importOriginal<any>()), hasKumosi: () => mock.native, kumosi: { start: mock.start, stop: mock.stop, connect: mock.connect, addListener: async (_: string, cb: any) => { mock.listener = cb; return { remove: vi.fn() }; } } }));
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
 vi.clearAllMocks(); mock.native = true; mock.incoming = []; mock.listener = null;
 mock.start.mockResolvedValue(undefined); mock.stop.mockResolvedValue(undefined); mock.connect.mockResolvedValue(undefined);
 mock.send.mockResolvedValue({ error: null }); mock.accept.mockResolvedValue({ error: null }); mock.reject.mockResolvedValue({ error: null });
 mock.rpc.mockImplementation(async (_: string, args: any) => ({ data: args.op === 'host' ? token : args.op === 'request' ? true : args.op === 'list' ? [{ token, state: 'active', variant: 'personal' }] : args.ref_id === token ? 'alice' : 'bob', error: null }));
 mock.profile.mockResolvedValue({ data: { id: 'bob', username: 'bob', display_name: 'Bruno' }, error: null });
});
it('rejects malformed links without navigating to arbitrary destinations', () => {
 expect(validToken(token)).toBe(true); expect(validToken(token+'\n')).toBe(false);
 expect(tokenFromLink('https://www.kosolola.com/papos-app/profile?card='+token)).toBe(token);
 for(const v of ['javascript:alert(1)', 'https://evil.test/papos-app/profile?card='+token, 'https://www.kosolola.com.evil.test/papos-app/profile?card='+token]) expect(tokenFromLink(v)).toBeNull();
});
it('only advertises after an explicit gesture and fresh owner resolution', async () => {
 const view=mount();await screen.findByRole('option', {name:'Pessoal'}); expect(mock.start).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText('Mostrar por Bluetooth'));
 await waitFor(() => expect(mock.start).toHaveBeenCalledWith({mode:'host',token}));
 view.unmount();await waitFor(() => expect(mock.stop).toHaveBeenCalled());
});
it('does not create contact on discovery or profile resolution; requires explicit confirmation', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});fireEvent.click(screen.getByText('Procurar por perto'));
 await waitFor(() => expect(mock.start).toHaveBeenCalled());
 act(() => mock.listener({kind:'found',id:'device'}));fireEvent.click(await screen.findByText('Ver cartão 1'));
 await waitFor(() => expect(mock.connect).toHaveBeenCalledWith({id:'device'}));
 act(() => mock.listener({kind:'token',token:other}));await screen.findByText('Bruno');expect(mock.send).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText('Confirmar e pedir contacto'));await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('kumosi_exchange',{op:'request',ref_id:other}));
});
it('revoked cards cannot send contact requests', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});
 fireEvent.click(screen.getByText('Procurar por perto'));await waitFor(()=>expect(mock.start).toHaveBeenCalled());act(()=>mock.listener({kind:'token',token:other}));await screen.findByText('Bruno');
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
 mount();await screen.findByRole('option',{name:'Pessoal'});fireEvent.click(screen.getByText('Procurar por perto'));await waitFor(()=>expect(mock.start).toHaveBeenCalled());mock.rpc.mockResolvedValue({data:null,error:new Error('suspended')});act(()=>mock.listener({kind:'token',token:other}));await screen.findByText('Não foi possível verificar o cartão. Verifique a Internet ou tente outro cartão activo.');
 expect(mock.profile).not.toHaveBeenCalled();expect(mock.send).not.toHaveBeenCalled();
});
it('ignores a radio result received after explicit stop', async () => {
 mount();await screen.findByRole('option',{name:'Pessoal'});fireEvent.click(screen.getByText('Procurar por perto'));
 await waitFor(() => expect(mock.start).toHaveBeenCalled());fireEvent.click(screen.getByText('Parar'));
 await waitFor(() => expect(screen.queryByText('Parar')).toBeNull());
 act(() => mock.listener({kind:'token',token:other}));expect(mock.profile).not.toHaveBeenCalled();expect(mock.send).not.toHaveBeenCalled();
});
it('handles denied Bluetooth without claiming discovery or sending contacts', async () => {
 mock.start.mockRejectedValue(new Error('Permission denied'));mount();await screen.findByRole('option',{name:'Pessoal'});
 fireEvent.click(screen.getByText('Procurar por perto'));await screen.findByText('Não foi possível iniciar. Verifique Bluetooth, permissões e ligação à Internet.');expect(mock.send).not.toHaveBeenCalled();
});
