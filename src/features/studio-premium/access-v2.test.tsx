// @vitest-environment jsdom
import {renderHook,cleanup} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
import {useStudioAccess} from './access';
const query=vi.hoisted(()=>vi.fn());
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'user'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
vi.mock('@tanstack/react-query',()=>({useQuery:query}));
afterEach(cleanup);
it.each([
  [true,'none',null,null,true,true],
  [false,'approved','trial','2099-01-01',true,true],
  [false,'approved','courtesy','2099-01-01',true,true],
  [false,'pending',null,null,false,false],
  [false,'revoked','trial','2099-01-01',true,false],
  [false,'approved','trial','2000-01-01',true,false],
  [false,'approved','trial','2099-01-01',false,false],
  [false,'approved','premium','2099-01-01',true,false],
])('validates admin=%s state=%s plan=%s expires=%s server=%s',(admin,state,plan,expires_at,allowed,expected)=>{
  query.mockReturnValue({data:{admin,state,plan,expires_at,allowed}});
  expect(renderHook(()=>useStudioAccess()).result.current.allowed).toBe(expected);
});
it('denies access on failed refresh even with cached approval',()=>{
  query.mockReturnValue({isError:true,data:{admin:true,allowed:true}});
  expect(renderHook(()=>useStudioAccess()).result.current.allowed).toBe(false);
});
