import { forwardRef, useMemo, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BLEED, HEIGHT, WIDTH, fitName, isOutlined, logo, lusona, measure, outline, tapMark, transform } from './geometry';

export type CardVariant = 'personal' | 'business' | 'institution';
type Palette = { bg: string; ink: string; accent: string; pattern: string; soft: string; word: string };
const PALETTE: Record<CardVariant, Palette> = {
  personal: { bg: '#092139', ink: '#FFFFFF', accent: '#63E5CA', pattern: '#034F56', soft: '#C4CACF', word: 'PERSONAL' },
  business: { bg: '#07182B', ink: '#F7F4ED', accent: '#FFCF76', pattern: '#40423F', soft: '#BDBFBE', word: 'BUSINESS' },
  institution: { bg: '#102B50', ink: '#FFFFFF', accent: '#9FC4FF', pattern: '#2D4A73', soft: '#C6CCD5', word: 'INSTITUTIONAL' },
};
const SIGNATURE = 'One Card. One Identity. One Ecosystem.';

function Words({ value, x, y, size, weight = 'r', tracking = 0, end, fill }: {
  value: string; x: number; y: number; size: number; weight?: 'r' | 's'; tracking?: number; end?: boolean; fill: string;
}) {
  if (!isOutlined(value, weight)) return <text x={x} y={y} fontSize={size} fontWeight={weight === 's' ? 600 : 400}
    fontFamily="Sora,'Noto Sans',sans-serif" textAnchor={end ? 'end' : 'start'} fill={fill}>{value}</text>;
  return <path fill={fill} d={outline(value, end ? x - measure(value, size, weight, tracking) : x, y, size, weight, tracking)} />;
}

function Logo({ x, y, height, emblem, word }: { x: number; y: number; height: number; emblem: string; word: string }) {
  const [x0, y0, , y1] = logo.bbox, k = height / (y1 - y0);
  return <g data-part="logo">
    <path fillRule="evenodd" fill={emblem} d={transform(logo.emblem, k, k, x - x0 * k, y - y0 * k)} />
    <path fill={word} d={transform(logo.word, k, k, x - x0 * k, y - y0 * k)} />
  </g>;
}

function Pattern({ variant, side }: { variant: CardVariant; side: 'front' | 'back' }) {
  const c = PALETTE[variant];
  const art = useMemo(() => side === 'back' ? lusona(9, 2, -4, HEIGHT - 9.2, 5.25)
    : variant === 'personal' ? lusona(7, 8, 39.5, -7.2, 4.3)
      : variant === 'business' ? lusona(5, 4, 45.2, 6.2, 3.42) : lusona(13, 8, -4.6, -3.2, 3.65), [variant, side]);
  const foil = side === 'front' && variant === 'business';
  const lit = side === 'front' && variant === 'personal' ? 0.27 : 0;
  const width = side === 'back' ? (variant === 'personal' ? 0.5 : 0.24) : { personal: 0.62, business: 0.28, institution: 0.18 }[variant];
  const dot = side === 'front' ? { personal: 0.48, business: 0.28, institution: 0 }[variant] : 0;
  const line = { fill: 'none', strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return <g data-part="lusona" data-finish={foil ? 'gold-foil' : undefined}>
    <path {...line} stroke={foil ? c.accent : c.pattern} d={art.runs.filter(r => r.at > lit).map(r => r.d).join('')} />
    {lit > 0 && <path {...line} data-finish="spot-varnish" stroke={c.accent} d={art.runs.filter(r => r.at <= lit).map(r => r.d).join('')} />}
    {dot > 0 && art.dots.map(([x, y]) => <circle key={x + '-' + y} cx={+x.toFixed(3)} cy={+y.toFixed(3)} r={dot} fill={foil ? c.accent : c.pattern} />)}
  </g>;
}

export type AfroCardArtProps = {
  side: 'front' | 'back';
  /** Omit when the holder's card type is not known: the art then claims none. */
  variant?: CardVariant;
  /** Replaces the collection word, for cards that must be marked, such as test tags. */
  designation?: string;
  name?: string;
  url?: string;
  reference?: string;
  label: string;
  /** Animates the TAP mark while the card is being shared. */
  live?: boolean;
};

export const AfroCardArt = forwardRef<SVGSVGElement, AfroCardArtProps>(function AfroCardArt(
  { side, variant, designation, name = '', url, reference, label, live }, ref) {
  const model = variant || 'personal', c = PALETTE[model];
  const tap = (x: number, y: number, h: number): ReactNode => <path className={live ? 'afro-card-live' : undefined} data-part="tap" fill="none"
    stroke={c.accent} strokeWidth={0.36} strokeLinecap="round" strokeLinejoin="round" d={tapMark(x, y, h)} />;
  const weight = model === 'business' ? 'r' : 's';
  const text = fitName(name.trim(), model === 'personal' ? 33 : model === 'business' ? 56 : 60, model === 'business' ? 3.6 : 4.1, weight);
  const baseline = 43.4;
  return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="afro-card" role="img" aria-label={label}>
    <rect x={-BLEED} y={-BLEED} width={WIDTH + 2 * BLEED} height={HEIGHT + 2 * BLEED} fill={c.bg} />
    <Pattern variant={model} side={side} />
    {side === 'front' ? <>
      <Logo x={6} y={6} height={8.6} emblem={model === 'business' ? c.accent : c.ink} word={model === 'business' ? c.accent : c.ink} />
      {tap(5.9, 25.4, 5)}
      {text.lines.map((line, i) => <Words key={i} value={line} x={6} y={baseline - (text.lines.length - 1 - i) * text.size * 1.22} size={text.size} weight={weight} fill={c.ink} />)}
      {(designation || variant) && <Words value={designation || c.word} x={6} y={48} size={2.1} tracking={0.2} fill={c.accent} />}
    </> : <>
      {tap(6, 9.6, 4.6)}
      <Words value="KOSOLOLA TAP" x={11.4} y={10.6} size={2.75} weight="s" tracking={0.04} fill={c.ink} />
      <Words value="Aproxime o seu telemóvel" x={6} y={17.2} size={2.15} fill={c.ink} />
      <Words value="ou leia o código QR." x={6} y={20.5} size={2.15} fill={c.ink} />
      <Words value="Tap your phone or" x={6} y={25.2} size={1.95} fill={c.soft} />
      <Words value="scan the QR code." x={6} y={28.1} size={1.95} fill={c.soft} />
      {reference && <Words value={'Ref. ' + reference} x={6} y={34.2} size={1.95} fill={c.soft} />}
      <Words value="www.afrofintek.com" x={6} y={37.4} size={1.95} weight="s" fill={c.ink} />
      <Words value={SIGNATURE} x={6} y={41.6} size={1.95} fill={c.accent} />
      <rect x={51.4} y={6} width={28.2} height={28.2} rx={1.6} fill="#FFFFFF" />
      {url && <QRCodeSVG value={url} x={51.5} y={6.1} size={28} level="M" marginSize={4} fgColor="#111111" bgColor="transparent" />}
    </>}
  </svg>;
});

/** Production file: trim size plus 3 mm bleed, in millimetres. RGB; the printer converts to CMYK. */
export function printableSvg(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('class');
  copy.setAttribute('width', `${+(WIDTH + 2 * BLEED).toFixed(2)}mm`);
  copy.setAttribute('height', `${+(HEIGHT + 2 * BLEED).toFixed(2)}mm`);
  copy.setAttribute('viewBox', `${-BLEED} ${-BLEED} ${+(WIDTH + 2 * BLEED).toFixed(2)} ${+(HEIGHT + 2 * BLEED).toFixed(2)}`);
  return new XMLSerializer().serializeToString(copy);
}
