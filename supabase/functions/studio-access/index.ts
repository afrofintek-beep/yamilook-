import { createClient } from 'npm:@supabase/supabase-js@2.49.1';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(status:number, body:unknown)=>Response.json(body,{status,headers});
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers});
  if(req.method!=='POST')return reply(405,{error:'method'});
  const auth=req.headers.get('Authorization');
  if(!auth?.startsWith('Bearer '))return reply(401,{error:'authentication'});
  try {
    const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,
      {global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError}=await client.auth.getUser(auth.slice(7));
    if(authError||!user)return reply(401,{error:'authentication'});
    const live=await client.rpc('account_current_session_id');
    if(live.error||!live.data)return reply(401,{error:'session'});
    const input=await req.json();
    if(!input||typeof input!=='object')return reply(400,{error:'input'});
    const {op}=input;
    const role=await client.rpc('has_role',{_user_id:user.id,_role:'admin'});
    if(role.error)return reply(503,{error:'role'});
    const admin=role.data===true;
    if(op==='request'){
      const result=await client.from('studio_access').upsert({user_id:user.id,state:'pending'},{onConflict:'user_id',ignoreDuplicates:true});
      if(result.error)return reply(503,{error:'request'});
    } else if(op==='list'||op==='audit'){
      if(!admin)return reply(403,{error:'admin'});
      const page=Number(input.page??0);
      if(!Number.isSafeInteger(page)||page<0||page>10000)return reply(400,{error:'page'});
      const result=await client.from(op==='list'?'studio_access':'studio_access_audit').select('*')
        .order(op==='list'?'user_id':'id',{ascending:op==='list'}).range(page*50,page*50+49);
      if(result.error)return reply(503,{error:'read'});
      if(op==='list'&&result.data?.length){
        const profiles=await client.from('public_profiles').select('id,display_name,username').in('id',result.data.map(row=>row.user_id));
        if(profiles.error)return reply(503,{error:'profiles'});
        const byId=new Map((profiles.data??[]).map(row=>[row.id,row]));
        return reply(200,{rows:result.data.map(row=>({...row,...byId.get(row.user_id)}))});
      }
      return reply(200,{rows:result.data});
    } else if(op==='decide'){
      if(!admin)return reply(403,{error:'admin'});
      const {target,state,plan,days,reason}=input;
      if(typeof target!=='string'||!uuid.test(target)||!['approved','denied','suspended','revoked'].includes(state)||
        typeof reason!=='string'||reason.trim().length<1||reason.length>500)return reply(400,{error:'decision'});
      // Paid entitlements intentionally cannot be granted by this pilot API.
      if(state==='approved'&&(!['trial','courtesy'].includes(plan)||![7,30,90].includes(days)))return reply(400,{error:'plan'});
      const changes={state,plan:state==='approved'?plan:null,
        expires_at:state==='approved'?new Date(Date.now()+days*86400000).toISOString():null,reason:reason.trim()};
      const result=await client.from('studio_access').update(changes).eq('user_id',target).select('user_id').maybeSingle();
      if(result.error)return reply(503,{error:'decision'});
      if(!result.data){
        const inserted=await client.from('studio_access').insert({user_id:target,...changes});
        if(inserted.error)return reply(409,{error:'decision_retry'});
      }
      return reply(200,{ok:true});
    } else if(op!=='status')return reply(400,{error:'operation'});
    const result=await client.from('studio_access').select('state,plan,expires_at').eq('user_id',user.id).maybeSingle();
    if(result.error)return reply(503,{error:'status'});
    const row=result.data;
    const allowed=admin || row?.state==='approved'&&['trial','courtesy'].includes(row.plan)&&Date.parse(row.expires_at)>Date.now();
    return reply(200,{state:row?.state??'none',plan:row?.plan??null,expires_at:row?.expires_at??null,allowed,admin});
  } catch {return reply(503,{error:'unavailable'});}
});
