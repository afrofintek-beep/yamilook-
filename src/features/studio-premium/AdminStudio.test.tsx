// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import AdminStudio from './AdminStudio';
const m=vi.hoisted(()=>({access:vi.fn(),pages:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'admin'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
vi.mock('@/lib/admin-user-search',async(importOriginal)=>({...await importOriginal<typeof import('@/lib/admin-user-search')>(),loadAdminPages:m.pages}));
vi.mock('./access',()=>({studioPilot:true,studioAccess:m.access}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('finds an account without an existing grant and submits its selected ID',async()=>{
 m.access.mockImplementation(async(op)=>op==='status'?{admin:true}:{rows:[]});
 m.pages.mockResolvedValue([{id:'test-1',display_name:'Ana Teste',username:'ana',email:'ana@example.invalid',avatar_url:null},{id:'test-2',display_name:'Manuel Teste',username:'manuel',email:null,avatar_url:null}]);
 vi.spyOn(window,'confirm').mockReturnValue(true);
 render(<AdminStudio/>);
 const search=await screen.findByPlaceholderText('Nome, @utilizador ou e-mail');
 await screen.findByText('Ana Teste');
 fireEvent.change(search,{target:{value:'@ana'}});
 expect(screen.queryByText('Manuel Teste')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/Ana Teste/}));
 fireEvent.change(screen.getByLabelText('Motivo'),{target:{value:'Ensaio'}});
 fireEvent.click(screen.getByRole('button',{name:'Aplicar decisão'}));
 await waitFor(()=>expect(m.access).toHaveBeenCalledWith('decide',{target:'test-1',state:'approved',plan:'trial',days:30,reason:'Ensaio'}));
});
it('does not load the directory without administrator status',async()=>{
 m.access.mockImplementation(async(op)=>op==='status'?{admin:false}:{rows:[]});
 render(<AdminStudio/>);
 await screen.findByText('Não foi possível carregar os utilizadores.');
 expect(m.pages).not.toHaveBeenCalled();
 expect(screen.getByRole('button',{name:'Aplicar decisão'})).toBeDisabled();
});
