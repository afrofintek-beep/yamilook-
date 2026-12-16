export function formatAmount(value: string, fixed = true) {
  if (!value) return '';
  const [whole, fraction] = value.replace('.', ',').split(',');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fixed ? ',' + (fraction || '').padEnd(2, '0') : fraction !== undefined ? ',' + fraction : '');
}
export function editAmount(text: string, position: number) {
  const before = text.slice(0, position).replace(/[.\s]/g, '').length;
  const value = text.replace(/[.\s]/g, '');
  if (!/^\d{0,7}(,\d{0,2})?$/.test(value)) return null;
  const formatted = formatAmount(value, false);
  let count = 0, caret = 0;
  while (caret < formatted.length && count < before) {
    if (formatted[caret] !== '.') count++;
    caret++;
  }
  return { value, caret };
}
const units = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove'];
const tens = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const hundreds = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
function words(n: number): string {
  if (!n) return 'zero';
  if (n < 20) return units[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' e ' + words(n % 10) : '');
  if (n === 100) return 'cem';
  if (n < 1000) return hundreds[Math.floor(n / 100)] + (n % 100 ? ' e ' + words(n % 100) : '');
  const scale = n >= 1000000 ? 1000000 : 1000;
  const head = Math.floor(n / scale), rest = n % scale;
  return (scale === 1000 ? (head === 1 ? 'mil' : words(head) + ' mil') : words(head) + (head === 1 ? ' milhão' : ' milhões'))
    + (rest ? (rest < 100 || rest % 100 === 0 ? ' e ' : ' ') + words(rest) : '');
}
export function amountWords(value: string) {
  const [whole, fraction = ''] = value.replace('.', ',').split(',');
  const n = Number(whole || 0), cents = Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(n) || n > 9999999 || !Number.isInteger(cents)) return '';
  return words(n) + (n >= 1000000 && n % 1000000 === 0 ? ' de' : '') + (n === 1 ? ' kwanza' : ' kwanzas')
    + (cents ? ' e ' + words(cents) + (cents === 1 ? ' cêntimo' : ' cêntimos') : '');
}
