import { MeetingNotes } from './MeetingNotes';
import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { uiText } from '@/i18n/ui-copy';
import { changed, type Clip, listClips, removeClip } from './archive';

async function shareOriginal(blob: Blob, name: string) {
  if (!blob.size) return uiText("O ficheiro está vazio.");
  try {
    const type = blob.type.split(';')[0].trim();
    const file = new File([blob], name, { type });
    const data = { files: [file] };
    if (typeof navigator.share !== 'function' ||
        (typeof navigator.canShare === 'function' && !navigator.canShare(data))) {
      return uiText("A partilha deste ficheiro não está disponível nesta versão. O original continua na aplicação.");
    }
    await navigator.share(data);
    return '';
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return '';
    return uiText("Não foi possível partilhar. O original continua na aplicação.");
  }
}

function Player({ owner, clip }: { owner: string; clip: Clip }) {
  const [duration, setDuration] = useState(0);
  const measure = (v: HTMLMediaElement) => {
    if (Number.isFinite(v.duration) && v.duration > 0) setDuration(Math.round(v.duration));
  };
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  useEffect(() => {
    setDuration(0);
    const src = URL.createObjectURL(clip.blob);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [clip]);
  const audio = clip.blob.type.startsWith('audio');
  const ext = clip.blob.type.includes('mp4') ? audio ? 'm4a' : 'mp4' : 'webm';
  const name = 'MOKUBICO-' + clip.date + (clip.segments ? '-recuperado' : '') + '.' + ext;
  return <article className="space-y-2 border-t py-3">
    <p>{clip.title} · {new Date(clip.date).toLocaleString()}</p>
    {clip.segments && <p>{uiText("Cópia reconstruída a partir de segmentos locais")} · {clip.segments}</p>}
    {duration > 0 && <p>{uiText("Duração")} · {Math.floor(duration/60)}:{String(duration%60).padStart(2,'0')}</p>}
    {clip.blob.size < 64 ? <p role="alert">{uiText("Ficheiro incompleto. Sem conteúdo reproduzível.")}</p> :
      clip.partial && <p role="status">{uiText("Gravação parcial ou por validar. Verifica a reprodução e guarda o original.")}</p>}
    {clip.blob.size >= 64 && url && (audio ? <audio controls onDurationChange={e => measure(e.currentTarget)} onLoadedMetadata={e => measure(e.currentTarget)} className="w-full" src={url}/> :
      <video controls onDurationChange={e => measure(e.currentTarget)} onLoadedMetadata={e => measure(e.currentTarget)} playsInline preload="metadata" className="w-full max-h-60" src={url}/>)}
    <p className="text-sm">{ext.toUpperCase()} · {clip.blob.size.toLocaleString()} bytes</p>
    <button type="button" disabled={busy} className="p-2 text-primary underline" onClick={async () => {
      setMessage('');
      setBusy(true);
      try { setMessage(await shareOriginal(clip.blob, name)); }
      finally { setBusy(false); }
    }}>{uiText("Partilhar / Guardar em Ficheiros")}</button>
    {message && <p role="status">{message}</p>}
    <div className="flex justify-between">
      <a className="p-2 text-primary underline" download={name} href={url}>{uiText("Descarregar")}</a>
      <button className="p-2 text-destructive" onClick={() => {
        if (confirm(clip.segments ? uiText("Apagar todos os segmentos desta cópia recuperada?") : uiText("Apagar esta gravação deste dispositivo?"))) {
          void removeClip(owner, clip).catch(() => alert(uiText("Não foi possível apagar a gravação.")));
        }
      }}>{uiText("Apagar")}</button>
    </div>
    <MeetingNotes owner={owner} clip={clip}/>
  </article>;
}

function Library({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false);
  const [scan, setScan] = useState(0);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof listClips>>>();
  useEffect(() => {
    if (!open) return;
    let active = true;
    let generation = 0;
    const load = () => {
      const current = ++generation;
      setReading(true);
      setFailed(false);
      void listClips(owner, scan > 0).then(d => {
        if (active && current === generation) setData(d);
      }).catch(() => {
        if (active && current === generation) setFailed(true);
      }).finally(() => {
        if (active && current === generation) setReading(false);
      });
    };
    load();
    window.addEventListener(changed, load);
    return () => { active = false; window.removeEventListener(changed, load); };
  }, [owner, open, scan]);
  return <details className="rounded-xl border p-3 text-sm" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{uiText("As minhas gravações")}</summary>
    {open && <>
      <p className="py-2">{uiText("Só neste dispositivo. Descarrega as gravações antes de limpar os dados da aplicação.")}</p>
      <button type="button" className="py-3 text-primary underline" onClick={() => setScan(n => n+1)}>
        {uiText("Procurar gravações interrompidas")}
      </button>
      {reading && <p role="status">{uiText("A verificar os ficheiros e segmentos deste dispositivo…")}</p>}
      {scan > 0 && !reading && data && <p>{uiText("Sessões com segmentos locais")} · {data.sessions}</p>}
      {(failed || !!data?.errors) && <p role="alert">{uiText("Não foi possível ler todos os dados locais. Tenta novamente sem apagar os dados da aplicação.")}</p>}
      {!!data?.gaps && <p role="alert">{uiText("Faltam segmentos. Só é possível reconstruir a parte contínua desde o início.")}</p>}
      {data?.volatile && <p role="alert">{uiText("Há gravações temporárias. Descarrega-as antes de fechar.")}</p>}
      {!reading && !failed && !data?.errors && !data?.gaps && data?.clips.length === 0 && <p>{uiText("Ainda não existem gravações guardadas.")}</p>}
      {data?.clips.map(c => <Player key={c.id + (c.segments ? '-parts' : '-file')} owner={owner} clip={c}/>)}
    </>}
  </details>;
}

export function MyClips() {
  const { user } = useAuth();
  return user ? <Library key={user.id} owner={user.id}/> : null;
}
