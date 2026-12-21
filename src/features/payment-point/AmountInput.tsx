import { useUiLocale } from '@/i18n/ui-copy';
import { useLayoutEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { amountWords, formatAmount, editAmount } from './amount-format';

export function AmountInput({ value, onValueChange, suffix = 'Kz', ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  suffix?: string; value: string; onValueChange: (value: string) => void;
}) {
  const locale = useUiLocale();
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [editing, setEditing] = useState(false);
  const shown = formatAmount(value, !editing);
  const amount = Number(value.replace(',', '.'));
  const readback = locale.startsWith('pt') ? amountWords(value)
    : Number.isFinite(amount) ? new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount) + ' Kz' : '';
  useLayoutEffect(() => {
    if (caret.current !== null) { input.current?.setSelectionRange(caret.current, caret.current); caret.current = null; }
  });
  return <span className="block space-y-1">
    <span className="relative block">
      <Input {...props} ref={input} type="text" inputMode="decimal" autoComplete="off"
        className={`pr-12 tabular-nums ${props.className || ''}`} value={shown}
        onFocus={e => { setEditing(true); props.onFocus?.(e); }}
        onBlur={e => { setEditing(false); props.onBlur?.(e); }}
        onChange={e => {
          const result = editAmount(e.target.value, e.target.selectionStart ?? e.target.value.length);
          if (!result) return;
          caret.current = result.caret;
          onValueChange(result.value);
          e.target.value = formatAmount(result.value, false);
          e.target.setSelectionRange(result.caret, result.caret);
        }} />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{suffix}</span>
    </span>
    {suffix === 'Kz' && value && <span className="block text-xs font-normal text-muted-foreground">{readback}</span>}
  </span>;
}
