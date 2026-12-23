/** Canonical diagonal artwork; decorative where the adjacent text names KUMOSI. */
export function KumosiSymbol({ compact = false }: { compact?: boolean }) {
  return <img src="/kumosi/symbol.svg" alt="" aria-hidden="true" width={160} height={160}
    className={compact ? 'h-6 w-6 shrink-0' : 'kumosi-symbol'} />;
}
