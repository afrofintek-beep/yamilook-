import { plain, readKz, voiceCommand } from './juntos-capture';
import { money, parseAmount } from './api';
import { splitBill } from './bill';
import type { Person } from './juntos';

export type Contact = Person & { alias?: string };
export type Plan = { title: string; total: string; chosen: string[] };
export type Guide = {
  initial: Plan;
  contacts: Contact[];
  review: (p: Plan) => void;
};
export type Turn = Plan & {
  expected?: number;
  message?: string;
  options?: Contact[];
  remaining?: string[];
  remove?: boolean;
};
export const identify = (p: Contact) =>
  p.name + (p.alias ? ' @' + p.alias : '');
type SummaryCopy = (source: string, values?: Record<string, string | number>) => string;
const portugueseCopy: SummaryCopy = (source, values) =>
  source.replace(/{{(\w+)}}/g, (_, key: string) => String(values?.[key] ?? ''));

export function summary(s: Turn, people: Contact[], copy: SummaryCopy = portugueseCopy) {
  const count = s.chosen.length + 1;
  if (!s.total) return copy('Qual foi o total da conta em kwanzas?');
  let total: number;
  try {
    total = parseAmount(s.total);
  } catch {
    return copy('Indique um total válido em kwanzas.');
  }
  if (!s.title)
    return copy('Total de {{amount}}. Que nome quer dar à despesa? Por exemplo, jantar.', { amount: money(total) });
  if (s.chosen.some((id) => !people.some((c) => c.id === id)))
    return copy('Um contacto está indisponível. Diga «limpar participantes» e escolha novamente.');
  if (!s.chosen.length && !s.expected)
    return copy('Quem participa consigo? Diga os nomes ou indique quantas pessoas são, incluindo a sua parte.');
  if (s.expected && s.expected !== count)
    return count < s.expected
      ? (s.expected - count === 1
          ? copy('Falta uma pessoa. Quem mais participa?')
          : copy('Faltam {{total}} pessoas. Quem mais participa?', { total: s.expected - count }))
      : copy('Há mais participantes do que indicou. Retire um nome ou corrija o número de pessoas.');
  if (total < count) return copy('O total é insuficiente. Corrija o valor.');
  const values = splitBill(total, count);
  const shares = values[0] === values[count - 1]
    ? copy('{{amount}} por pessoa.', { amount: money(values[0]) })
    : copy('As parcelas vão de {{min}} a {{max}}.', { min: money(values[count - 1]), max: money(values[0]) });
  return copy('São {{total}} pessoas, contando consigo. {{shares}} Pode adicionar ou retirar nomes, ou tocar em «{{review}}».',
    { total: count, shares, review: copy('Rever divisão') });
}
export const equalDivisionNotice = 'Esta conversa divide a conta em partes iguais.';
const clear = (s: Turn): Turn => ({
  ...s,
  message: undefined,
  options: undefined,
  remaining: undefined,
  remove: false,
});
function resolve(
  s: Turn,
  names: string[],
  people: Contact[],
  remove: boolean,
): Turn {
  let chosen = [...s.chosen];
  for (const [i, raw] of names.entries()) {
    const name = plain(raw).replace(/^(a|o) /, '');
    if (name === 'eu') continue;
    const matches = people.filter(
      (p) =>
        (!remove || chosen.includes(p.id)) &&
        (name.startsWith('@')
          ? !!p.alias && plain(p.alias) === name.slice(1)
          : plain(p.name) === name ||
            plain(p.name).startsWith(name + ' ') ||
            (!!p.alias && plain(p.alias) === name)),
    );
    if (matches.length !== 1)
      return {
        ...clear(s),
        chosen,
        options: matches,
        remaining: names.slice(i + 1),
        remove,
        message: matches.length
          ? 'Encontrei várias pessoas. Escolha a conta certa.'
          : 'Não encontrei esse nome. Repita o nome completo ou escreva o @utilizador.',
      };
    const id = matches[0].id;
    if (remove) chosen = chosen.filter((x) => x !== id);
    else if (!chosen.includes(id)) {
      if (chosen.length >= 49)
        return {
          ...clear(s),
          chosen,
          message: 'O limite é de 50 pessoas consigo.',
        };
      chosen.push(id);
    }
  }
  return { ...clear(s), chosen };
}
export function selectAccount(s: Turn, id: string, people: Contact[]) {
  if (!s.options?.some((p) => p.id === id) || !people.some((p) => p.id === id))
    return s;
  const chosen = s.remove
    ? s.chosen.filter((x) => x !== id)
    : Array.from(new Set([...s.chosen, id]));
  if (chosen.length > 49)
    return { ...clear(s), message: 'O limite é de 50 pessoas consigo.' };
  return resolve({ ...s, chosen }, s.remaining || [], people, !!s.remove);
}
export function respond(s: Turn, input: string, people: Contact[]): Turn {
  const text = input
    .trim()
    .replace(/[.!?]+$/, '')
    .trim();
  const p = plain(text);
  if (
    !p ||
    /\b(pagar|paga|pague|enviar|envia|envie|transferir|transfere|debitar|cobrar|autorizar)\b/.test(
      p,
    )
  )
    return {
      ...s,
      message:
        'Só preparo a divisão. Não envio pedidos nem faço pagamentos por voz.',
    };
  if (/^(ajuda|repetir|repete|resumo|quanto fica.*)$/.test(p))
    return {
      ...s,
      message: s.options
        ? 'Indique o nome completo ou escolha uma conta.'
        : undefined,
    };
  if (p === 'corrigir total' || p === 'alterar total')
    return { ...clear(s), total: '' };
  if (p === 'corrigir titulo' || p === 'alterar titulo')
    return { ...clear(s), title: '' };
  if (p === 'recomecar') return { title: '', total: '', chosen: [] };
  if (p === 'limpar participantes')
    return { ...clear(s), chosen: [], expected: undefined };
  const count = p.match(/^(?:somos|dividir (?:por|entre)) (.+?)(?: pessoas)?$/);
  if (count) {
    const n = Number(readKz(count[1]));
    if (!Number.isInteger(n) || n < 2 || n > 50)
      return {
        ...s,
        message:
          'Indique entre duas e cinquenta pessoas, incluindo a sua parte.',
      };
    return { ...s, expected: n, message: s.options ? s.message : undefined };
  }
  const c = voiceCommand(text);
  if (c?.kind === 'title')
    return { ...s, title: c.title, message: s.options ? s.message : undefined };
  const mixed = p.match(
    /^(?:total |a conta foi de )?(\d{1,4}) mil(?: kwanzas| kz)?$/,
  );
  const amount = mixed
    ? readKz(String(Number(mixed[1]) * 1000))
    : c?.kind === 'total'
      ? c.total
      : !s.total
        ? readKz(text)
        : null;
  if (amount)
    return { ...s, total: amount, message: s.options ? s.message : undefined };
  if (c?.kind === 'equal')
    return {
      ...s,
      message:
        equalDivisionNotice + ' ' + summary(s, people),
    };
  if (c?.kind === 'item')
    return {
      ...s,
      message:
        'Para dividir por consumo, saia da conversa e use o ditado rápido para adicionar produtos.',
    };
  if (!s.total)
    return {
      ...s,
      message: 'Não percebi o valor. Diga, por exemplo, «trinta mil kwanzas».',
    };
  if (!s.title) {
    if (
      text.length > 70 ||
      /^(sim|nao|ok|confirmar|total|o que|como|porque|quanto)\b/.test(p)
    )
      return {
        ...s,
        message:
          'Que nome quer dar à despesa? Diga «Título jantar», por exemplo.',
      };
    return { ...s, title: text, message: undefined };
  }
  const remove = /^(retirar|retira|remover|remove) /.test(p) || !!s.remove;
  const names = text
    .replace(
      /^(?:retirar|retira|remover|remove|adicionar|adiciona|incluir|inclui|com|eu e|participam)\s+/i,
      '',
    )
    .split(/\s+e\s+|\s*,\s*/i)
    .filter(Boolean);
  if (!names.length) return s;
  if (s.options?.length && names.length === 1) {
    const options = s.options.filter(
      (o) =>
        plain(o.name) === p ||
        (!!o.alias && plain(o.alias) === p.replace(/^@/, '')),
    );
    if (options.length === 1) return selectAccount(s, options[0].id, people);
  }
  return resolve(s, [...names, ...(s.remaining || [])], people, remove);
}
