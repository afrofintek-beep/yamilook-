import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import { JWT } from "npm:google-auth-library@9.15.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"};
const reply=(status:number,data:object)=>Response.json(data,{status,headers});
const project="kosolola-android-staging";
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply(405,{error:"method"});
 try{
 const url=Deno.env.get("SUPABASE_URL");
 if(url!=="https://dvagmwmmuvheexhgtbys.supabase.co")return reply(403,{error:"wrong_environment"});
 const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const jwt=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!jwt)return reply(401,{error:"authentication"});
 const {data:{user},error}=await db.auth.getUser(jwt);
 if(error||!user)return reply(401,{error:"authentication"});
 const body=await req.json().catch(()=>null);
 const token=body?.token;
 if(body?.app!=="com.kosolola.app.preview"||body?.owner!==user.id||typeof token!=="string"||!/^[A-Za-z0-9_:.%-]{32,4096}$/.test(token))return reply(400,{error:"invalid_registration"});
 const table=db.from("kosolola_preview_devices");
 if(body.action==="remove"){
 const {error}=await table.delete().eq("token",token).eq("user_id",user.id);
 return reply(error?500:200,{removed:!error});
 }
 if(body.action!=="register")return reply(400,{error:"action"});
 const raw=Deno.env.get("KOSOLOLA_FCM_SERVICE_ACCOUNT");
 if(!raw)return reply(503,{error:"sender_unconfigured"});
 const key=JSON.parse(raw);
 if(key.project_id!==project||!key.client_email?.endsWith("@"+project+".iam.gserviceaccount.com"))return reply(503,{error:"sender_project"});
 const client=new JWT({email:key.client_email,key:key.private_key,scopes:["https://www.googleapis.com/auth/firebase.messaging"]});
 const access=await client.getAccessToken();
 if(!access.token)return reply(503,{error:"sender_auth"});
 const response=await fetch("https://fcm.googleapis.com/v1/projects/"+project+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+access.token,"Content-Type":"application/json"},body:JSON.stringify({validate_only:true,message:{token,data:{type:"registration_check"}}}),signal:AbortSignal.timeout(8000)});
 if(!response.ok)return reply(502,{error:"fcm_validation",status:response.status});
 const save=await table.upsert({token,user_id:user.id,updated_at:new Date().toISOString()});
 return reply(save.error?500:200,{registered:!save.error});
 }catch{return reply(503,{error:"registration_failed"});}
});