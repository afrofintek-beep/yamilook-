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
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(clip.blob);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [clip]);
  const audio = clip.blob.type.startsWith('audio');
  const ext = clip.blob.type.includes('mp4') ? audio ? 'm4a' : 'mp4' : 'webm';
  const name = 'MOKUBICO-' + clip.date + '.' + ext;
  return <article className="space-y-2 border-t py-3">
    <p>{clip.title} · {new Date(clip.date).toLocaleString()}</p>
    {clip.blob.size < 64 ? <p role="alert">{uiText("Ficheiro incompleto. Sem conteúdo reproduzível.")}</p> :
      clip.partial && <p role="status">{uiText("Gravação parcial ou por validar. Verifica a reprodução e guarda o original.")}</p>}
    {clip.blob.size >= 64 && url && (audio ? <audio controls className="w-full" src={url}/> :
      <video controls playsInline preload="metadata" className="w-full max-h-60" src={url}/>)}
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
        if (confirm(uiText("Apagar esta gravação deste dispositivo?"))) {
          void removeClip(owner, clip).catch(() => alert(uiText("Não foi possível apagar a gravação.")));
        }
      }}>{uiText("Apagar")}</button>
    </div>
    <MeetingNotes owner={owner} clip={clip}/>
  </article>;
}

function Library({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof listClips>>>();
  useEffect(() => {
    if (!open) return;
    let active = true;
    let generation = 0;
    const load = () => {
      const current = ++generation;
      void listClips(owner).then(d => { if (active && current === generation) setData(d); });
    };
    load();
    window.addEventListener(changed, load);
    return () => { active = false; window.removeEventListener(changed, load); };
  }, [owner, open]);
  return <details className="rounded-xl border p-3 text-sm" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{uiText("As minhas gravações")}</summary>
    {open && <>
      <p className="py-2">{uiText("Só neste dispositivo. Descarrega as gravações antes de limpar os dados da aplicação.")}</p>
      {data?.volatile && <p role="alert">{uiText("Há gravações temporárias. Descarrega-as antes de fechar.")}</p>}
      {data?.clips.length === 0 && <p>{uiText("Ainda não existem gravações guardadas.")}</p>}
      {data?.clips.map(c => <Player key={c.id} owner={owner} clip={c}/>)}
    </>}
  </details>;
}

export function MyClips() {
  const { user } = useAuth();
  return user ? <Library key={user.id} owner={user.id}/> : null;
}
