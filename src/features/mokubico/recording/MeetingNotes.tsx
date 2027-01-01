import { studioPilot, useStudioAccess } from '@/features/studio-premium/access';
import { useEffect, useRef, useState } from 'react';
import { uiText } from '@/i18n/ui-copy';
import { type Clip, saveNotes } from './archive';
import { transcribe, type Notes } from './meeting';
import { processMeeting } from './service';
import { StudioEditorialAI } from './StudioEditorialAI';
import { StudioMultilingual } from './StudioMultilingual';

function download(clip: Clip, label: string, text: string) {
  const heading = [clip.title, new Date(clip.date).toLocaleString(), label].join('\n');
  const href = URL.createObjectURL(new Blob(['\uFEFF', heading, '\n\n', text], {type:'text/plain;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = href;
  a.download = 'MOKUBICO-' + label + '-' + clip.date + '.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(href),30000);
}

export function MeetingNotes({owner,clip}: {owner:string; clip:Clip}) {
  const [notes,setNotes] = useState<Notes>(clip.notes ?? {transcript:'',minutes:'',reviewed:false});
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const [dirty,setDirty] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current=true;
    return () => { alive.current=false; };
  }, []);
  const entitlement=useStudioAccess();
  const studioAllowed=!studioPilot||entitlement.allowed;
  const grant = clip.grant;
  if (!grant || grant.recording!==clip.id || !grant.members.includes(owner)) return null;
  const button = 'min-h-10 rounded-lg border px-3 font-semibold disabled:opacity-50';
  async function run(task:'speech'|'draft'|'save'|'review') {
    if (!grant || busy) return;
    if (task==='speech' && !confirm(uiText("Enviar apenas o áudio à OpenAI para transcrição? O serviço pode ter custos."))) return;
    if (task==='draft' && !confirm(uiText("Confirmas que verificaste os nomes, os prazos e as decisões com o áudio? A OpenAI receberá o texto e a nova minuta substituirá a anterior."))) return;
    setError('');
    setBusy(uiText("A guardar…"));
    try {
      let next = notes;
      if (task==='speech') {
        setBusy(uiText("A extrair o áudio…"));
        const transcript = await transcribe(clip.blob, (audio,i,n) => {
          if (!alive.current) throw new Error('cancel');
          setBusy(uiText("A transcrever") + ' ' + i + '/' + n);
          return processMeeting(grant,'transcribe',audio);
        });
        next = { transcript,minutes:'',reviewed:false };
      }
      if (task==='draft') {
        if (notes.transcript.length>160000) throw new Error('length');
        setBusy(uiText("A preparar a acta…"));
        const minutes = await processMeeting(grant,'minutes',notes.transcript);
        next = {...notes, minutes, reviewed:false};
      }
      if (task==='review') next = {...notes,reviewed:true};
      if (!alive.current) return;
      setNotes(next);
      setDirty(true);
      await saveNotes(owner,clip.id,next);
      setDirty(false);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(code==='403' ? uiText("Autorizações inválidas ou expiradas, ou limite diário atingido.") :
        code==='503' ? uiText("O serviço de IA ainda não está configurado.") :
        code==='length' ? uiText("A transcrição excede o limite da acta. Reduz o texto antes de continuar.") :
        uiText("Não foi possível concluir. Confirma a ligação, o formato do áudio e o espaço disponível."));
    } finally { setBusy(''); }
  }
  return <section className="space-y-3 rounded-lg bg-secondary/60 p-3">
    <h3 className="font-semibold">{uiText("Transcrição e acta")}</h3>
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert">{error}</p>}
    <p>{uiText("O serviço de IA requer autorização de todos e está disponível durante 30 dias. Revê os resultados antes de os utilizar.")}</p>
    {!notes.transcript && !dirty && <button disabled={!!busy} className={button}
      onClick={() => void run('speech')}>{uiText("Transcrever áudio")}</button>}
    {(!!notes.transcript || dirty || !!notes.minutes) && <>
      <label className="block">{uiText("Transcrição · confirma nomes e datas")}
        <textarea className="mt-1 w-full rounded border bg-background p-2" rows={7}
          disabled={!!busy} value={notes.transcript} onChange={e => {
            setNotes({...notes, transcript:e.target.value,reviewed:false}); setDirty(true);
          }}/>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={!!busy || !notes.transcript.trim()} onClick={() => void run('draft')}>
          {notes.minutes ? uiText("Gerar nova minuta") : uiText("Gerar acta")}</button>
        <button className={button} onClick={() => download(clip,'Transcrição',notes.transcript)}>{uiText("Descarregar transcrição")}</button>
      </div>
    </>}
    {!!notes.minutes && <>
      <label className="block">{notes.reviewed && !dirty ? uiText("Acta revista pelo anfitrião") :
        uiText("Minuta gerada por IA · verifica decisões, responsáveis e prazos")}
        <textarea className="mt-1 w-full rounded border bg-background p-2" rows={12} disabled={!!busy} value={notes.minutes}
          onChange={e => { setNotes({...notes, minutes:e.target.value,reviewed:false}); setDirty(true); }}/>
      </label>
      {notes.reviewed && !dirty ?
        <button className={button} onClick={() => download(clip,'Acta',notes.minutes)}>{uiText("Descarregar acta")}</button> :
        <button className={button} disabled={!!busy || !notes.minutes.trim() || !notes.transcript.trim()}
          onClick={() => void run('review')}>{uiText("Confirmar revisão e guardar")}</button>}
    </>}
    {studioAllowed && import.meta.env.VITE_STUDIO_AI_PILOT==='true' && !busy && !dirty && !!notes.transcript.trim() &&
      !clip.partial && !clip.segments && clip.blob.type.startsWith('video/') &&
      <StudioEditorialAI clip={clip} transcript={notes.transcript} minutes={notes.minutes}/>}
    {studioAllowed && import.meta.env.VITE_STUDIO_MULTILINGUAL_PILOT==='true' && !busy && !dirty && !!notes.transcript.trim() &&
      !clip.partial && !clip.segments && clip.blob.type.startsWith('video/') &&
      <StudioMultilingual clip={clip} transcript={notes.transcript}/>}
    {dirty && <button className={button} disabled={!!busy || !notes.transcript.trim()} onClick={() => void run('save')}>{uiText("Guardar alterações")}</button>}
  </section>;
}
