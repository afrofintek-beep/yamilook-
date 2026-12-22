import { splitText } from './split-copy';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import {
  ParticipantPicker,
  ShareSummary,
  rememberParticipants,
} from './ParticipantPicker';
import { useSplitInvite } from './SplitInvite';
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
  const locale = useUiLocale();
  const splitTitle = locale === 'pt' ? 'Dividir a conta' : uiText('Dividir uma conta');
  const testLabel = ({ pt: 'Teste', en: 'Test', fr: 'Test', ln: 'Momekano', sw: 'Jaribio', ar: 'اختبار', am: 'ሙከራ', sn: 'Muedzo', yo: 'Ìdánwò', zu: 'Ukuhlola' } as Record<string, string>)[locale] ?? 'Test';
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
  const [groupId, setGroupId] = useState<string>(
    typeof saved.groupId === 'string' ? saved.groupId : '',
  );
  const invite = useSplitInvite(userId || '', groupId, setGroupId);
  const [seen, setSeen] = useState<string[]>(
    Array.isArray(saved.seen) ? saved.seen : [],
  );
  const members = invite.group?.members;
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const memberIds =
    members
      ?.map((m) => m.id)
      .sort()
      .join(',') || '';
  useEffect(() => {
    let live = true;
    if (memberIds)
      void import('@/lib/public-profile-batch')
        .then(async ({ fetchPublicProfilesBatched }) => {
          const { data } = await fetchPublicProfilesBatched(
            memberIds.split(','),
          );
          if (live && data)
            setPhotos(
              Object.fromEntries(
                data
                  .filter((p) => p.id && p.avatar_url)
                  .map((p) => [p.id, p.avatar_url!]),
              ),
            );
        })
        .catch(() => {
          /* Initials remain available offline. */
        });
    return () => {
      live = false;
    };
  }, [memberIds]);
  useEffect(() => {
    if (!members || loading || error || parts.length) return;
    const ids = members
      .map((m) => m.id)
      .filter(
        (id) =>
          id !== userId &&
          !contacts.some((c) => c.contact_user_id === id && c.is_blocked),
      );
    const additions = ids.filter((id) => !seen.includes(id));
    const next = chosen.filter((id) => !seen.includes(id) || ids.includes(id));
    const combined = Array.from(new Set([...next, ...additions]));
    if (combined.length > 49)
      setNotice(splitText("Máximo de 50 pessoas contigo. Revê quem ficou de fora."));
    if (combined.slice(0, 49).join() !== chosen.join())
      setChosen(combined.slice(0, 49));
    if (ids.join() !== seen.join()) setSeen(ids);
  }, [members, loading, error, parts, seen, chosen, contacts, userId]);
  const lock = useRef(false);
  useEffect(() => {
    if (!userId) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          total,
          groupId,
          seen,
          chosen,
          parts,
          expires: Date.now() + 86400000,
        }),
      );
    } catch {
      setNotice(
        splitText("Não foi possível guardar a divisão neste dispositivo. Mantém esta janela aberta."),
      );
    }
  }, [total, chosen, parts, key, userId, groupId, seen]);
  const available = contacts
    .filter((c) => !c.is_blocked && c.contact_user_id !== userId)
    .map((c) => ({
      id: c.contact_user_id,
      name:
        c.nickname ||
        c.profile?.display_name ||
        c.profile?.username ||
        splitText("Contacto"),
      alias: c.profile?.username,
      photo: c.profile?.avatar_url,
      favorite: c.is_favorite,
    }));
  for (const m of members || [])
    if (m.id !== userId && !contacts.some((c) => c.contact_user_id === m.id))
      available.push({
        id: m.id,
        name: m.name,
        alias: undefined,
        photo: photos[m.id],
        favorite: false,
      });
  const labels = chosen.map((id) => available.find((p) => p.id === id)?.name);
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
    return available.find((c) => c.id === id);
  }
  function name(p: Part) {
    return p === parts[0] ? splitText("A minha parte") : recipient(p)?.name || p.label;
  }
  function closed(p: Part) {
    const o = orders[p.id];
    if (!o) return '';
    if (o.amount !== p.amount) return splitText("Verificar na carteira");
    if (['paid', 'confirmed'].includes(o.status)) return splitText("Pago em teste");
    if (o.status === 'cancelled') return splitText("Cancelado");
    if (o.status === 'refunded') return splitText("Reembolsado");
    if (o.status === 'expired' || Date.parse(o.expires_at) <= Date.now())
      return splitText("Expirado");
    return o.status === 'pending' ? '' : splitText("Indisponível");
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
        splitText("Enviar pedidos de teste em conversas privadas separadas?") + '\n' +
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
          const recipientId = recipient(p)?.id;
          if (!recipientId) continue;
          const order = await deliverSplit(
            userId,
            {
              ...p,
              recipient: recipientId,
              groupId: members?.some((m) => m.id === recipientId)
                ? groupId
                : undefined,
            },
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
            ? splitText("Envio confirmado em conversa privada.")
            : sent +
                (locale === 'pt' ? ' de ' : '/') +
                targets.length +
                ' ' + splitText("enviados. Verifique os pedidos e as conversas antes de repetir."),
        );
      }
    }
  }
  function preview() {
    try {
      if (labels.some((name) => !name))
        throw new Error(splitText("Actualize a selecção dos contactos."));
      const amounts = splitBill(parseAmount(total), labels.length + 1);
      setParts(
        amounts.map((amount, i) => ({
          id: crypto.randomUUID(),
          amount,
          ready: false,
          recipient: i ? chosen[i - 1] : undefined,
          label: i === 0 ? splitText("A minha parte") : labels[i - 1] || splitText("Contacto"),
        })),
      );
      setNotice('');
    } catch (e) {
      setNotice(splitText((e as Error).message));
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
        splitText("Divisão de conta") + ' · ' + splitText("parte") + ' ' + (index + 1) + '/' + parts.length,
      );
      if (userId && part.recipient)
        rememberParticipants(userId, [part.recipient]);
      setParts((prev) =>
        prev.map((p) => (p.id === part.id ? { ...p, ready: true } : p)),
      );
    } catch {
      setNotice(
        splitText("Pedido por confirmar. Tente novamente nesta janela com o mesmo identificador."),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function share(part: Part, copy: boolean) {
    const message =
      splitText("Divisão de conta") + ' · ' + testLabel.toUpperCase() + ' · ' +
      money(part.amount) +
      '\n' +
      orderLink(part.id);
    setNotice('');
    try {
      if (copy) {
        await navigator.clipboard.writeText(message);
        setNotice(splitText("Pedido copiado. Cole na conversa da pessoa indicada."));
      } else await navigator.share({ text: message });
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setNotice(splitText("Não foi possível partilhar. Use «Copiar pedido»."));
    }
  }

  return (
    <div className="max-h-[min(60dvh,calc(85dvh-9rem))] min-w-0 space-y-3 overflow-y-auto text-sm">
      <h3 className="font-semibold">{splitTitle} · {testLabel}</h3>
      {!parts.length ? (
        <>
          <label className="block">
            {uiText('Total em Kz')}
            <AmountInput
              aria-label={uiText('Total em Kz')}
              value={total}
              onValueChange={setTotal}
            />
          </label>
          {invite.panel}
          {members?.length ? (
            <p className="text-xs">
              {splitText("Os convidados por QR são incluídos automaticamente. Retira quem não participa antes de conferir.")}
            </p>
          ) : null}
          {loading && <p>{splitText("A carregar contactos…")}</p>}
          {error && <p role="alert">{splitText("Contactos indisponíveis.")}</p>}
          <ParticipantPicker
            actor={userId || ''}
            people={available}
            chosen={chosen}
            change={setChosen}
          />
          <div className="sticky bottom-0 z-10 space-y-2 border-t bg-background py-2">
            <ShareSummary total={total} count={chosen.length + 1} />
            <Button
              className="w-full"
              disabled={
                !chosen.length || !total || loading || !!error || invite.blocked
              }
              onClick={preview}
            >
              {invite.group?.token
                ? ({
                    pt: 'Fecha as entradas para conferir', en: 'Close entry to review', fr: 'Fermer les inscriptions pour vérifier',
                    ln: 'Kangá bokɔti mpo na kotalela bokaboli', sw: 'Funga usajili ili ukague', ar: 'أغلق التسجيل للمراجعة',
                    am: 'ለመገምገም ምዝገባውን ዝጋ', sn: 'Vhara kunyoresa kuti uongorore', yo: 'Pa ìforúkọsílẹ̀ dé láti ṣàyẹ̀wò', zu: 'Vala ukubhalisa ukuze uhlole',
                  } as Record<string, string>)[locale] ?? 'Close entry to review'
                : uiText('Conferir divisão')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>
            {splitText("Total")} · {money(parts.reduce((sum, p) => sum + p.amount, 0))} ·{' '}
            {parts.length} {splitText("pessoas")}
          </p>
          <p>
            {splitText("Os cêntimos restantes são distribuídos por ordem, começando por si.")}
          </p>
          <p>
            {splitText("Crie um pedido por pessoa. A ligação pode ser paga por quem a receber. Partilhe em privado. Podes continuar a criar os restantes pedidos. Esta divisão fica guardada nesta sessão durante 24 horas.")}
          </p>
          <p role="status">
            {parts.slice(1).filter((p) => p.ready).length}/{parts.length - 1}{' '}
            {splitText("pedidos criados")}
          </p>
          {pending.length > 1 && (
            <Button
              className="w-full"
              disabled={busy || pending.some((p) => !recipient(p))}
              onClick={() => send(pending, true)}
            >
              {splitText("Enviar a todos")} ({pending.length})
            </Button>
          )}
          {pending.length > 1 && (
            <p className="text-xs">
              {splitText("Só os pedidos criados e por enviar. Cada pessoa recebe apenas o seu pedido.")}
            </p>
          )}
          {busy && <p role="status">{splitText("A processar…")}</p>}
          {notice && <p role="status">{notice}</p>}
          {parts.map((part, i) => (
            <div key={part.id} className="space-y-2 border-t py-3">
              <p className="font-medium break-words">
                {name(part)} · {money(part.amount)}
              </p>
              {recipient(part)?.alias && (
                <p className="text-xs text-muted-foreground">
                  @{recipient(part)?.alias}
                </p>
              )}
              {i > 0 &&
                (part.ready ? (
                  <>
                    <p className="text-sm text-primary">
                      {closed(part) ||
                        (part.sent
                          ? splitText("✓ Enviado · Aguarda pagamento")
                          : splitText("Por enviar"))}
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
                              {splitText("Enviar a")} {name(part)}
                            </Button>
                          ) : (
                            <p>
                              {loading
                                ? splitText("A verificar contacto…")
                                : splitText("Não foi possível confirmar o destinatário. Envio directo indisponível.")}
                            </p>
                          ))}
                        <div className="flex flex-wrap gap-2">
                          {typeof navigator.share === 'function' && (
                            <Button
                              variant="outline"
                              onClick={() => share(part, false)}
                            >
                              {splitText("Partilhar")}
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            onClick={() => share(part, true)}
                          >
                            {splitText("Copiar pedido")}
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <Button disabled={busy} onClick={() => create(part, i)}>
                    {splitText("Criar pedido de teste")}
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
              {uiText('Editar divisão')}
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
                splitText("Iniciar outra divisão? Os pedidos já criados continuam na carteira."),
              )
            )
              return;
            setParts([]);
            setGroupId('');
            setSeen([]);
            setChosen([]);
            setTotal('');
            setOrders({});
            setNotice('');
          }}
        >
          {splitText("Nova divisão")}
        </Button>
      )}
      {!parts.length && notice && <p role="status">{notice}</p>}
    </div>
  );
}
