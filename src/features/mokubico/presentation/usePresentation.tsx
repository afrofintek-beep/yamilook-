import { useEffect, useRef, useState } from 'react';
import type { Room } from 'livekit-client';
import { toast } from 'sonner';
import { accept, format, receive, sendDocument } from './files';
import { present } from './gallery';
import { available, native } from './native';

type Grant = () => Promise<{ url: string; token: string } | null>;
export function usePresentation(room: Room | null, host: string, sharing: boolean, grant: Grant) {
  const [incoming, setIncoming] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [casting, setCasting] = useState(false);
  const session = useRef<string>();
  const gallery = useRef<AbortController>();
  const owner = room?.localParticipant.identity === host;
  const cancel = () => {
    const id = session.current;
    session.current = undefined;
    if (id) void native.stop({ session: id }).catch(() => toast.error('Verifique a partilha na Central de controlo.'));
    gallery.current?.abort();
    gallery.current = undefined;
    setCasting(false);
    setBusy(false);
  };
  useEffect(() => {
    setIncoming(undefined);
    setOpen(false);
    if (!room) return;
    if (owner) {
      const subscription = available() ? native.addListener('ended', ({session: id}) => {
        if (session.current === id) { session.current = undefined; setCasting(false); }
      }) : undefined;
      return () => {
        cancel();
        void subscription?.then(handle => handle.remove()).catch(() => {});
      };
    }
    return receive(room, host, setIncoming, () => toast.error('Documento incompleto. Peça novo envio.'));
  }, [room, host, owner]);

  if (!room) return { controls: null, active: false, gallery: false };
  const render = () => {
    const style = 'min-h-10 rounded-full border px-3 py-2 font-semibold cursor-pointer';
    if (!owner) return incoming && <div className="flex flex-wrap items-center justify-center gap-2 p-2 text-xs">
      <span className="max-w-48 truncate">{incoming.name}</span>
      <button className={style} onClick={async () => {
        if (navigator.canShare?.({files:[incoming]})) {
          try { await navigator.share({files:[incoming]}); }
          catch (e) { if ((e as Error).name !== 'AbortError') toast.error('Não foi possível guardar.'); }
        } else {
          const link = document.createElement('a');
          link.download = incoming.name;
          link.href = URL.createObjectURL(incoming);
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        }
      }}>Guardar cópia</button>
      <button className={style} onClick={() => setIncoming(undefined)}>Dispensar</button>
    </div>;

    if (casting || gallery.current) return <div className="flex flex-wrap items-center justify-center gap-2 p-1 text-xs">
      <button className={style} onClick={cancel}>{sharing ? 'Parar apresentação' : 'Cancelar apresentação'}</button>
      {casting && sharing && <button className={style} onClick={() => void native.preview().catch(() => toast.error('Pré-visualização indisponível.'))}>Apresentar documento</button>}
    </div>;
    if (sharing) return null;
    const choose = async (file: File, media: boolean) => {
      if (busy) return;
      if (!media && (!format(file.name, file.size) || !room.remoteParticipants.size)) {
        toast.info('É necessário um participante e um PDF, DOCX, XLSX ou PPTX até 10 MB.');
        return;
      }
      if (!media && !window.confirm('Enviar uma cópia de “' + file.name + '” aos participantes presentes? Poderão guardá-la.')) return;
      setBusy(true);
      setOpen(false);
      try {
        if (media) {
          const active = gallery.current = new AbortController();
          await present(room, file, active.signal, () => { if (gallery.current === active) cancel(); });
        } else {
          await sendDocument(room, file);
          toast.success('Envio concluído. Confirme a recepção com os participantes.');
        }
      } catch { cancel(); toast.error('Não foi possível partilhar o ficheiro.'); }
      finally { setBusy(false); }
    };
    return <div className="flex flex-wrap items-center justify-center gap-2 p-1 text-xs">
      <button className={style} disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>
        {busy ? 'A enviar…' : open ? 'Fechar opções' : 'Partilhar conteúdo'}
      </button>
      {open && <>
        {available() && <button className={style} onClick={async () => {
          if (!window.confirm('O ecrã pode mostrar notificações e dados privados. Continuar para o selector do iPhone?')) return;
          const id = session.current = crypto.randomUUID();
          setCasting(true);
          setOpen(false);
          try {
            const credentials = await grant();
            if (session.current !== id) return;
            if (!credentials) throw Error('grant');
            await native.start({ ...credentials, session:id });
          } catch {
            if (session.current === id) { cancel(); toast.info('Partilha do iPhone cancelada ou indisponível.'); }
          }
        }}>Ecrã do iPhone e documentos</button>}
        {[true, false].map(media => <label key={String(media)} className={style + ' focus-within:ring-2'}>
          {media ? 'Fotografia ou vídeo sem som' : 'Enviar cópia do documento'}
          <input type="file" className="sr-only" accept={media ? 'image/*,video/*' : accept} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void choose(file, media);
          }} />
        </label>)}
      </>}
    </div>;
  };
  return { controls: render(), active: casting || !!gallery.current || busy, gallery: !!gallery.current };
}
