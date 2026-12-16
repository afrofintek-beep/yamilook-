import { parseAmount } from './api';

export function allocationCheck(total: string, ids: string[], fields: Record<string,string>, percent: boolean) {
  let expected: number;
  try { expected = percent ? 10000 : parseAmount(total); }
  catch { return null; }
  const invalid: string[] = [];
  const missing: string[] = [];
  let sum = 0;
  ids.forEach((id,index) => {
    const value = (fields[id] || '').trim();
    if (!value) { missing.push(id); return; }
    try {
      const amount = /^0([.,]0{1,2})?$/.test(value) ? 0 : parseAmount(value);
      if ((!percent && index > 0 && amount === 0) || amount > expected) invalid.push(id);
      sum += amount;
    } catch { invalid.push(id); }
  });
  return {expected,sum,difference:expected-sum,invalid,missing};
}

