import { useLayoutEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { amountWords, formatAmount, editAmount } from './amount-format';

export function AmountInput({ value, onValueChange, ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: string; onValueChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const shown = formatAmount(value);
  useLayoutEffect(() => {
    if (caret.current !== null) { input.current?.setSelectionRange(caret.current, caret.current); caret.current = null; }
  });
  return <span className="block space-y-1">
    <span className="relative block">
      <Input {...props} ref={input} type="text" inputMode="decimal" autoComplete="off"
        className={`pr-12 tabular-nums ${props.className || ''}`} value={shown}
        onChange={e => {
          const result = editAmount(e.target.value, e.target.selectionStart ?? e.target.value.length);
          if (!result) return;
          caret.current = result.caret;
          onValueChange(result.value);
          e.target.value = formatAmount(result.value);
          e.target.setSelectionRange(result.caret, result.caret);
        }} />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Kz</span>
    </span>
    {value && <span className="block text-xs font-normal text-muted-foreground">{amountWords(value)}</span>}
  </span>;
}
