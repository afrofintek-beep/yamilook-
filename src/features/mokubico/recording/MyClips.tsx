import { MeetingNotes } from './MeetingNotes';
import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CreatePostSheet } from '@/components/feed/CreatePostSheet';
import { browserDownload, exportOriginal, originalFile, type ExportTarget, type SaveResult } from './export-original';
import { studioPilot, useStudioAccess } from '@/features/studio-premium/access';
import { useAuth } from '@/hooks/useAuth';
import { uiText } from '@/i18n/ui-copy';
import { changed, type Clip, listClips, removeClip, saveClip, playable } from './archive';
import { VideoEditor } from '@/components/feed/VideoEditor';
import { canEdit, editedClip } from './editedClip';

function exportMessage(result: SaveResult) {
  switch (result) {
    case 'empty': return uiText("O ficheiro está vazio.");
    case 'saved': return uiText("Cópia guardada e tamanho verificado. O original continua na aplicação.");
    case 'handed-off': return uiText("Conclui a operação no menu do sistema e confirma a cópia no destino escolhido.");
    case 'requested': return uiText("Descarga solicitada. Confirma a cópia nos ficheiros do navegador; o original continua na aplicação.");
    case 'cancelled': return uiText("Operação cancelada. O original continua na aplicação.");
    case 'unsupported': return uiText("A exportação deste ficheiro não está disponível nesta versão. O original continua na aplicação.");
    case 'failed': return uiText("Não foi possível exportar. O original continua na aplicação.");
  }
}

function Player({ owner, clip }: { owner: string; clip: Clip }) {
  const [duration, setDuration] = useState(0);
  const measure = (v: HTMLMediaElement) => {
    if (Number.isFinite(v.duration) && v.duration > 0) setDuration(Math.round(v.duration));
  };
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [options, setOptions] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const [publication, setPublication] = useState<File | null>(null);
  const [editing,setEditing]=useState<File|null>(null);
  const entitlement=useStudioAccess();
  const editorPilot=import.meta.env.VITE_STUDIO_EDITOR_PILOT==='true'&&(!studioPilot||entitlement.allowed);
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
  const native = Capacitor.isNativePlatform();
  const exportClip = async (preferSave = false) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const picker = (window as Window & { showSaveFilePicker?: ExportTarget['pick'] }).showSaveFilePicker;
      const result = await exportOriginal(clip.blob, name, {
        native,
        share: navigator.share?.bind(navigator),
        canShare: navigator.canShare?.bind(navigator),
        pick: picker?.bind(window),
        download: browserDownload,
      }, preferSave);
      setMessage(exportMessage(result));
      setAlternate(!native && !preferSave && result === 'failed');
    } finally { locked.current = false; setBusy(false); }
  };
  async function saveEdition(file:File){
    if(locked.current)return;
    locked.current=true;setBusy(true);setEditing(null);
    try{
      const copy=editedClip(clip,file,crypto.randomUUID(),Date.now());
      if(!await playable(file))throw Error('unplayable');
      const stored=await saveClip(owner,copy);
      setMessage(stored?uiText("Edição guardada como nova gravação. Original preservado."):uiText("Edição temporária. Exporta uma cópia antes de fechar. Original preservado."));
    }catch{setMessage(uiText("Não foi possível validar ou guardar a edição. O original continua intacto."));}
    finally{locked.current=false;setBusy(false);}
  }
  return <article className="space-y-2 border-t py-3">
    <p>{clip.title} · {new Date(clip.date).toLocaleString()}</p>
    {clip.sourceId && <p>{uiText("Versão editada · original separado")}</p>}
    {clip.segments && <p>{uiText("Cópia reconstruída a partir de segmentos locais")} · {clip.segments}</p>}
    {duration > 0 && <p>{uiText("Duração")} · {Math.floor(duration/60)}:{String(duration%60).padStart(2,'0')}</p>}
    {clip.blob.size < 64 ? <p role="alert">{uiText("Ficheiro incompleto. Sem conteúdo reproduzível.")}</p> :
      clip.partial && <p role="status">{uiText("Gravação parcial ou por validar. Verifica a reprodução e guarda o original.")}</p>}
    {clip.blob.size >= 64 && url && (audio ? <audio controls onDurationChange={e => measure(e.currentTarget)} onLoadedMetadata={e => measure(e.currentTarget)} className="w-full" src={url}/> :
      <video controls onDurationChange={e => measure(e.currentTarget)} onLoadedMetadata={e => measure(e.currentTarget)} playsInline preload="metadata" className="w-full max-h-60" src={url}/>)}
    <p className="text-sm">{ext.toUpperCase()} · {clip.blob.size.toLocaleString()} bytes</p>
    <button type="button" disabled={busy || !clip.blob.size} aria-expanded={options}
      className="w-full min-h-11 rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground"
      onClick={() => setOptions(v => !v)}>{uiText("Guardar ou partilhar")}</button>
    {options && <div className="space-y-2 rounded-lg border p-2">
      <button type="button" disabled={busy} className="w-full min-h-11 rounded-md border p-2"
        onClick={() => void exportClip()}>{busy ? uiText("A preparar…") : uiText("Guardar em Ficheiros, galeria ou partilhar")}</button>
      {alternate && <button type="button" disabled={busy} className="w-full min-h-11 rounded-md border p-2"
        onClick={() => void exportClip(true)}>{uiText("Tentar guardar no dispositivo")}</button>}
      {!audio && !clip.partial && !clip.segments && clip.blob.size >= 64 &&
        <button type="button" disabled={busy} className="w-full min-h-11 rounded-md border p-2" onClick={() => {
          if (confirm(uiText("Confirma que tens autorização dos participantes para publicar este vídeo. Poderás rever o vídeo e escolher a audiência antes de publicar."))) {
            setPublication(originalFile(clip.blob, name));
          }
        }}>{uiText("Publicar na YAMILOOK")}</button>}
    </div>}
    {editorPilot&&canEdit(clip)&&<button type="button" disabled={busy||!!publication||!!editing}
      className="w-full min-h-11 rounded-lg border p-2 font-semibold"
      onClick={()=>setEditing(originalFile(clip.blob,name))}>{uiText("Editar no ONJANGO STUDIO")}</button>}
    {editorPilot&&editing&&<VideoEditor file={editing} onCancel={()=>setEditing(null)} onSave={file=>void saveEdition(file)}/>}
    {message && <p role="status" aria-live="polite">{message}</p>}
    <button type="button" disabled={busy || !!publication || !!editing} className="block mx-auto min-h-11 p-2 text-destructive" onClick={() => {
      if (confirm(clip.segments ? uiText("Apagar todos os segmentos desta cópia recuperada?") : uiText("Apagar esta gravação deste dispositivo?"))) {
        void removeClip(owner, clip).catch(() => alert(uiText("Não foi possível apagar a gravação.")));
      }
    }}>{uiText("Apagar gravação")}</button>
    {publication && <CreatePostSheet open initialRecording={{ id: clip.id, file: publication }} onOpenChange={open => { if (!open) setPublication(null); }}/>}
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
      <p className="py-2">{uiText("Só neste dispositivo. Guarda uma cópia das gravações antes de limpar os dados da aplicação.")}</p>
      <button type="button" className="py-3 text-primary underline" onClick={() => setScan(n => n+1)}>
        {uiText("Procurar gravações interrompidas")}
      </button>
      {reading && <p role="status">{uiText("A verificar os ficheiros e segmentos deste dispositivo…")}</p>}
      {scan > 0 && !reading && data && <p>{uiText("Sessões com segmentos locais")} · {data.sessions}</p>}
      {(failed || !!data?.errors) && <p role="alert">{uiText("Não foi possível ler todos os dados locais. Tenta novamente sem apagar os dados da aplicação.")}</p>}
      {!!data?.gaps && <p role="alert">{uiText("Faltam segmentos. Só é possível reconstruir a parte contínua desde o início.")}</p>}
      {data?.volatile && <p role="alert">{uiText("Há gravações temporárias. Guarda uma cópia antes de fechar.")}</p>}
      {!reading && !failed && !data?.errors && !data?.gaps && data?.clips.length === 0 && <p>{uiText("Ainda não existem gravações guardadas.")}</p>}
      {data?.clips.map(c => <Player key={c.id + (c.segments ? '-parts' : '-file')} owner={owner} clip={c}/>)}
    </>}
  </details>;
}

export function MyClips() {
  const { user } = useAuth();
  return user ? <Library key={user.id} owner={user.id}/> : null;
}
