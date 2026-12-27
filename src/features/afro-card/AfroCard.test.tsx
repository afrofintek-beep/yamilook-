import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AfroCardArt, printableSvg, type CardVariant } from './AfroCardArt';
import { fitName, lusona, measure } from './geometry';
const url = 'https://www.kosolola.com/papos-app/profile?card=11111111-1111-4111-8111-111111111111';
const draw = (props: Partial<React.ComponentProps<typeof AfroCardArt>>) =>
  render(<AfroCardArt side="front" label="card" name="António Silva" {...props} />).container.querySelector('svg')!;
afterEach(cleanup);
it('draws every pattern with one uninterrupted line', () => {
  for (const [p, q] of [[7, 8], [5, 4], [13, 8], [9, 2]]) { const l = lusona(p, q, 0, 0, 1); expect(l.visited).toBe(l.crossings); }
});
it('renders the three server card types', () => {
  const art = (['personal', 'business', 'institution'] as CardVariant[]).map(variant => { const html = draw({ variant }).outerHTML; cleanup(); return html; });
  expect(new Set(art).size).toBe(3);
  expect(art[1]).toContain('gold-foil');
});
it('claims no card type for a holder whose type is unknown', () => {
  const known = draw({ variant: 'personal' }).querySelectorAll('path').length; cleanup();
  expect(draw({}).querySelectorAll('path')).toHaveLength(known - 1);
});
it('draws a designation that marks a test tag', () => {
  const plain = draw({ variant: 'business' }).outerHTML; cleanup();
  expect(draw({ variant: 'business', designation: 'NFC · TESTE 1' }).outerHTML).not.toBe(plain);
});
it('keeps names in other scripts and never injects markup', () => {
  expect(draw({ name: 'አንቶኒዮ' }).querySelector('text')).toHaveTextContent('አንቶኒዮ'); cleanup();
  expect(draw({ name: '<image href=x onerror=alert(1)>' }).querySelector('image')).toBeNull();
});
it('wraps long names inside the space left by the pattern', () => {
  const { lines, size } = fitName('António Henriques da Silva Simeão Neto', 33, 4.1, 's');
  expect(lines).toHaveLength(2); expect(size).toBeGreaterThan(2);
  for (const line of lines) expect(measure(line, size, 's')).toBeLessThanOrEqual(33.01);
});
it('prints the QR only on the back and exports with bleed', () => {
  const svg = draw({ side: 'back', variant: 'business', url, reference: '11111111' });
  expect(svg.querySelector('svg')).not.toBeNull();
  const file = printableSvg(svg);
  expect(file).toContain('width="91.6mm"'); expect(file).toContain('height="59.98mm"'); expect(file).toContain('viewBox="-3 -3 91.6 59.98"');
  cleanup(); expect(draw({ url }).querySelector('svg')).toBeNull();
});
