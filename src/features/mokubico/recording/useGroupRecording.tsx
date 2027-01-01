import { useDirector } from './Director';
import { RemoteDirector } from './RemoteDirector';
import { processMeeting, minutesReady } from './service';
import { useEffect, useRef, useState } from 'react';
import { type Room } from 'livekit-client';
import { toast } from 'sonner';
import { useCallRecorder } from '@/hooks/useCallRecorder';
import { getSharedAudioContext } from '@/lib/audio-context';
import { uiText } from '@/i18n/ui-copy';
import { session, type View } from './session';
import { clearParts, journal, playable, saveClip } from './archive';
import type { Mode } from './media';

export function useGroupRecording(room: Room | null, hostId: string, title: string, count: number, sharing: boolean, exit?: { current: (() => Promise<void>) | null }) {

  const control = useRef<ReturnType<typeof session> | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [mode, setMode] = useState<Mode>('audio');
  const director = useDirector(room, (view?.mode ?? mode) === 'full' && sharing, !!view && view.phase !== 'pending');
  const { start, stop, update, pause } = useCallRecorder(director.composition);
  const [enabled, setEnabled] = useState(false);
  const [ai, setAi] = useState(false);
  const [voting, setVoting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [bytes, setBytes] = useState(0);
  const host = room?.localParticipant.identity === hostId;
  useEffect(() => {
    if (!host || view?.phase !== 'recording') return;
    const timer = setInterval(() => setSeconds(t => t + 1), 1000);
    return () => clearInterval(timer);
  }, [host, view?.phase]);
  useEffect(() => {
    let active = true;
    setAi(false);
    setEnabled(false);
    if (host && room) void minutesReady().then(ok => { if (active) setEnabled(ok); });
    return () => { active = false; };
  }, [host,room]);
  useEffect(() => {
    setView(null);
    if (!room || !hostId) return;
    const parts = journal(hostId, title, () => {
      toast.warning(uiText("Falhou a cópia de segurança local. Pára a gravação e guarda o original."));
    });
    let pendingSaves = 0;
    const controller = session(room, hostId, { start, stop, update, pause }, (next, reason) => {
      if (!next || next.phase === 'pending') { setBytes(0); setSeconds(0); }
      setView(next);
      if (reason === 'refused') toast.info(uiText("Autorização recusada ou retirada."));
      if (reason === 'changed') toast.info(uiText("A sala mudou. Para gravar é necessária nova autorização."));
      if (reason === 'expired') toast.info(uiText("O pedido expirou ou perdeu-se a confirmação de um participante."));
      if (reason === 'failed') toast.error(uiText("Gravação interrompida. Verifica a ligação, o microfone e a compatibilidade do dispositivo."));
    }, async (id, result, grant) => {
      pendingSaves++;
      setSaving(true);
      try {
        const blob = await result;
        await parts.flush(id);
        if (!blob?.size) return void toast.error(uiText("Não foi possível obter a gravação."));
        const valid = await playable(blob).catch(() => false);
        const stored = await saveClip(hostId, { id, title, grant: valid ? grant : undefined,
          date: Date.now(), blob, partial: !valid });
        if (stored && valid) await clearParts(hostId, id).catch(() => {});
        if (!stored) toast.warning(uiText("Sem armazenamento. Descarrega já em As minhas gravações antes de fechar."));
        else if (valid) toast.success(uiText("Guardada em MOKUBICO → As minhas gravações."));
        else toast.warning(uiText("Não foi possível validar a reprodução. O original está em As minhas gravações."));
      } catch {
        toast.error(uiText("Falha ao guardar. Verifica os segmentos em As minhas gravações."));
      } finally { pendingSaves--; if (!pendingSaves) setSaving(false); }
    }, processMeeting, (id, chunk) => {
      setBytes(b => b + chunk.size);
      parts.append(id, chunk);
    });
    if (exit) exit.current = controller.finish;
    control.current = controller;
    return () => { if (exit) exit.current = null; control.current = null; controller.dispose(); };
  }, [room, hostId, title, start, stop, update, pause, exit]);

  if (!room || !hostId) return null;
  const button = 'min-h-10 rounded-full border px-3 font-semibold disabled:opacity-50';
  const bar = 'flex shrink-0 flex-wrap items-center justify-center gap-2 border-b p-2 text-xs';
  if (!view) {
    if (!host) return null;
    const canShare = !!navigator.mediaDevices?.getDisplayMedia;
    const selected = mode === 'full' && !sharing ? 'video' : mode;
    return <div className={bar}>
      {saving ? <span role="status">{uiText("A guardar gravação…")}</span> :
        typeof MediaRecorder === 'undefined' ? <span>{uiText("Este dispositivo não suporta gravação.")}</span> : <>
          <select className="min-h-10 max-w-full rounded-lg bg-background p-1" aria-label={uiText("Tipo de gravação")}
            value={selected} onChange={e => setMode(e.target.value as Mode)}>
            <option value="audio">{uiText("Apenas áudio")}</option>
            <option value="video">{uiText("Áudio e vídeo")}</option>
            {sharing && <option value="full">{uiText("Áudio, vídeo e ecrã")}</option>}
          </select>
          {selected !== 'audio' && director.controls(false)}
          {count >= 2 && enabled && <label className="flex items-center gap-2 p-1">
            <input type="checkbox" checked={ai} onChange={e => setAi(e.target.checked)}/>
            {uiText("Pedir transcrição e acta por IA")}
          </label>}
          {count >= 2 && ai && <p>{uiText("O áudio e o texto poderão ser enviados à OpenAI com autorização de todos. Usa Parar e guardar para permitir o processamento.")}</p>}
          <button className={button} disabled={choosing} onClick={async () => {
            const controller = control.current;
            setChoosing(true);
            try {
              const audio = getSharedAudioContext();
              if (audio.state !== 'running') await audio.resume();
              if (controller === control.current) controller?.request(selected, count >= 2 && enabled && ai);
            } catch {
              toast.error(uiText("Gravação interrompida. Verifica a ligação, o microfone e a compatibilidade do dispositivo."));
            } finally { setChoosing(false); }
          }}><span className="text-red-500">● </span>{uiText("Gravar")}</button>
        </>}
      {(sharing || canShare) && <button className={button} disabled={choosing} onClick={async () => {
        setChoosing(true);
        try {
          await room.localParticipant.setScreenShareEnabled(!sharing, { audio: false });
          if (!sharing) setMode('full');
        } catch { toast.info(uiText("A partilha de ecrã não foi iniciada ou foi interrompida.")); }
        finally { setChoosing(false); }
      }}>{sharing ? uiText("Parar partilha") : uiText("Partilhar ecrã")}</button>}
      {count < 2 && <span>{uiText("Podes gravar sozinho. Quando alguém entrar, a gravação pára para pedir autorização.")}</span>}
    </div>;
  }
  const pending = view.phase === 'pending';
  const label = view.mode === 'audio' ? uiText("Apenas áudio") :
    view.mode === 'video' ? uiText("Áudio e vídeo") : uiText("Áudio, vídeo e ecrã");
  return <div className={bar + (pending ? ' bg-secondary' : ' bg-red-700 text-white')} role="region" aria-label={uiText("Gravação")}>
    {view.ai && <p className="font-semibold">{uiText("IA · O anfitrião poderá enviar o áudio e a transcrição à OpenAI para preparar a acta.")}</p>}
    {pending ? <>
      <p role="status">{label} · {uiText("A cópia fica no dispositivo do anfitrião.")} {host ?
        uiText("A aguardar autorizações · 60 s") + ' (' + view.waiting + ')' :
        view.accepted ? uiText("A aguardar os restantes participantes.") : uiText("Autoriza a gravação?")}</p>
      {!host && !view.accepted && <button className={button} disabled={voting} onClick={async () => {
        setVoting(true);
        try { await control.current?.accept(); } finally { setVoting(false); }
      }}>{view.ai ? uiText("Autorizar gravação e IA") : uiText("Aceitar gravação")}</button>}
    </> : <>
      <strong role="status">● {view.phase === 'paused' ? uiText("Em pausa") : uiText("A gravar")} · {label}</strong>
      {host && view.mode !== 'audio' && director.controls(true)}
      {view.accepted && view.mode !== 'audio' && <RemoteDirector room={room} hostId={hostId}
        enabled={!!host && director.studio} sources={director.sources} apply={director.applyRemote} settings={director.settings} speaker={director.speaker}/>}
      {host && <span className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} · {bytes.toLocaleString()} bytes</span>}
      {host && <button className={button} onClick={() => control.current?.pause()}>
        {view.phase === 'paused' ? uiText("Retomar") : uiText("Pausar")}</button>}
    </>}
    {host && sharing && <button className={button} onClick={() => {
      void room.localParticipant.setScreenShareEnabled(false).catch(() => toast.error(uiText("Não foi possível parar a partilha.")));
    }}>{uiText("Parar partilha")}</button>}
    <button className={button} onClick={() => control.current?.stop()}>
      {host ? pending ? uiText("Cancelar pedido") : uiText("Parar e guardar") :
        view.accepted ? uiText("Retirar autorização") : uiText("Recusar")}
    </button>
  </div>;
}

