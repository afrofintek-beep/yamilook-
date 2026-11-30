import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const integrations=vi.hoisted(()=>({googleMaps:true,maguela:false,loading:false}));
vi.mock('@/features/integration-access/useIntegrationAccess',()=>({useIntegrationAccess:()=>integrations}));
vi.mock('./maguela-pickup',()=>({maguelaPickup:vi.fn().mockResolvedValue({status:'denied'}),validPickupReference:()=>true}));
const api=vi.hoisted(()=>({call:vi.fn()}));
vi.mock('./api',()=>({locaccess:api.call,validHandle:()=>true}));
import AccessVisit from './AccessVisit';
beforeEach(()=>{Object.assign(integrations,{googleMaps:true,maguela:false,loading:false});vi.useFakeTimers({toFake:['Date','performance','setTimeout','clearTimeout','setInterval','clearInterval']});api.call.mockReset();Object.defineProperty(navigator,'onLine',{configurable:true,value:true});Object.defineProperty(document,'hidden',{configurable:true,value:false})});
afterEach(()=>{cleanup();vi.useRealTimers()});
const visitView=()=> <MemoryRouter initialEntries={['/afroloc/acesso/test']}><Routes><Route path="/afroloc/acesso/:handle" element={<AccessVisit/>}/></Routes></MemoryRouter>;
const show=async()=>{let view!:ReturnType<typeof render>;await act(async()=>{view=render(visitView())});return view;};
const origin='https://www.njilamaps.com',audience='00000000-0000-4000-8000-000000000001';
// Observe the real embedded-map boundary, not the removed AccessMap mock.
async function connectMap(){
 const frame=screen.getByTitle('NJILA') as HTMLIFrameElement;
 const post=vi.spyOn(frame.contentWindow!,'postMessage');
 await act(async()=>window.dispatchEvent(new MessageEvent('message',{origin,source:frame.contentWindow,data:{type:'locaccess-ready',audience}})));
 return post;
}
it('removes a disclosed point when permission is revoked',async()=>{
 api.call.mockResolvedValue({status:'ready',point:{lat:-8.9,lon:13.2},expiresAt:new Date(Date.now()+20000).toISOString()});
 await show();const post=await connectMap();
 expect(post).toHaveBeenLastCalledWith(expect.objectContaining({type:'locaccess-lease',precision:'exact',point:{lat:-8.9,lon:13.2}}),origin);
 api.call.mockResolvedValue({status:'denied'});
 await act(async()=>vi.advanceTimersByTimeAsync(5000));expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
});
it('expires the point even when renewal hangs and hides it while offline',async()=>{
 api.call.mockResolvedValue({status:'ready',point:{lat:-8.9,lon:13.2},expiresAt:new Date(Date.now()+20000).toISOString()});
 await show();const post=await connectMap();expect(post.mock.lastCall?.[0]).toMatchObject({type:'locaccess-lease',precision:'exact'});
 api.call.mockImplementation(()=>new Promise(()=>{}));
 await act(async()=>vi.advanceTimersByTimeAsync(20001));expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
 await act(async()=>window.dispatchEvent(new Event('offline')));expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
});
it('only requests device location after the recipient chooses to activate it',async()=>{
 const watch=vi.fn().mockReturnValue(1),clear=vi.fn();Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition:watch,clearWatch:clear}});
 api.call.mockResolvedValue({status:'proximity',radius:250,area:{lat:-8.9,lon:13.2}});await show();const post=await connectMap();expect(watch).not.toHaveBeenCalled();expect(post.mock.lastCall?.[0]).toMatchObject({type:'locaccess-lease',precision:'area',point:{lat:-8.9,lon:13.2}});
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Activar localização e verificar proximidade'})));expect(watch).toHaveBeenCalledOnce();
 await act(async()=>window.dispatchEvent(new Event('offline')));expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);cleanup();expect(clear).toHaveBeenCalledWith(1);
});
it('checks authorization again before opening Google Maps',async()=>{
 api.call.mockResolvedValueOnce({status:'proximity',radius:250,area:{lat:-8.9,lon:13.2},hasExternalRoute:true})
  .mockResolvedValueOnce({status:'denied'});
 const navigate=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 try {
  await show();
  fireEvent.click(screen.getByText('Formas de lá chegar'));
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Google Maps'})));
  expect(api.call).toHaveBeenLastCalledWith('external_route',{handle:'test'});
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('O percurso no Google Maps já não está disponível');
 } finally {
  navigate.mockRestore();
 }
});
it('expires the approximate area at the server deadline even when renewal hangs',async()=>{
 // Both the page and the embedded-map parent obtain their own server lease.
 api.call.mockResolvedValue({status:'proximity',area:{lat:-8.9,lon:13.2},radius:250,expiresAt:new Date(Date.now()+7000).toISOString(),offlineContinuation:'permitted'});
 await show();const post=await connectMap();expect(post.mock.lastCall?.[0]).toMatchObject({type:'locaccess-lease',precision:'area',radius:250});
 api.call.mockImplementation(()=>new Promise(()=>{}));
 await act(async()=>vi.advanceTimersByTimeAsync(7000));
 expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
});
it.each(['ready','proximity'])('clears the previous %s map lease immediately when a manual retry hangs',async status=>{
 api.call.mockResolvedValue({status,point:{lat:-8.9,lon:13.2},area:{lat:-8.9,lon:13.2},radius:250,expiresAt:new Date(Date.now()+20000).toISOString()});
 await show();const post=await connectMap();expect(post.mock.lastCall?.[0]).toMatchObject({type:'locaccess-lease',precision:status==='ready'?'exact':'area'});
 api.call.mockImplementation(()=>new Promise(()=>{}));
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Verificar novamente'})));
 expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
 const replacement=await connectMap();expect(replacement.mock.calls.some(([message])=>message.type==='locaccess-lease')).toBe(false);
 expect(screen.getAllByRole('status')[0]).toHaveTextContent('A verificar a autorização');
 expect(screen.queryByRole('button',{name:'Activar localização e verificar proximidade'})).toBeNull();
 await act(async()=>vi.advanceTimersByTimeAsync(20001));
 expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
 expect(replacement.mock.calls.some(([message])=>message.type==='locaccess-lease')).toBe(false);
});
it('clears page status offline while the map retains only its explicitly permitted lease',async()=>{
 api.call.mockResolvedValue({status:'proximity',area:{lat:-8.9,lon:13.2},radius:250,expiresAt:new Date(Date.now()+20000).toISOString(),offlineContinuation:'permitted'});
 await show();const post=await connectMap();expect(post.mock.lastCall?.[0]).toMatchObject({type:'locaccess-lease',precision:'area',offlineContinuation:'permitted'});
 const calls=api.call.mock.calls.length,sent=post.mock.calls.length;
 await act(async()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'))});
 expect(screen.getAllByRole('status')[0]).toHaveTextContent('Consulta pausada');
 await act(async()=>vi.advanceTimersByTimeAsync(5000));expect(api.call).toHaveBeenCalledTimes(calls);expect(post).toHaveBeenCalledTimes(sent);
 await act(async()=>vi.advanceTimersByTimeAsync(15000));expect(post).toHaveBeenLastCalledWith({type:'locaccess-clear',audience},origin);
});
it.each([false,true])('hides restricted integrations while preserving NJILA (loading=%s)',async loading=>{
 Object.assign(integrations,{googleMaps:loading,maguela:loading,loading});
 api.call.mockResolvedValue({status:'proximity',radius:250,area:{lat:-8.9,lon:13.2},hasExternalRoute:true});
 await show();
 expect(screen.getByTitle('NJILA')).toHaveAttribute('src',expect.stringContaining('purpose=locaccess'));
 expect(screen.queryByText('Formas de lá chegar')).toBeNull();
 expect(screen.queryByText('Recolha MAGUELA')).toBeNull();
 expect(api.call.mock.calls.every(([action])=>action==='visit')).toBe(true);
});
it('does not open Google Maps when its permission is revoked during the authorization request',async()=>{
 let finish!:(value:unknown)=>void;
 api.call.mockResolvedValueOnce({status:'proximity',radius:250,area:{lat:-8.9,lon:13.2},hasExternalRoute:true})
  .mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
 const navigate=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 try{
  const view=await show();fireEvent.click(screen.getByText('Formas de lá chegar'));
  fireEvent.click(screen.getByRole('button',{name:'Google Maps'}));
  integrations.googleMaps=false;view.rerender(visitView());
  await act(async()=>finish({status:'ready',entryPoint:{lat:-8.8,lon:13.3},expiresAt:new Date(Date.now()+20000).toISOString()}));
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.queryByText('Formas de lá chegar')).toBeNull();
  expect(screen.getByTitle('NJILA')).toHaveAttribute('src',expect.stringContaining('purpose=locaccess'));
 }finally{navigate.mockRestore();}
});
