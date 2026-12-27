import { Suspense, forwardRef, lazy } from 'react';
import type { AfroCardArtProps } from './AfroCardArt';
import './afro-card.css';

export type { CardVariant } from './AfroCardArt';
// The outlined typeface is only needed where a card is shown.
const Art = lazy(async () => ({ default: (await import('./AfroCardArt')).AfroCardArt }));

export const AfroCard = forwardRef<SVGSVGElement, AfroCardArtProps>(function AfroCard(props, ref) {
  return <Suspense fallback={<div className="afro-card afro-card-loading" aria-hidden="true" />}><Art ref={ref} {...props} /></Suspense>;
});

export async function downloadCard(svg: SVGSVGElement, filename: string) {
  const { printableSvg } = await import('./AfroCardArt');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([printableSvg(svg)], { type: 'image/svg+xml' }));
  link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
