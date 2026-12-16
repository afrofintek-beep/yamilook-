import { parseAmount } from './api';
import { splitBill } from './bill';

export const phases = {
  before: 'Antes · Objectivo',
  during: 'Durante · Compra conjunta',
  after: 'Depois · Acertar contas',
};
export const methods = {
  equal: 'Igual',
  custom: 'Valores em Kz',
  percent: 'Percentagens',
  items: 'Por consumo',
};
export type Person = { id: string; name: string };
export type Item = { label: string; value: string; quantity?: string; ids: string[] };
export type Group = {
  id: string;
  title: string;
  owner: string;
  own: boolean;
  token: string | null;
  members: Person[];
};
export type Bill = {
  id: string;
  title: string;
  category: string;
  owner: string;
  own: boolean;
  created: string;
  phase: keyof typeof phases;
  total: number;
  parts: { name: string; amount: number; request: string | null; status: string }[];
};
export type Dashboard = { groups: Group[]; bills: Bill[] };

export function calculate(
  total: number,
  ids: string[],
  method: keyof typeof methods,
  fields: Record<string, string>,
  items: Item[],
) {
  const equal = splitBill(total, ids.length);
  if (new Set(ids).size !== ids.length) throw Error('Participante repetido.');
  if (method === 'equal') return equal;
  const values = ids.map(() => 0);
  if (method === 'items') {
    for (const item of items) {
      const amount = itemAmount(item);
      const selected = ids.filter((id) => item.ids.includes(id));
      if (!item.label.trim() || !selected.length || selected.length !== item.ids.length)
        throw Error('Indica o produto e quem o consumiu.');
      const parts = selected.length === 1 ? [amount] : splitBill(amount, selected.length);
      selected.forEach((id, i) => {
        values[ids.indexOf(id)] += parts[i];
      });
    }
  } else {
    const weights = ids.map((id) =>
      /^0([.,]0{1,2})?$/.test(fields[id]) ? 0 : parseAmount(fields[id] || ''),
    );
    if (method === 'percent') {
      if (weights.reduce((a, b) => a + b, 0) !== 10000) throw Error('A soma deve ser 100%.');
      const ranked = weights
        .map((w, i) => ({ i, remainder: (total * w) % 10000 }))
        .sort((a, b) => b.remainder - a.remainder);
      weights.forEach((w, i) => {
        values[i] = Math.floor((total * w) / 10000);
      });
      const left = total - values.reduce((a, b) => a + b, 0);
      ranked.slice(0, left).forEach(({ i }) => values[i]++);
    } else
      weights.forEach((w, i) => {
        values[i] = w;
      });
  }
  if (values.reduce((a, b) => a + b, 0) !== total)
    throw Error('A soma das parcelas deve corresponder ao total.');
  if (values.slice(1).some((v) => v < 1))
    throw Error('Retira os convidados sem parcela ou ajusta os valores.');
  return values;
}

export function itemAmount(item: Item) {
  const quantity = item.quantity ?? '1';
  if (!/^\d{1,3}$/.test(quantity) || Number(quantity) < 1) throw Error('Quantidade deve ser entre 1 e 999.');
  const amount = parseAmount(item.value) * Number(quantity);
  if (amount > 100000000) throw Error('Produto acima do limite de teste.');
  return amount;
}
