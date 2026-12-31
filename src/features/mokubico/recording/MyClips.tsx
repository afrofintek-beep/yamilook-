import { MeetingNotes } from './MeetingNotes';
import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { uiText } from '@/i18n/ui-copy';
import { archiveKey, type RecordingSpace, changed, type Clip, listClips, removeClip } from './archive';

type LibraryProps = { owner: string; space: RecordingSpace };

function Player({ owner, space, clip }: LibraryProps & { clip: Clip }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(clip.blob);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [clip]);
  const audio = clip.blob.type.startsWith('audio');
  const ext = clip.blob.type.includes('mp4') ? audio ? 'm4a' : 'mp4' : 'webm';
  return <article className="space-y-2 border-t py-3">
    <p>{clip.title} · {new Date(clip.date).toLocaleString()}</p>
    {url && (audio ? <audio controls className="w-full" src={url}/> :
      <video controls playsInline preload="metadata" className="w-full max-h-60" src={url}/>)}
    <div className="flex justify-between">
      <a className="p-2 text-primary underline" download={space + '-' + clip.date + '.' + ext} href={url}>{uiText("Descarregar")}</a>
      <button className="p-2 text-destructive" onClick={() => {
        if (confirm(uiText("Apagar esta gravação deste dispositivo?"))) {
          void removeClip(archiveKey(owner, space), clip).catch(() => alert(uiText("Não foi possível apagar a gravação.")));
        }
      }}>{uiText("Apagar")}</button>
    </div>
    <MeetingNotes owner={owner} space={space} clip={clip}/>
  </article>;
}

function Library({ owner, space }: LibraryProps) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof listClips>>>();
  useEffect(() => {
    if (!open) return;
    let active = true;
    const load = () => void listClips(archiveKey(owner, space)).then(d => { if (active) setData(d); });
    load();
    window.addEventListener(changed, load);
    return () => { active = false; window.removeEventListener(changed, load); };
  }, [owner, space, open]);
  return <details className="rounded-xl border p-3 text-sm" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{uiText("As minhas gravações")}</summary>
    {open && <>
      <p className="py-2">{uiText("Só neste dispositivo. Descarrega as gravações antes de limpar os dados da aplicação.")}</p>
      {data?.volatile && <p role="alert">{uiText("Há gravações temporárias. Descarrega-as antes de fechar.")}</p>}
      {data?.clips.length === 0 && <p>{uiText("Ainda não existem gravações guardadas.")}</p>}
      {data?.clips.map(c => <Player key={c.id} owner={owner} space={space} clip={c}/>)}
    </>}
  </details>;
}

export function MyClips({ space = 'MOKUBICO' }: { space?: RecordingSpace }) {
  const { user } = useAuth();
  return user ? <Library key={archiveKey(user.id, space)} owner={user.id} space={space}/> : null;
}
