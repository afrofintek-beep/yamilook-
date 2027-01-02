import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';

export const studioPilot = import.meta.env.VITE_STUDIO_PREMIUM_PILOT !== 'false';
export type StudioStatus={state:'none'|'pending'|'approved'|'denied'|'suspended'|'revoked';plan:string|null;expires_at:string|null;allowed:boolean;admin:boolean};
export type StudioEntry={user_id:string;display_name?:string|null;username?:string|null;state:string;plan:string|null;expires_at:string|null;reason:string;changed_at:string};
export type StudioAudit={id:number;actor:string;subject:string;state:string;plan:string|null;reason:string;created_at:string};
export async function studioAccess<T>(op:string,args:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await supabase.functions.invoke('studio-access',{body:{...args,op}});
  if(error||!data||data.error)throw new Error('studio_access_unavailable');
  return data as T;
}
export function useStudioAccess(enabled=true){
  const {user}=useAuth();
  const q=useQuery({queryKey:['studio-access',user?.id,user?.last_sign_in_at],
    queryFn:()=>studioAccess<StudioStatus>('status'),enabled:studioPilot&&enabled&&!!user,
    staleTime:0,gcTime:0,retry:false,refetchOnWindowFocus:'always',refetchInterval:15000});
  const allowed=studioPilot&&enabled&&!!user&&!q.isError&&q.data?.allowed===true&&
    (q.data.admin===true || (q.data.state==='approved' && ['trial','courtesy'].includes(q.data.plan??'') && !!q.data.expires_at && Date.parse(q.data.expires_at)>Date.now()));
  return {...q,allowed};
}
