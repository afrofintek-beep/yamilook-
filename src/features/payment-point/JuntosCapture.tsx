import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useDialogue } from './JuntosDialogue';
import type { Guide } from './juntos-dialogue';
import { MessagesSquare } from 'lucide-react';
import {
  Camera,
  Images,
  Mic,
  Keyboard,
  ChevronRight,
  LoaderCircle,
  Trash2,
  ArrowLeft,
} from 'lucide-react';
import { formatAmount } from './amount-format';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  receiptDraft,
  voiceCommand,
  type VoiceCommand,
} from './juntos-capture';
import { AmountInput } from './AmountInput';
import type { Item } from './juntos';

const cents = (n: string) =>
  /^\d+(,\d{1,2})?$/.test(n)
    ? Math.round(Number(n.replace(',', '.')) * 100)
    : 0;
const money = (n: number) => formatAmount((n / 100).toFixed(2)) + ' Kz';

type Speech = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onaudiostart?: () => void;
  onspeechstart?: () => void;
  onstart?: () => void;
  onresult:
    | ((e: {
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal?: boolean }
        >;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Speech;
  webkitSpeechRecognition?: new () => Speech;
};

export function JuntosCapture({
  guide,
  onReceipt,
  onCommand,
}: {
  guide?: Guide;
  onReceipt: (items: Item[], total?: string) => void;
  onCommand: (c: VoiceCommand) => void;
}) {
  useUiLocale();
  const [mode, setMode] = useState<'menu' | 'voice' | 'manual' | 'photo'>(
    'menu',
  );
  const [preview, setPreview] = useState('');
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null);
  function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) void photo(file);
  }
  function reset() {
    dialogue.reset();
    setRaw('');
    setRows([]);
    setTotal('');
    setUnread([]);
    setStatus('');
    setPreview('');
    setVoice('');
    setPartial(false);
    setMode('menu');
  }
  const [raw, setRaw] = useState(''),
    [rows, setRows] = useState<Item[]>([]),
    [total, setTotal] = useState('');
  const [unread, setUnread] = useState<string[]>([]),
    [voice, setVoice] = useState(''),
    [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false),
    [listening, setListening] = useState(false);
  const timer = useRef<number>();
  const stopAction = useRef<() => void>(() => {});
  const [partial, setPartial] = useState(false);
  const dialogue = useDialogue(guide, listening, !!voice.trim() || partial);
  const instruction = useRef<HTMLTextAreaElement>(null);
  const ios =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const speech = useRef<Speech | null>(null),
    worker = useRef<{ terminate: () => Promise<unknown> } | null>(null);
  const alive = useRef(true),
    generation = useRef(0),
    lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current++;
      window.clearTimeout(timer.current);
      speech.current?.abort();
      void worker.current?.terminate();
    };
  }, []);
  function analyse() {
    const draft = receiptDraft(raw);
    setStatus(
      draft.items.length
        ? uiText("Confere os produtos.")
        : uiText("Não identifiquei produtos. Adiciona uma linha."),
    );
    setRows(draft.items);
    setTotal(draft.total || '');
    setUnread(draft.unread);
  }
  async function photo(file: File) {
    if (lock.current) return;
    if (
      !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) ||
      file.size > 12 * 1024 * 1024
    ) {
      setStatus(uiText("Escolhe uma imagem até 12 MB."));
      return;
    }
    setMode('photo');
    lock.current = true;
    setBusy(true);
    setStatus(uiText("A preparar imagem…"));
    const run = ++generation.current;
    let url = '';
    let w: Awaited<
      ReturnType<(typeof import('tesseract.js'))['createWorker']>
    > | null = null;
    try {
      url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      if (img.width * img.height > 40000000) throw Error('large');
      const scale = Math.min(1, 2200 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('canvas');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (!alive.current) return;
      setPreview(canvas.toDataURL('image/jpeg', 0.8));
      setStatus(uiText("A preparar o leitor…"));
      const { createWorker } = await import('tesseract.js');
      w = await createWorker('por+eng', 1, {
        logger: (m) => {
          if (
            alive.current &&
            run === generation.current &&
            m.status === 'recognizing text'
          )
            setStatus(uiText("A ler factura · {{percent}}%", { percent: Math.round(m.progress * 100) }));
        },
      });
      worker.current = w;
      if (!alive.current || run !== generation.current) return;
      const result = await w.recognize(canvas.toDataURL('image/png'));
      if (alive.current && run === generation.current) {
        setRaw(result.data.text);
        const draft = receiptDraft(result.data.text);
        setRows(draft.items);
        setTotal(draft.total || '');
        setUnread(draft.unread);
        setStatus(
          draft.items.length
            ? uiText("Confere os produtos e o total.")
            : uiText("Não identifiquei produtos. Adiciona uma linha ou tenta outra fotografia."),
        );
      }
    } catch {
      if (alive.current)
        setStatus(
          uiText("Não foi possível ler a imagem. Experimenta uma fotografia nítida em JPG ou introduz o texto."),
        );
    } finally {
      if (url) URL.revokeObjectURL(url);
      try {
        await w?.terminate();
      } catch {}
      worker.current = null;
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function useKeyboard() {
    dialogue.silence();
    setStatus(
      uiText("Toque no microfone do teclado e dite a instrução. Também pode escrever."),
    );
    instruction.current?.focus();
  }
  function record() {
    dialogue.silence();
    if (speech.current) return;
    const Constructor =
      (window as SpeechWindow).SpeechRecognition ||
      (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) {
      useKeyboard();
      return;
    }
    const failures: Record<string, string> = {
      'not-allowed':
        uiText("O navegador não autorizou o ditado. Verifique as permissões do microfone e do reconhecimento de voz."),
      'service-not-allowed':
        uiText("O serviço de ditado está bloqueado neste navegador."),
      'audio-capture': uiText("Não foi possível aceder ao microfone."),
      'no-speech':
        uiText("Não detectei fala. Tente novamente quando o microfone estiver activo."),
      network: uiText("Falhou a ligação ao serviço de voz."),
      'language-not-supported':
        uiText("O serviço não reconhece português neste dispositivo."),
      aborted: uiText("O ditado foi interrompido."),
    };
    try {
      const s = new Constructor();
      speech.current = s;
      s.lang = 'pt-PT';
      s.continuous = false;
      s.interimResults = true;
      const current = () => alive.current && speech.current === s;
      let result = '',
        final = false,
        stopping = false;
      const previous = voice,
        previousPartial = partial;
      function finish(reason?: string) {
        if (!current()) return;
        window.clearTimeout(timer.current);
        speech.current = null;
        stopAction.current = () => {};
        setListening(false);
        if (!result) {
          setVoice(previous);
          setPartial(previousPartial);
          setStatus(
            (reason ||
              uiText("Não recebi texto. Tente novamente ou use o microfone do teclado.")) +
              (previous ? " " + uiText("Mantive o texto anterior.") : ''),
          );
        } else {
          if (final && dialogue.turn) {
            dialogue.reply(result);
            setVoice('');
            setPartial(false);
            setStatus('');
            return;
          }
          setPartial(!final);
          setStatus(
            final
              ? uiText("Texto recebido.")
              : uiText("Texto parcial. Reveja a transcrição antes de continuar."),
          );
        }
      }
      function timeout(ms: number) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          if (!current()) return;
          finish(uiText("O navegador não devolveu texto. Tente o ditado do teclado."));
          try {
            s.abort();
          } catch {
            /* The recognizer may already have ended. */
          }
        }, ms);
      }
      function stop() {
        if (!current() || stopping) return;
        stopping = true;
        timeout(2500);
        setStatus(uiText("A concluir o ditado…"));
        try {
          s.stop();
        } catch {
          finish(uiText("Ditado interrompido."));
          try {
            s.abort();
          } catch {}
        }
      }
      stopAction.current = stop;
      const phase = (label: string) => {
        if (current() && !result && !stopping) setStatus(label);
      };
      s.onstart = () => phase(uiText("Ditado iniciado. Pode falar."));
      s.onaudiostart = () => phase(uiText("Microfone activo. Pode falar."));
      s.onspeechstart = () => phase(uiText("Voz detectada. A transcrever…"));
      s.onresult = (e) => {
        if (!current()) return;
        const lines = Array.from(e.results);
        const text = lines
          .map((x) => x[0]?.transcript || '')
          .join(' ')
          .trim();
        if (!text) return;
        result = text.slice(0, 500);
        final = lines.every((x) => x.isFinal !== false) && text.length <= 500;
        setVoice(result);
        if (final) stop();
        else if (!stopping) {
          setStatus(uiText("A transcrever…"));
          timeout(12000);
        }
      };
      s.onerror = (e) =>
        finish(
          failures[e.error] ||
            uiText("O reconhecimento falhou. Use o microfone do teclado."),
        );
      s.onend = () => finish();
      setVoice('');
      setPartial(false);
      setListening(true);
      setStatus(uiText("A iniciar o microfone…"));
      timeout(15000);
      s.start();
    } catch {
      window.clearTimeout(timer.current);
      speech.current = null;
      stopAction.current = () => {};
      setVoice(voice);
      setPartial(partial);
      setListening(false);
      setStatus(
        uiText("Não foi possível iniciar o ditado. Use o microfone do teclado."),
      );
    }
  }
  const command = listening || partial ? null : voiceCommand(voice);
  const sum = rows.reduce((a, row) => a + cents(row.value), 0);
  const mismatch = !!total && cents(total) !== sum;
  const choices = [
    ...(guide
      ? [
          {
            id: "guide", title: uiText("Conversar com o JUNTOS"),
            Icon: MessagesSquare,
            open: () => {
              dialogue.start();
              setMode('voice');
              setStatus('');
            },
          },
        ]
      : []),
    {
      id: "camera", title: uiText("Fotografar factura"),
      Icon: Camera,
      open: () => camera.current?.click(),
    },
    {
      id: "gallery", title: uiText("Escolher da galeria"),
      Icon: Images,
      open: () => gallery.current?.click(),
    },
    {
      id: "voice", title: uiText("Ditar por voz"),
      Icon: Mic,
      open: () => {
        setStatus('');
        setMode('voice');
      },
    },
    {
      id: "manual", title: uiText("Introduzir manualmente"),
      Icon: Keyboard,
      open: () => {
        setStatus('');
        setMode('manual');
        setRows([{ label: '', value: '', ids: [], quantity: '1' }]);
      },
    },
  ];
  return (
    <section className="rounded-2xl border bg-card text-card-foreground p-4 space-y-3 min-w-0">
      <input
        hidden
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => choose(e.currentTarget)}
      />
      <input
        hidden
        ref={gallery}
        type="file"
        accept="image/*"
        onChange={(e) => choose(e.currentTarget)}
      />
      {mode === 'menu' ? (
        <>
          <h3 className="font-semibold">{uiText("Como deseja introduzir a despesa?")}</h3>
          <div className="divide-y">
            {choices.map(({ id, title, Icon, open }) => (
              <button
                type="button"
                key={id}
                onClick={open}
                className="w-full flex items-center gap-3 py-3 text-start font-medium hover:text-primary"
              >
                <span className="grid place-items-center rounded-xl bg-primary/10 text-primary w-10 h-10 shrink-0">
                  <Icon size={21} />
                </span>
                {title}
                <ChevronRight
                  className="ms-auto text-muted-foreground shrink-0 rtl:rotate-180"
                  size={18}
                />
              </button>
            ))}
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer py-2">
              {uiText("Como é lida a fotografia?")}
            </summary>
            {uiText("A imagem é lida neste dispositivo. Na primeira utilização é necessária internet para descarregar o leitor. Máximo de 12 MB.")}
          </details>
        </>
      ) : (
        <button
          type="button"
          className="flex items-center gap-2 text-sm text-primary py-2"
          disabled={busy || listening}
          onClick={reset}
        >
          <ArrowLeft size={16} className="rtl:rotate-180" />
          {rows.length || voice || raw
            ? uiText("Descartar e voltar")
            : uiText("Voltar às opções")}
        </button>
      )}
      {preview && (
        <img
          className="w-full h-44 rounded-xl object-contain bg-muted"
          src={preview}
          alt={uiText("Pré-visualização da factura")}
        />
      )}
      {mode !== 'voice' && (
        <div
          role="status"
          className="flex items-center gap-2 text-sm empty:hidden"
        >
          {busy && (
            <LoaderCircle className="motion-safe:animate-spin shrink-0 text-primary" />
          )}
          {status}
        </div>
      )}
      {mode === 'voice' && (
        <>
          {dialogue.panel}
          <Button
            type="button"
            variant={ios ? 'default' : 'outline'}
            disabled={listening}
            className="w-full"
            onClick={useKeyboard}
          >
            <Keyboard className="mr-2 h-4 w-4" />
            {uiText("Abrir teclado para ditar")}
          </Button>
          <p className="text-sm">
            {uiText("Toque no microfone do teclado e fale. Pode corrigir o texto antes de aplicar.")}
          </p>
          <Textarea
            ref={instruction}
            readOnly={listening}
            aria-label={uiText("Instrução por voz ou texto")}
            value={voice}
            maxLength={500}
            onChange={(e) => {
              setPartial(false);
              setVoice(e.target.value);
              setStatus('');
            }}
            placeholder={
              dialogue.turn
                ? uiText("Escreva ou dite a sua resposta")
                : "Adicionar três águas a 2500 kwanzas"
            }
          />
          <div
            role="status"
            className="flex items-center gap-2 text-sm font-medium text-primary empty:hidden"
          >
            {listening && (
              <LoaderCircle
                className="shrink-0 motion-safe:animate-spin"
                size={16}
              />
            )}
            {status}
          </div>
          {partial && !listening && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPartial(false);
                setStatus(uiText("Texto revisto."));
              }}
            >
              {uiText("Usar texto revisto")}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            {uiText("O ditado reconhece comandos em português.")} {uiText("Ao ditar, o navegador pode enviar áudio ao fornecedor.")}
          </p>
          <Button
            type="button"
            variant={ios ? 'outline' : 'default'}
            className="w-full"
            onClick={listening ? () => stopAction.current() : record}
          >
            <Mic className="mr-2 h-4 w-4" />
            {listening
              ? uiText("Parar")
              : dialogue.turn
                ? uiText("Responder por voz")
                : uiText("Ditar instrução")}
          </Button>
          {dialogue.turn ? (
            <Button
              type="button"
              className="w-full"
              disabled={listening || partial || !voice.trim()}
              onClick={() => {
                dialogue.reply(voice);
                setVoice('');
                setStatus('');
              }}
            >
              {uiText("Responder por texto")}
            </Button>
          ) : (
            <>
              <p className="text-xs">
                {uiText("Comandos em português: {{examples}}", { examples: "«Total cinquenta mil» · «Título Jantar» · «Dividir igualmente» · «Adicionar três águas a 2500 kwanzas»" })}
              </p>
              {command && (
                <p className="text-sm">
                  {uiText("Proposta")} ·{' '}
                  {command.kind === 'item'
                    ? command.item.quantity +
                      ' × ' +
                      command.item.label +
                      ' · ' +
                      uiText("{{amount}} Kz cada", { amount: command.item.value })
                    : command.kind === 'title'
                      ? command.title
                      : command.kind === 'total'
                        ? command.total + ' Kz'
                        : uiText("Divisão igual")}
                </p>
              )}
              <Button
                disabled={!command || listening || busy}
                onClick={() => {
                  if (command) {
                    onCommand(command);
                    setVoice('');
                    setStatus(uiText("Instrução aplicada ao rascunho."));
                  }
                }}
              >
                {uiText("Aplicar instrução")}
              </Button>
              {!listening && !partial && !command && voice && (
                <p>
                  {uiText("Instrução desconhecida. Para indicar o valor, diga em português {{example}}.", { example: "«A conta foi de trinta mil kwanzas»" })}
                </p>
              )}
            </>
          )}
        </>
      )}
      {(mode === 'manual' || mode === 'photo') && !busy && (
        <>
          <details className="text-sm">
            <summary className="cursor-pointer py-2 text-primary">
              {mode === 'manual'
                ? uiText("Colar texto da factura")
                : uiText("Rever texto da factura")}
            </summary>
            <Textarea
              aria-label={uiText("Texto da factura")}
              placeholder={`${uiText("Água")} 2.500,00\nTotal 2.500,00`}
              maxLength={20000}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
            <Button
              variant="outline"
              disabled={!raw.trim()}
              onClick={analyse}
              className="w-full h-auto whitespace-normal"
            >
              {uiText("Recriar linhas a partir do texto")}
            </Button>
          </details>
          {!!unread.length && (
            <details>
              <summary>{uiText("Linhas por rever ({{total}})", { total: unread.length })}</summary>
              <pre className="whitespace-pre-wrap break-words text-xs">
                {unread.join('\n')}
              </pre>
            </details>
          )}
          {rows.map((row, i) => (
            <div key={i} className="space-y-2 border-t pt-3">
              <div className="flex gap-2 items-center">
                <Input
                  className="min-w-0"
                  placeholder={uiText("Produto ou serviço")}
                  maxLength={120}
                  aria-label={uiText("Produto lido {{number}}", { number: i + 1 })}
                  value={row.label}
                  onChange={(e) =>
                    setRows(
                      rows.map((r, j) =>
                        i === j ? { ...r, label: e.target.value } : r,
                      ),
                    )
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={uiText("Retirar linha {{number}}", { number: i + 1 })}
                  onClick={() => setRows(rows.filter((_, j) => i !== j))}
                >
                  <Trash2 size={17} />
                </Button>
              </div>
              <AmountInput
                placeholder={uiText("Valor da linha")}
                aria-label={uiText("Valor lido {{number}}", { number: i + 1 })}
                value={row.value}
                onValueChange={(value) =>
                  setRows(rows.map((r, j) => (i === j ? { ...r, value } : r)))
                }
              />
            </div>
          ))}
          <Button
            variant="outline"
            disabled={rows.length >= 50}
            onClick={() =>
              setRows([
                ...rows,
                { label: '', value: '', ids: [], quantity: '1' },
              ])
            }
          >
            {uiText("+ Adicionar linha")}
          </Button>
          {rows.length > 0 && (
            <>
              <div className="rounded-xl bg-primary/10 p-3">
                <p className="text-sm">{uiText("Soma dos artigos")}</p>
                <strong className="text-xl tabular-nums">{money(sum)}</strong>
              </div>
              {mode === 'photo' || total ? (
                <label className="block text-sm">
                  {uiText("Total da factura (opcional)")}
                  <AmountInput value={total} onValueChange={setTotal} />
                </label>
              ) : null}
              {mismatch && (
                <p role="alert">
                  {uiText("A soma difere do total em {{amount}}. Confere os valores e descontos.", { amount: money(Math.abs(cents(total) - sum)) })}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {uiText("Usa o valor completo de cada linha. Os artigos serão acrescentados ao rascunho. A seguir, escolhe os participantes. Nenhuma cobrança será feita agora.")}
              </p>
              <Button
                className="w-full"
                disabled={
                  mismatch ||
                  rows.some((r) => !r.label.trim() || !cents(r.value))
                }
                onClick={() => {
                  onReceipt(rows, total || undefined);
                  reset();
                  setStatus(uiText("Produtos adicionados ao rascunho."));
                }}
              >
                {uiText("Confirmar e dividir")}
              </Button>
            </>
          )}
        </>
      )}
    </section>
  );
}
