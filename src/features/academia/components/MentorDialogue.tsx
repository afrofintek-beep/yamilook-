import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useRefreshMentors } from '../hooks/useMentorGovernance';
import { uiText } from '@/i18n/ui-copy';

export const stages: Record<string,string> = {
  // Getters: read at render time, so the labels follow a language change.
  get review() { return uiText('Em análise'); },
  get clarify() { return uiText('Informação adicional solicitada'); },
  get interview() { return uiText('Entrevista proposta'); },
  get reserve() { return uiText('Em reserva'); },
};
const labels: Record<string,string> = {
  get review() { return stages.review; },
  get clarify() { return stages.clarify; },
  get interview() { return stages.interview; },
  get reserve() { return stages.reserve; },
  get message() { return uiText('Mensagem da Academia'); },
  get reply() { return uiText('Resposta do candidato'); },
  get apply() { return uiText('Candidatura recebida'); },
  get approve() { return uiText('Candidatura aprovada'); },
  get reject() { return uiText('Candidatura recusada'); },
};

export function MentorDialogue({ id, admin=false, pending }: { id:string; admin?:boolean; pending:boolean }) {
  const [open,setOpen] = useState(!admin);
  const [action,setAction] = useState(admin ? 'clarify' : 'reply');
  const [body,setBody] = useState('');
  const [date,setDate] = useState('');
  const [room,setRoom] = useState('');
  const refresh = useRefreshMentors();
  const history = useQuery({
    queryKey:['mentor-audit',id,'dialogue',admin], enabled:open, refetchInterval:open ? 30000 : false,
    queryFn:async()=>{
      const {data,error}=await supabase.from('academia_mentor_audit').select('id,action,reason,created_at')
        .eq('mentor_id',id).order('created_at',{ascending:false}).limit(100);
      if(error) throw error;
      return data.filter(row=>Object.prototype.hasOwnProperty.call(labels,row.action));
    }
  });
  const send = useMutation({
    mutationFn:async()=>{
      let message=body.trim();
      if(action==='interview'){
        if(!(Date.parse(date)>Date.now()) || !/^[a-zA-Z0-9_-]+$/.test(room)) throw Error();
        message += '\n'+new Date(date).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})+' (Luanda)\n/mokubico/conversa/'+room;
      }
      const api=supabase as unknown as {rpc:(name:string,args:Record<string,string>)=>Promise<{error:unknown}>};
      const {error}=await api.rpc('mentor_dialogue',{p_user:id,p_action:action,p_message:message});
      if(error) throw error;
    },
    onSuccess:async()=>{setBody('');setDate('');setRoom('');await refresh();}
  });
  const phase=history.data?.find(r=>r.action in stages || r.action==='apply');
  return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-xl border p-3 text-sm">
    <summary className="cursor-pointer font-semibold">{admin?uiText('Comunicar com o candidato'):uiText('A minha candidatura')}</summary>
    {open && <div className="mt-3 space-y-3">
      {history.isLoading && <p>{uiText('A carregar…')}</p>}
      {history.isError && <Button onClick={()=>history.refetch()}>{uiText('Tentar novamente')}</Button>}
      {pending && <p className="font-medium">{(phase && stages[phase.action]) || uiText('Candidatura recebida. Aguarda avaliação.')}</p>}
      <div aria-live="polite" className="max-h-72 overflow-auto space-y-2">
        {history.data?.map(r=>{
          const link=r.action==='interview' && r.reason?.match(/\n(\/mokubico\/conversa\/[\w-]+)$/);
          return <article key={r.id} className="rounded-lg bg-muted p-3 break-words">
            <strong>{labels[r.action]}</strong> · {new Date(r.created_at).toLocaleString()}
            <p className="whitespace-pre-wrap">{link?r.reason?.replace(link[0],''):r.reason}</p>
            {link && <Link className="underline" to={link[1]}>{uiText('Entrar no MOKUBICO')}</Link>}
          </article>;
        })}
      </div>
      {pending && <fieldset disabled={send.isPending} className="min-w-0 space-y-2">
        <Link className="block underline" to="/">{uiText('Abrir KOSOLOLA')}</Link>
        {admin && <select aria-label={uiText('Acção')} className="w-full rounded border bg-background p-2" value={action} onChange={e=>setAction(e.target.value)}>
          {[...Object.keys(stages),'message'].map(k=><option value={k} key={k}>{labels[k]}</option>)}
        </select>}
        {action==='interview' && <>
          <Link className="block underline" target="_blank" to="/mokubico">{uiText('Criar sala no MOKUBICO e convidar o candidato')}</Link>
          <label>{uiText('Data e hora local')}<input className="block w-full bg-background" type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></label>
          <input className="w-full border bg-background p-2" placeholder={uiText('Cole o link da sala')} value={room} onChange={e=>setRoom(e.target.value.trim().split('/mokubico/conversa/').pop()!.split(/[?#]/)[0])}/>
        </>}
        <textarea className="w-full rounded border bg-background p-2" maxLength={1200} rows={3} placeholder={admin?uiText('Indique o próximo passo ao candidato'):uiText('Responder à Academia')} value={body} onChange={e=>{send.reset();setBody(e.target.value);}}/>
        <Button type="button" disabled={!body.trim() || send.isPending} onClick={()=>send.mutate()}>{admin?uiText('Enviar ao candidato'):uiText('Enviar resposta')}</Button>
        {send.isError && <p role="alert">{uiText('Envio falhou. Verifique os dados e o estado da candidatura.')}</p>}
        {send.isSuccess && <p role="status">{uiText('Mensagem registada.')}</p>}
      </fieldset>}
    </div>}
  </details>;
}
