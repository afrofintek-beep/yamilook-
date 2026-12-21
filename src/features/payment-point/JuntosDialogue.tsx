import { asDraftCommand, voiceHelp } from './voice-languages';
import { walletCopy } from './wallet-copy';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { amountWords, formatAmount } from './amount-format';
import { createJuntosSpeaker, type VoiceState } from './juntos-speech';
import {
  identify,
  equalDivisionNotice,
  respond,
  selectAccount,
  summary,
  type Guide,
  type Turn,
} from './juntos-dialogue';
export function useDialogue(
  guide: Guide | undefined,
  listening: boolean,
  pending: boolean,
) {
  const locale = useUiLocale();
  const [turn, set] = useState<Turn>();
  const [last, heard] = useState('');
  const [sound, enable] = useState(false),
    [failed, warn] = useState(false);
  const audioElement = useRef<HTMLAudioElement>(null);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const speaker = useRef<ReturnType<typeof createJuntosSpeaker>>();
  if (!speaker.current) speaker.current = createJuntosSpeaker(() => warn(true), setVoiceState, () => audioElement.current);
  function silence() { speaker.current?.stop(); }
  useEffect(() => () => silence(), []);
  function speak(text: string) {
    warn(false);
    void speaker.current?.speak(locale !== "pt" ? text : text.replace(/(\d[\d.\s]*,\d{2})\s+Kz/g,
      (_, value: string) => amountWords(value.replace(/[.\s]/g, ''))));
  }
  function reset() {
    silence();
    set(undefined);
    heard('');
    enable(false);
    warn(false);
  }
  function update(next: Turn, said: string, audio = sound) {
    if (!guide) return;
    set(next);
    heard(said);
    if (audio) speak(localResponse(next, guide.contacts));
  }
  function reply(text: string) {
    if (guide && turn) update(respond(turn, asDraftCommand(text, locale, !!turn.total && !turn.title), guide.contacts), text);
  }
  if (!guide || !turn)
    return {
      silence,
      reset,
      reply,
      turn,
      panel: null,
      start: () => {
        if (guide) update(guide.initial, '');
      },
    };
  const { contacts, review } = guide;
  function localResponse(state: Turn, people: Guide['contacts']) {
    if (!state.message) return summary(state, people, walletCopy);
    if (state.message.startsWith(equalDivisionNotice))
      return uiText('Esta conversa divide a conta em partes iguais.') + ' ' + summary(state, people, walletCopy);
    if (locale !== 'pt' && state.message.startsWith('Não percebi o valor.'))
      return uiText('Indique um total válido em kwanzas.') + ' · ' + voiceHelp(locale).total;
    return walletCopy(state.message);
  }
  const response = localResponse(turn, contacts);
  const spokenResponse = response;
  const ready =
    !turn.message &&
    !turn.options &&
    !!turn.title &&
    !!turn.total &&
    turn.chosen.length > 0 &&
    (!turn.expected || turn.expected === turn.chosen.length + 1) &&
    turn.chosen.every((id) => contacts.some((c) => c.id === id)) &&
    Math.round(Number(turn.total.replace(',', '.')) * 100) >=
      turn.chosen.length + 1;
  const panel = (
    <div className="space-y-3 text-sm">
      <h3 className="font-semibold">{uiText("Conversar com o JUNTOS · Partes iguais")}</h3>
      {last && (
        <p className="break-words text-muted-foreground">{uiText("Disse «{{text}}»", { text: last })}</p>
      )}
      <p
        aria-live="polite"
        className="rounded-xl bg-primary/10 p-3 font-medium"
      >
        {response}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={listening}
          variant="outline"
          aria-pressed={sound}
          onClick={() => {
            enable(!sound);
            if (!sound) speak(spokenResponse);
            else silence();
          }}
        >
          {sound ? uiText("Desligar voz") : uiText("Ouvir respostas")}
        </Button>
        {sound && (
          <Button
            type="button"
            disabled={listening || !['ready', 'playing', 'paused', 'blocked'].includes(voiceState)}
            variant="ghost"
            onClick={() => { warn(false); speaker.current?.replay(); }}
          >
            {uiText("Repetir")}
          </Button>
        )}
      </div>
      <audio ref={audioElement} controls preload="auto" aria-label={uiText("Resposta do Emiliano")}
        className={sound && ['ready', 'playing', 'paused', 'blocked'].includes(voiceState) ? 'w-full' : 'hidden'} />
      <p role="status" aria-live="polite">
        {voiceState === 'loading' ? uiText("A preparar a voz do Emiliano…") :
          voiceState === 'blocked' ? uiText("Áudio pronto. Toque em reproduzir no leitor ou em «{{repeat}}».", { repeat: uiText("Repetir") }) :
          voiceState === 'playing' ? uiText("Emiliano está a falar.") :
          voiceState === 'paused' ? uiText("Reprodução em pausa.") :
          voiceState === 'ready' ? uiText("Áudio pronto para ouvir.") : ''}
      </p>
      {failed && <div><p>{uiText("Não foi possível reproduzir a resposta. Pode tentar novamente ou continuar por texto.")}</p>
        <Button type="button" disabled={listening || voiceState === 'loading'} onClick={() => speak(spokenResponse)}>{uiText("Tentar novamente")}</Button></div>}
      <p className="text-xs text-muted-foreground">
        {uiText("Toque em «{{reply}}» a cada resposta. Ao activar «{{listen}}», o texto das respostas é enviado à ElevenLabs para ser lido pela voz Emiliano (Angola).", {
          reply: uiText("Responder por voz"), listen: uiText("Ouvir respostas"),
        })}
      </p>
      {turn.options?.map((p) => (
        <Button
          className="w-full h-auto whitespace-normal"
          type="button"
          key={p.id}
          disabled={listening}
          variant="outline"
          onClick={() =>
            update(selectAccount(turn, p.id, contacts), identify(p))
          }
        >
          {identify(p)}
        </Button>
      ))}
      {(turn.total || turn.title) && (
        <p className="break-words">
          {turn.title || uiText("Despesa")} · {formatAmount(turn.total)} Kz
        </p>
      )}
      {!!turn.chosen.length && (
        <div className="flex flex-wrap gap-2">
          {turn.chosen.map((id) => (
            <button
              key={id}
              type="button"
              disabled={listening}
              className="rounded-xl border p-2"
              onClick={() =>
                update(
                  {
                    ...turn,
                    chosen: turn.chosen.filter((x) => x !== id),
                    message: undefined,
                    options: undefined,
                    remaining: undefined,
                    remove: false,
                  },
                  uiText('Retirar participante'),
                )
              }
            >
              {identify(
                contacts.find((p) => p.id === id) || {
                  id,
                  name: uiText('Indisponível'),
                },
              )}{' '}
              ×
            </button>
          ))}
        </div>
      )}
      {ready && !pending && (
        <Button
          type="button"
          className="w-full"
          disabled={listening}
          onClick={() => {
            silence();
            review(turn);
          }}
        >
          {uiText("Rever divisão")}
        </Button>
      )}
      <p className="text-xs">
        {voiceHelp(locale).guide} {uiText("A revisão substitui a selecção e o método do rascunho. Nenhum pedido é enviado aqui.")}
      </p>
    </div>
  );
  return { turn, reply, reset, silence, panel, start: () => {} };
}

