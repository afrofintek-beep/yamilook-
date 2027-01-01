import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { studioAccess, studioPilot, useStudioAccess } from './access';

export default function StudioHome(){
  const {user}=useAuth();
  return <StudioAccount key={user?.id??'signed-out'}/>;
}
function StudioAccount(){
  const q=useStudioAccess();
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  const labels={none:'Sem autorização',pending:'A aguardar aprovação',approved:'Autorização concedida',denied:'Pedido recusado',suspended:'Acesso suspenso',revoked:'Acesso revogado'};
  async function request(){
    setBusy(true);setError(false);
    try {await studioAccess('request');await q.refetch();}catch{setError(true);}finally{setBusy(false);}
  }
  return <main className="mx-auto max-w-3xl space-y-5 p-4 py-8 safe-top">
    <Link className="underline" to="/mokubico">← MOKUBICO</Link>
    <header className="rounded-2xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">YAMILOOK · Premium</p>
      <h1 className="text-2xl font-bold">ONJANGO Studio</h1>
      <p>Produção audiovisual, realização e edição de programas.</p>
    </header>
    {!studioPilot?<p>O piloto ainda não está activo.</p>:q.isError?<><p role="alert">Não foi possível verificar a autorização.</p><Button onClick={()=>void q.refetch()}>Tentar novamente</Button></>:!q.data?<p role="status">A verificar autorização…</p>:<>
      <section className="rounded-xl border p-4 space-y-3">
        <h2 className="font-semibold">{q.allowed?'Acesso autorizado':q.data.state==='approved'?'Acesso expirado ou inactivo':labels[q.data.state]}</h2>
        {q.data.expires_at&&<p>Validade: {new Date(q.data.expires_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</p>}
        {q.allowed?<><Button asChild><Link to="/mokubico">Abrir sala de produção</Link></Button><p>Escolhe uma sala, selecciona áudio e vídeo e activa o Modo Estúdio.</p></>:q.data.state==='none'?<Button disabled={busy} onClick={()=>void request()}>Pedir acesso ao administrador</Button>:<p>Contacta a administração para renovar ou regularizar o acesso.</p>}
        {q.data.admin&&<Button asChild variant="outline"><Link to="/admin#studio">Gerir autorizações</Link></Button>}
        <p className="text-sm text-muted-foreground">Piloto por convite, sem cobrança. Participantes convidados mantêm o acesso habitual ao MOKUBICO.</p>
        {error&&<p role="alert">Não foi possível enviar o pedido. Tenta novamente.</p>}
      </section>
      {q.allowed&&<section className="space-y-2"><h2 className="font-semibold">Módulos do estúdio</h2>
        {['Realização e monitores','Bastidores e teleponto','Grafismo e mediateca','Gravações e edição','Revisão editorial e legendas','Ensaio de transmissão'].map(label=><div key={label} className="rounded-lg border p-3">{label}<p className="text-xs text-muted-foreground">Disponibilidade depende da versão e das funções em ensaio.</p></div>)}
        <Button asChild variant="outline"><Link to="/mokubico">Abrir as minhas gravações</Link></Button>
      </section>}
    </>}
  </main>;
}
