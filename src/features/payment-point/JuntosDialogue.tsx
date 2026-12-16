import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { amountWords } from './amount-format';
import {
  identify,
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
  const [turn, set] = useState<Turn>();
  const [last, heard] = useState('');
  const [sound, enable] = useState(false),
    [failed, warn] = useState(false);
  const utterance = useRef<SpeechSynthesisUtterance>();
  function silence() {
    if (!utterance.current) return;
    utterance.current = undefined;
    window.speechSynthesis?.cancel();
  }
  useEffect(() => () => silence(), []);
  function speak(text: string) {
    silence();
    try {
      const u = new SpeechSynthesisUtterance(
        text.replace(/([\d.]+,\d\d) Kz/g, (_, value: string) =>
          amountWords(value.replaceAll('.', '')),
        ),
      );
      u.lang = 'pt-PT';
      utterance.current = u;
      u.onend = () => {
        if (utterance.current === u) utterance.current = undefined;
      };
      u.onerror = () => {
        if (utterance.current === u) {
          utterance.current = undefined;
          warn(true);
        }
      };
      warn(false);
      window.speechSynthesis.speak(u);
    } catch {
      utterance.current = undefined;
      warn(true);
    }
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
    if (audio) speak(next.message || summary(next, guide.contacts));
  }
  function reply(text: string) {
    if (guide && turn) update(respond(turn, text, guide.contacts), text);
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
  const response = turn.message || summary(turn, contacts);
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
      <h3 className="font-semibold">Conversar com o JUNTOS · Partes iguais</h3>
      {last && (
        <p className="break-words text-muted-foreground">Disse «{last}»</p>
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
            if (!sound) speak(response);
            else silence();
          }}
        >
          {sound ? 'Desligar voz' : 'Ouvir respostas'}
        </Button>
        {sound && (
          <Button
            type="button"
            disabled={listening}
            variant="ghost"
            onClick={() => speak(response)}
          >
            Repetir
          </Button>
        )}
      </div>
      {failed && <p>Voz indisponível. Pode continuar por texto.</p>}
      <p className="text-xs text-muted-foreground">
        Toque em «Responder por voz» a cada resposta. O dispositivo pode usar
        serviços externos para ler o texto em voz alta.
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
          {turn.title || 'Despesa'} · {turn.total} Kz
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
                  'Retirar participante',
                )
              }
            >
              {identify(
                contacts.find((p) => p.id === id) || {
                  id,
                  name: 'Indisponível',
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
          Rever divisão
        </Button>
      )}
      <p className="text-xs">
        «Total 30000», «Título jantar», «Somos quatro», «Adicionar Ana»,
        «Retirar Ana», «Resumo» ou «Recomeçar». A revisão substitui a selecção e
        o método do rascunho. Nenhum pedido é enviado aqui.
      </p>
    </div>
  );
  return { turn, reply, reset, silence, panel, start: () => {} };
}
