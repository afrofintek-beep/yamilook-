import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import type { Overview, PaymentOrder } from './api';
import { useContacts } from '@/hooks/useContacts';
import { Button } from '@/components/ui/button';
import { AmountInput } from './AmountInput';
import { money, orderLink, parseAmount, paymentAction } from './api';
import { splitBill } from './bill';

type Part = {
  id: string;
  label: string;
  amount: number;
  ready: boolean;
  recipient?: string;
  sent?: boolean;
};

export function SplitBill({
  onShare,
}: { onShare?: (id: string) => void } = {}) {
  const { user } = useAuth();
  return <SplitBillSession key={user?.id || 'signed-out'} userId={user?.id} />;
}
function SplitBillSession({ userId }: { userId?: string }) {
  const key = 'massa-split-draft:' + userId;
  const [saved] = useState(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (
        userId &&
        value?.expires > Date.now() &&
        typeof value.total === 'string' &&
        Array.isArray(value.chosen) &&
        value.chosen.every((id: unknown) => typeof id === 'string') &&
        Array.isArray(value.parts) &&
        value.parts.length <= 50 &&
        value.parts.every(
          (p: Part) =>
            p &&
            typeof p.id === 'string' &&
            typeof p.label === 'string' &&
            Number.isSafeInteger(p.amount) &&
            p.amount > 0 &&
            typeof p.ready === 'boolean',
        )
      )
        return value;
    } catch {}
    return { total: '', chosen: [], parts: [] };
  });
  const [orders, setOrders] = useState<Record<string, PaymentOrder>>({});
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const { contacts, loading, error } = useContacts();
  const [total, setTotal] = useState<string>(saved.total);
  const [chosen, setChosen] = useState<string[]>(saved.chosen);
  const [parts, setParts] = useState<Part[]>(saved.parts);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (!userId) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          total,
          chosen,
          parts,
          expires: Date.now() + 86400000,
        }),
      );
    } catch {
      setNotice(
        'Não foi possível guardar a divisão neste dispositivo. Mantém esta janela aberta.',
      );
    }
  }, [total, chosen, parts, key, userId]);
  const available = contacts.filter(
    (c) => !c.is_blocked && c.contact_user_id !== userId,
  );
  const labels = chosen.map((id) => {
    const c = available.find((item) => item.contact_user_id === id);
    return (
      c &&
      (c.nickname ||
        c.profile?.display_name ||
        c.profile?.username ||
        'Contacto')
    );
  });

  const readyIds = parts
    .filter((p) => p.ready)
    .map((p) => p.id)
    .join(',');
  useEffect(() => {
    if (!readyIds || !userId) return;
    let cancelled = false;
    async function refresh() {
      try {
        const summary = await paymentAction<Overview>('overview');
        if (!cancelled && summary?.orders)
          setOrders((old) => ({
            ...old,
            ...Object.fromEntries(
              summary.orders
                .filter((o) => o.seller_id === userId)
                .map((o) => [o.id, o]),
            ),
          }));
      } catch {
        /* Revalidate against the individual order before sending. */
      }
    }
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [readyIds, userId]);

  function recipient(p: Part) {
    const index = parts.indexOf(p) - 1;
    if (
      index < 0 ||
      loading ||
      error ||
      parts.length !== chosen.length + 1 ||
      new Set(chosen).size !== chosen.length
    )
      return;
    const id = chosen[index];
    if (
      !id ||
      id === userId ||
      (p.recipient !== undefined
        ? p.recipient !== id
        : labels[index] !== p.label)
    )
      return;
    return available.find((c) => c.contact_user_id === id);
  }
  function name(p: Part) {
    const c = recipient(p);
    return (
      c?.nickname || c?.profile?.display_name || c?.profile?.username || p.label
    );
  }
  function closed(p: Part) {
    const o = orders[p.id];
    if (!o) return '';
    if (o.amount !== p.amount) return 'Verificar na carteira';
    if (['paid', 'confirmed'].includes(o.status)) return 'Pago em teste';
    if (o.status === 'cancelled') return 'Cancelado';
    if (o.status === 'refunded') return 'Reembolsado';
    if (o.status === 'expired' || Date.parse(o.expires_at) <= Date.now())
      return 'Expirado';
    return o.status === 'pending' ? '' : 'Indisponível';
  }
  const pending = parts
    .slice(1)
    .filter((p) => p.ready && !p.sent && !closed(p));
  async function send(targets: Part[], batch = false) {
    if (
      lock.current ||
      !userId ||
      !targets.length ||
      targets.some((p) => !pending.includes(p) || !recipient(p))
    )
      return;
    if (
      batch &&
      !window.confirm(
        'Enviar pedidos de teste em conversas privadas separadas?\n' +
          targets.map((p) => name(p) + ' · ' + money(p.amount)).join('\n'),
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    let sent = 0;
    try {
      const { deliverSplit } = await import('./split-direct');
      for (const p of targets) {
        if (!active.current) break;
        try {
          const recipientId = recipient(p)?.contact_user_id;
          if (!recipientId) continue;
          const order = await deliverSplit(
            userId,
            { ...p, recipient: recipientId },
            () => active.current,
          );
          if (!active.current) break;
          setOrders((prev) => ({ ...prev, [p.id]: order }));
          if (
            order.status !== 'pending' ||
            !(Date.parse(order.expires_at) > Date.now())
          )
            continue;
          sent++;
          setParts((prev) =>
            prev.map((row) =>
              row.id === p.id
                ? { ...row, sent: true, recipient: recipientId }
                : row,
            ),
          );
        } catch {
          /* Keep individual failures available for a retry. */
        }
      }
    } catch {
      /* Loading the chat module may fail offline. */
    } finally {
      lock.current = false;
      if (active.current) {
        setBusy(false);
        setNotice(
          sent === targets.length
            ? 'Envio confirmado em conversa privada.'
            : sent +
                ' de ' +
                targets.length +
                ' enviados. Verifique os pedidos e as conversas antes de repetir.',
        );
      }
    }
  }
  function preview() {
    try {
      if (labels.some((name) => !name))
        throw new Error('Actualize a selecção dos contactos.');
      const amounts = splitBill(parseAmount(total), labels.length + 1);
      setParts(
        amounts.map((amount, i) => ({
          id: crypto.randomUUID(),
          amount,
          ready: false,
          recipient: i ? chosen[i - 1] : undefined,
          label: i === 0 ? 'A minha parte' : labels[i - 1] || 'Contacto',
        })),
      );
      setNotice('');
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function create(part: Part, index: number) {
    if (lock.current || part.ready || index === 0) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await paymentAction('merchant');
      await paymentAction(
        'create',
        part.id,
        part.amount,
        'Divisão de conta · parte ' + (index + 1) + '/' + parts.length,
      );
      setParts((prev) =>
        prev.map((p) => (p.id === part.id ? { ...p, ready: true } : p)),
      );
    } catch {
      setNotice(
        'Pedido por confirmar. Tente novamente nesta janela com o mesmo identificador.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function share(part: Part, copy: boolean) {
    const message =
      'Divisão de conta · TESTE · ' +
      money(part.amount) +
      '\n' +
      orderLink(part.id);
    setNotice('');
    try {
      if (copy) {
        await navigator.clipboard.writeText(message);
        setNotice('Pedido copiado. Cole na conversa da pessoa indicada.');
      } else await navigator.share({ text: message });
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setNotice('Não foi possível partilhar. Use «Copiar pedido».');
    }
  }

  return (
    <div className="max-h-[60dvh] space-y-3 overflow-y-auto text-sm">
      <h3 className="font-semibold">Dividir a conta · Teste</h3>
      {!parts.length ? (
        <>
          <p>
            Já pagou a conta? Incluímos a sua parte e calculamos quanto pedir a
            cada pessoa.
          </p>
          <label className="block">
            Total em Kz
            <AmountInput
              aria-label="Total em Kz"
              value={total}
              onValueChange={setTotal}
            />
          </label>
          <p>{chosen.length + 1} participantes, incluindo-te</p>
          {chosen.length > 0 &&
            (() => {
              try {
                const amounts = splitBill(
                  parseAmount(total),
                  chosen.length + 1,
                );
                return (
                  <p className="rounded-lg bg-primary/10 p-3 tabular-nums">
                    {money(parseAmount(total))} ÷ {chosen.length + 1} pessoas ={' '}
                    {money(amounts[amounts.length - 1])}
                    {amounts[0] !== amounts.at(-1)
                      ? ' a ' + money(amounts[0])
                      : ''}{' '}
                    por pessoa
                  </p>
                );
              } catch {
                return null;
              }
            })()}
          {loading && <p>A carregar contactos…</p>}
          {error && <p role="alert">Não foi possível carregar os contactos.</p>}
          {!loading && !error && !available.length && (
            <p>Adicione um contacto para dividir a conta.</p>
          )}
          <div className="max-h-44 overflow-y-auto">
            {available.map((c) => {
              const id = c.contact_user_id;
              const checked = chosen.includes(id);
              return (
                <label key={id} className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && chosen.length >= 49}
                    onChange={() =>
                      setChosen((prev) =>
                        checked ? prev.filter((x) => x !== id) : [...prev, id],
                      )
                    }
                  />
                  {c.nickname ||
                    c.profile?.display_name ||
                    c.profile?.username ||
                    'Contacto'}
                </label>
              );
            })}
          </div>
          <Button
            disabled={!chosen.length || !total || loading || !!error}
            onClick={preview}
          >
            Conferir divisão
          </Button>
        </>
      ) : (
        <>
          <p>
            Total · {money(parts.reduce((sum, p) => sum + p.amount, 0))} ·{' '}
            {parts.length} pessoas
          </p>
          <p>
            Os cêntimos restantes são distribuídos por ordem, começando por si.
          </p>
          <p>
            Crie um pedido por pessoa. A ligação pode ser paga por quem a
            receber. Partilhe em privado. Podes continuar a criar os restantes
            pedidos. Esta divisão fica guardada nesta sessão durante 24 horas.
          </p>
          <p role="status">
            {parts.slice(1).filter((p) => p.ready).length} de {parts.length - 1}{' '}
            pedidos criados
          </p>
          {pending.length > 1 && (
            <Button
              className="w-full"
              disabled={busy || pending.some((p) => !recipient(p))}
              onClick={() => send(pending, true)}
            >
              Enviar a todos ({pending.length})
            </Button>
          )}
          {pending.length > 1 && (
            <p className="text-xs">
              Só os pedidos criados e por enviar. Cada pessoa recebe apenas o
              seu pedido.
            </p>
          )}
          {busy && <p role="status">A processar…</p>}
          {notice && <p role="status">{notice}</p>}
          {parts.map((part, i) => (
            <div key={part.id} className="space-y-2 border-t py-3">
              <p className="font-medium break-words">
                {name(part)} · {money(part.amount)}
              </p>
              {recipient(part)?.profile?.username && (
                <p className="text-xs text-muted-foreground">
                  @{recipient(part)?.profile?.username}
                </p>
              )}
              {i > 0 &&
                (part.ready ? (
                  <>
                    <p className="text-sm text-primary">
                      {closed(part) ||
                        (part.sent
                          ? '✓ Enviado · Aguarda pagamento'
                          : 'Por enviar')}
                    </p>
                    {!closed(part) && (
                      <>
                        {!part.sent &&
                          (recipient(part) ? (
                            <Button
                              className="w-full h-auto whitespace-normal break-all"
                              disabled={busy}
                              onClick={() => send([part])}
                            >
                              Enviar a {name(part)}
                            </Button>
                          ) : (
                            <p>
                              {loading
                                ? 'A verificar contacto…'
                                : 'Não foi possível confirmar o destinatário. Envio directo indisponível.'}
                            </p>
                          ))}
                        <div className="flex flex-wrap gap-2">
                          {typeof navigator.share === 'function' && (
                            <Button
                              variant="outline"
                              onClick={() => share(part, false)}
                            >
                              Partilhar
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            onClick={() => share(part, true)}
                          >
                            Copiar pedido
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <Button disabled={busy} onClick={() => create(part, i)}>
                    Criar pedido de teste
                  </Button>
                ))}
            </div>
          ))}
          {!parts.some((p) => p.ready) && !notice && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setParts([])}
            >
              Editar divisão
            </Button>
          )}
        </>
      )}
      {!!parts.length && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (
              !window.confirm(
                'Iniciar outra divisão? Os pedidos já criados continuam na carteira.',
              )
            )
              return;
            setParts([]);
            setChosen([]);
            setTotal('');
            setOrders({});
            setNotice('');
          }}
        >
          Nova divisão
        </Button>
      )}
      {!parts.length && notice && <p role="status">{notice}</p>}
    </div>
  );
}
