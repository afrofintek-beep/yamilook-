import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Clapperboard, Headphones, Images, Film, Captions, Radio, MonitorPlay, ShieldCheck, LockKeyhole, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import YamilookLogo from '@/components/brand/YamilookLogo';
import BottomNav from '@/components/BottomNav';
import { useAuth } from '@/hooks/useAuth';
import { studioAccess, studioPilot, useStudioAccess } from './access';

const modules = [
  { Icon: MonitorPlay, title: 'Realização', detail: 'Câmaras e monitores de programa' },
  { Icon: Headphones, title: 'Bastidores', detail: 'Comunicação e teleponto digital' },
  { Icon: Images, title: 'Mediateca', detail: 'Grafismo e conteúdos visuais' },
  { Icon: Film, title: 'Pós-produção', detail: 'Gravações e edição' },
  { Icon: Captions, title: 'Revisão editorial', detail: 'Transcrição, revisão e legendas' },
  { Icon: Radio, title: 'Transmissão', detail: 'Ensaio de emissão em directo' },
];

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
  return <div className="flex h-screen-safe min-w-0 flex-col overflow-hidden bg-background text-foreground pb-[calc(5rem+env(safe-area-inset-bottom,0px)+1rem)]">
    <header className="glass-nav relative z-30 shrink-0 safe-top px-4">
      <div className="mx-auto flex min-h-16 max-w-4xl items-center gap-3">
        <Button asChild variant="ghost" size="icon" className="shrink-0"><Link to="/mokubico" aria-label="Voltar ao MOKUBICO"><ArrowLeft/></Link></Button>
        <div className="min-w-0 flex-1"><h1 className="font-semibold tracking-tight">ONJANGO Studio 2.0</h1><p className="text-xs text-muted-foreground">MOKUBICO · Premium</p></div>
        <YamilookLogo size="sm" showTagline={false} animate={false} className="shrink-0"/>
      </div>
    </header>
    <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-5">
        <Card className="overflow-hidden">
          <CardHeader className="gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Clapperboard size={25} aria-hidden="true"/></div>
              <Badge variant="outline" className="border-primary/40 text-foreground">Premium</Badge>
            </div>
            <CardTitle className="text-2xl leading-tight">O teu estúdio de produção</CardTitle>
            <CardDescription>Realiza, grava e edita os teus programas dentro da YAMILOOK.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!studioPilot?<div className="flex gap-3 rounded-xl bg-muted p-3 text-sm"><LockKeyhole className="h-5 w-5 shrink-0 text-muted-foreground"/><p>O piloto ainda não está activo.</p></div>:q.isError?<><p role="alert" className="text-sm text-destructive">Não foi possível verificar a autorização.</p><Button onClick={()=>void q.refetch()} variant="outline">Tentar novamente</Button></>:!q.data?<p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>A verificar autorização…</p>:<>
              <div className="flex items-start gap-3 rounded-xl bg-muted p-3">
                {q.allowed?<ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary"/>:<LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"/>}
                <div className="min-w-0"><h2 className="font-semibold text-sm">{q.allowed?'Acesso autorizado':q.data.state==='approved'?'Acesso expirado ou inactivo':labels[q.data.state]}</h2>
                  {q.data.expires_at&&<p className="text-xs text-muted-foreground mt-1">Validade: {new Date(q.data.expires_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</p>}
                </div>
              </div>
              {q.allowed?<><Button asChild className="min-h-12 w-full"><Link to="/mokubico/sala">Abrir sala de produção <ArrowRight/></Link></Button><p className="text-sm text-muted-foreground">Cria uma conversa ou entra numa sala activa. O estúdio abre quando a chamada ligar.</p></>:q.data.state==='none'?<Button className="min-h-12 w-full" disabled={busy} onClick={()=>void request()}>{busy?'A enviar…':'Pedir acesso ao administrador'}</Button>:<p className="text-sm text-muted-foreground">Contacta a administração para renovar ou regularizar o acesso.</p>}
              {q.data.admin&&<Button asChild variant="outline" className="w-full"><Link to="/admin#studio">Gerir autorizações</Link></Button>}
              <p className="text-xs text-muted-foreground">Piloto por convite, sem cobrança. Os convidados mantêm o acesso habitual ao MOKUBICO.</p>
              {error&&<p role="alert" className="text-sm text-destructive">Não foi possível enviar o pedido. Tenta novamente.</p>}
            </>}
          </CardContent>
        </Card>
        {studioPilot&&q.allowed&&<section className="space-y-3" aria-labelledby="studio-modules">
          <div><h2 id="studio-modules" className="font-semibold">Módulos do estúdio</h2><p className="text-xs text-muted-foreground">Disponibilidade depende da versão e das funções em ensaio.</p></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {modules.map(({Icon,title,detail})=><Card key={title} className="flex items-start gap-3 p-4 shadow-none">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon size={19} aria-hidden="true"/></div>
              <div className="min-w-0"><h3 className="text-sm font-semibold">{title}</h3><p className="text-xs text-muted-foreground">{detail}</p></div>
            </Card>)}
          </div>
          <Button asChild variant="outline" className="w-full min-h-11"><Link to="/mokubico"><Film/>Abrir as minhas gravações</Link></Button>
        </section>}
      </div>
    </main>
    <BottomNav/>
  </div>;
}
