import { parseOrderLink } from './api';

export function readPaymentCode(raw: string) {
  const code = raw.trim();
  try {
    const url = new URL(code);
    if (!url.username && !url.password && /^https?:$/.test(url.protocol)) {
      return parseOrderLink(code);
    }
  } catch {
    // Never navigate to the scanned URL or disclose its contents.
  }
  if (/^(?:multicaixa|mcxexpress|mcx):/i.test(code))
    throw new Error('Código externo com indicação MULTICAIXA. Use o MCX Express para o TPA.');
  if (/^unitel[-_]?money:/i.test(code))
    throw new Error('Código externo com indicação UNITEL Money. Use a aplicação oficial.');
  if (/^000201/.test(code))
    throw new Error('Possível QR de pagamento externo. A MASSA ainda não aceita QR de TPA. Confirme o operador no terminal.');
  throw new Error('QR não reconhecido. Leia um pedido da MASSA ou cole a ligação do pedido.');
}

export function splitBill(total: number, people: number): number[] {
  if (!Number.isSafeInteger(people) || people < 2 || people > 50)
    throw new Error('Escolha entre 2 e 50 pessoas, incluindo quem pagou.');
  if (!Number.isSafeInteger(total) || total < people || total > 100000000)
    throw new Error('O valor tem de permitir pelo menos um cêntimo por pessoa dentro do limite de teste.');
  const base = Math.floor(total / people);
  return Array.from({ length: people }, (_, i) => base + Number(i < total % people));
}
