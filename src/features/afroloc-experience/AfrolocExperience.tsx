import {uiText,uiText as t,useUiLocale} from '@/i18n/ui-copy';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { AFROLOC_ORIGIN, AFROLOC_EXPERIENCE_URL, parseExperienceRequest } from './protocol';
import DeleteTemporaryAddress from './DeleteTemporaryAddress';
/** The child receives operation results only, never passwords or session credentials. */
export default function AfrolocExperience() {
 const locale=useUiLocale();
 const { user, profile } = useAuth();
 if (!user) return null;
 if (profile?.country_code?.trim().toUpperCase() !== 'AO') return <main className="p-6"><Link to="/settings">{t("Voltar à Yamilook")}</Link><p>{t("Esta experiência está disponível para contas com Angola seleccionado como país.")}</p></main>;
 return <AddressWorkspace key={user.id} locale={locale}/>;
}

function AddressWorkspace({ locale }: { locale: string }) {
 const navigate=useNavigate();
 const requestedMap=useLocation().state?.afrolocMapAddressId;
 const frame = useRef<HTMLIFrameElement>(null);
 const [frameVersion, setFrameVersion] = useState(0);
 useEffect(() => {
  let active = true, mapOpened=false;
  const pending = new Set<string>();
  const receive = async (event: MessageEvent) => {
   if (event.origin !== AFROLOC_ORIGIN || event.source !== frame.current?.contentWindow) return;
   const request = parseExperienceRequest(event.data);
   if (!request || pending.has(request.id) || pending.size >= 8) return;
   if (request.action === 'open-card') {
    frame.current?.contentWindow?.postMessage({type:'yamilook-afroloc-response',id:request.id,data:{ok:true}},AFROLOC_ORIGIN);
    navigate('/afroloc/cartao',{state:{afrolocAddressId:request.data.id}});
    return;
   }
   pending.add(request.id);
   try {
    const { data: result, error } = await supabase.functions.invoke('afroloc-experience', { body: { action: request.action, data: request.data } });
    if (!active || event.source !== frame.current?.contentWindow) return;
    const data = request.action === 'list' && Array.isArray(result?.addresses)
      ? { ...result, addresses: result.addresses.filter((address: { status: string }) => address.status !== 'closed') }
      : result;
    frame.current?.contentWindow?.postMessage({ type: 'yamilook-afroloc-response', id: request.id, ...(error ? { error: 'Não foi possível concluir. Verifique a sessão e tente novamente.' } : data?.error ? {error:data.error} : { data }) }, AFROLOC_ORIGIN);
    if(!error&&!mapOpened&&request.action==='list'&&typeof requestedMap==='string'&&Array.isArray(data?.addresses)&&data.addresses.some((a:{id:string})=>a.id===requestedMap)){
     mapOpened=true;frame.current?.contentWindow?.postMessage({type:'yamilook-afroloc-navigation',action:'map',id:requestedMap},AFROLOC_ORIGIN);
    }
   } catch {
    if (active && event.source === frame.current?.contentWindow) frame.current?.contentWindow?.postMessage({type:'yamilook-afroloc-response',id:request.id,error:'Serviço indisponível. Tente novamente.'}, AFROLOC_ORIGIN);
   } finally { pending.delete(request.id); }
  };
  window.addEventListener('message', receive);
  return () => { active = false; window.removeEventListener('message', receive); pending.clear(); };
 }, [navigate, requestedMap, frameVersion]);
 return <main className="flex h-dvh flex-col overflow-hidden">
  <nav className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm" style={{paddingTop:"max(12px, env(safe-area-inset-top))"}}>
   <Link to="/afroloc/cartao">← {uiText("O meu cartão AFROLOC")}</Link>
   <Link to="/settings">{uiText("Voltar à Yamilook")}</Link>
   <DeleteTemporaryAddress locale={locale} onDeleted={() => setFrameVersion(version => version + 1)}/>
  </nav>
  <p role="status" className={frameVersion ? 'px-3 pb-2 text-sm' : 'sr-only'}>{frameVersion > 0 && uiText('Endereço temporário apagado.')}</p>
  <iframe key={frameVersion} ref={frame} title={t("O meu endereço AFROLOC")} src={AFROLOC_EXPERIENCE_URL+'?lang='+encodeURIComponent(locale)} className="min-h-0 w-full flex-1 border-0" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" allow="geolocation https://app.afroloc.ao https://www.njilamaps.com; camera https://app.afroloc.ao https://www.njilamaps.com; accelerometer https://app.afroloc.ao https://www.njilamaps.com; gyroscope https://app.afroloc.ao https://www.njilamaps.com" />
 </main>;
}
