/** Canonical diagonal artwork; decorative where the adjacent text names KUMOSI. */
export function KumosiSymbol({ compact = false }: { compact?: boolean }) {
  // Inside coloured buttons the same artwork takes the text colour, otherwise teal disappears on teal.
  if (compact) return <svg viewBox="0 0 160 160" fill="none" aria-hidden="true" className="h-6 w-6 shrink-0">
    <g fill="currentColor"><circle cx="46" cy="35" r="18" /><path d="M12 87a34 34 0 0 1 68 0H64a18 18 0 0 0-36 0Z" /></g>
    <g fill="currentColor" opacity=".72"><circle cx="114" cy="91" r="18" /><path d="M80 143a34 34 0 0 1 68 0h-16a18 18 0 0 0-36 0Z" /></g>
    <path d="M76 19c29-3 53 12 66 36M24 109c10 27 33 42 63 38" stroke="currentColor" opacity=".72" strokeWidth="10" strokeLinecap="round" />
  </svg>;
  return <img src="/kumosi/symbol.svg" alt="" aria-hidden="true" width={160} height={160} className="kumosi-symbol" />;
}
