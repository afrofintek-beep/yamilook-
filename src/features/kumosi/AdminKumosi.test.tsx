import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, it, expect, vi } from 'vitest';
const mock=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
vi.mock('@/i18n/ui-copy',()=>({uiText:(s:string)=>s,useUiLocale:()=> 'pt'}));
import AdminKumosi from './AdminKumosi';
beforeEach(()=>vi.clearAllMocks());
it('requires the server role even when the route is reachable',async()=>{
 mock.rpc.mockResolvedValue({data:{admin:false,state:'none',allowed:false},error:null});
 render(<AdminKumosi/>);
 await screen.findByRole('alert');
 expect(mock.rpc).toHaveBeenCalledTimes(1);
 expect(screen.queryByRole('button',{name:'Aprovar por 30 dias'})).toBeNull();
});
it('loads the shared requests and audit, requires confirmation, and refreshes after approval',async()=>{
 const user_id='00000000-0000-4000-8000-000000000002';
 let approved=false;
 mock.rpc.mockImplementation(async(_:string,args:any)=>{
  if(args.op==='decide')approved=true;
  const data=args.op==='list'?[{user_id,display_name:'Pilot Tester',username:'pilot',state:approved?'approved':'pending',expires_at:approved?new Date(Date.now()+30*86400000).toISOString():null}]:args.op==='audit'?[]:{admin:true,state:'none',allowed:false};
  return {data,error:null};
 });
 render(<AdminKumosi/>);
 fireEvent.click(await screen.findByRole('button',{name:'Aprovar por 30 dias'}));
 expect(mock.rpc.mock.calls.some(c=>c[1].op==='decide')).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));
 await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('kumosi_access_action',expect.objectContaining({op:'decide',target:user_id,decision:'approved'})));
 await waitFor(()=>expect(screen.getAllByText('Acesso autorizado').length).toBeGreaterThan(1));
 expect(mock.rpc.mock.calls.filter(c=>c[1].op==='audit')).toHaveLength(2);
});
