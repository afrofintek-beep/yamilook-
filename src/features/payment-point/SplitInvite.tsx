import { splitText } from './split-copy';
import { uiLocale, useUiLocale } from '@/i18n/ui-copy';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import type { Dashboard, Group } from './juntos';
import { Button } from '@/components/ui/button';

export async function splitGroup(actor: string, id: string, action = 'list') {
  const { supabase } = await import('@/integrations/supabase/client');
  const result = await supabase.rpc(
    'massa_juntos_test' as never,
    {
      p_action: action,
      p_data: {
        actor,
        id,
        title: (uiLocale() === 'pt' ? 'Divisão' : splitText("Divisão de conta")) + ' · ' + new Date().toLocaleString(uiLocale() === 'pt' ? 'pt-PT' : uiLocale()),
      },
    } as never,
  );
  const group = (result.data as Dashboard | null)?.groups?.find(
    (g) => g.own && g.id === id,
  );
  if (result.error || !group) throw Error(uiLocale() === 'pt' ? 'Convite indisponível' : splitText("Não foi possível verificar o convite. Tenta novamente."));
  return group;
}
export function useSplitInvite(
  actor: string,
  id: string,
  setId: (id: string) => void,
) {
  useUiLocale();
  const [group, update] = useState<Group>();
  const [error, warn] = useState('');
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const lock = useRef(false);
  async function run(action: string) {
    if ((lock.current && action === 'list') || !actor || busy) return;
    lock.current = true;
    const key = ++seq.current;
    if (action !== 'list') setBusy(true);
    try {
      const target = action === 'group' ? crypto.randomUUID() : id;
      const next = await splitGroup(actor, target, action);
      if (key !== seq.current) return;
      if (action === 'group') setId(target);
      update(next);
      warn('');
    } catch {
      if (key === seq.current)
        warn(splitText("Não foi possível verificar o convite. Tenta novamente."));
    } finally {
      if (key === seq.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  const current = group?.id === id ? group : undefined;
  const closed = !!current && !current.token;
  useEffect(() => {
    if (!id || closed) return;
    void run('list');
    const timer = setInterval(() => {
      if (!document.hidden) void run('list');
    }, 4000);
    return () => {
      clearInterval(timer);
      seq.current++;
      lock.current = false;
    };
  }, [id, closed, actor]);
  const url = current?.token
    ? location.origin +
      location.pathname +
      '?tab=juntos#juntos=' +
      current.token
    : '';
  const [copy, msg] = useState('');
  const panel = (
    <div className="space-y-2">
      {(!id || (closed && !current?.members.length)) && (
        <Button
          type="button"
          disabled={busy}
          variant="outline"
          className="w-full"
          onClick={() => void run('group')}
        >
          <QrCode size={18} className="mr-2" />
          {splitText("Convidar por QR")}
        </Button>
      )}
      {url && (
        <div className="rounded-xl border p-3 text-center space-y-2">
          <QRCodeSVG
            value={url}
            includeMargin
            size={184}
            className="mx-auto max-w-full h-auto"
          />
          <p>
            {splitText("Grupo JUNTOS · Convite válido por 24 horas. Partilha só com os participantes. A adesão não autoriza pagamentos.")}
          </p>
          <p aria-live="polite">
            {current?.members.length} {splitText("adesões · Actualização a cada 4 segundos")}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  if (navigator.share) await navigator.share({ url });
                  else {
                    await navigator.clipboard.writeText(url);
                    msg(splitText("Convite copiado."));
                  }
                } catch (e) {
                  if ((e as Error).name !== 'AbortError')
                    msg(splitText("Não foi possível partilhar. Usa o QR."));
                }
              }}
            >
              {splitText("Partilhar convite")}
            </Button>
            <Button disabled={busy} onClick={() => void run('close')}>
              {splitText("Fechar entradas")}
            </Button>
          </div>
          {copy && <p>{copy}</p>}
        </div>
      )}
      {id && !current && !error && <p>{splitText("A verificar convite…")}</p>}
      {closed && (
        <p>
          {splitText("Entradas fechadas. Confere quem vai participar. O grupo fica disponível no JUNTOS.")}
        </p>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          {id && (
            <button
              type="button"
              className="underline"
              onClick={() => void run('list')}
            >
              {splitText("Actualizar")}
            </button>
          )}
        </p>
      )}
    </div>
  );
  return {
    group: current,
    panel,
    blocked: busy || (!!id && (!closed || !!error)),
  };
}
