/** Vector geometry for AFROFINTEK CARD artwork. Units are millimetres (ISO/IEC 7810 ID-1). */
import data from './glyphs.json';

export const WIDTH = 85.6;
export const HEIGHT = 53.98;
export const BLEED = 3;

type Weight = 'r' | 's';
type Font = { u: number; g: Record<string, [number, string]>; k: Record<string, number> };
type Logo = { emblem: string; word: string; bbox: number[] };
export const font = data.font as unknown as Record<Weight, Font>;
export const logo = data.logo as unknown as Logo;
const n = (v: number) => +v.toFixed(3);

export function transform(d: string, sx: number, sy: number, dx: number, dy: number): string {
  let out = '', command = '', index = 0;
  for (const m of d.matchAll(/([MLHVCQZ])|(-?\d*\.?\d+(?:e-?\d+)?)/g)) {
    if (m[1]) { command = m[1]; out += command; index = 0; continue; }
    const horizontal = command === 'H' || (command !== 'V' && index % 2 === 0);
    out += (index ? ' ' : '') + n(horizontal ? +m[2] * sx + dx : +m[2] * sy + dy);
    index++;
  }
  return out;
}

/** Names may use scripts outside the outlined Latin set; callers then draw live text. */
export const isOutlined = (value: string, weight: Weight) => [...value].every(c => c in font[weight].g);

export function measure(value: string, size: number, weight: Weight, tracking = 0): number {
  const f = font[weight], chars = [...value];
  return chars.reduce((w, c, i) => w + ((f.g[c]?.[0] ?? f.u * 0.6) + (f.k[c + chars[i + 1]] || 0)) * size / f.u + tracking * size, 0) - tracking * size;
}

export function outline(value: string, x: number, y: number, size: number, weight: Weight, tracking = 0): string {
  const f = font[weight], scale = size / f.u, chars = [...value];
  let cursor = x, d = '';
  chars.forEach((c, i) => {
    const [advance, path] = f.g[c];
    d += transform(path, scale, -scale, cursor, y);
    cursor += (advance + (f.k[c + chars[i + 1]] || 0)) * scale + tracking * size;
  });
  return d;
}

/** One line at the preferred size, or two balanced lines when one would become too small to print. */
export function fitName(name: string, maxWidth: number, preferred: number, weight: Weight): { lines: string[]; size: number } {
  const size = (line: string) => Math.min(preferred, preferred * maxWidth / Math.max(measure(line, preferred, weight), 0.01));
  if (size(name) >= preferred * 0.72) return { lines: [name], size: size(name) };
  const words = name.split(/\s+/);
  if (words.length < 2) return { lines: [name], size: size(name) };
  let best = { lines: [name], size: size(name) };
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const s = Math.min(size(lines[0]), size(lines[1]), preferred * 0.86);
    if (s > best.size) best = { lines, size: s };
  }
  return best;
}

/**
 * Sona-inspired mirror curve around p × q points. When p and q share no divisor the
 * figure is a single closed line. Gaps at crossings also avoid a closed metallic loop
 * around the NFC antenna when the pattern is applied as foil.
 */
export function lusona(p: number, q: number, x0: number, y0: number, s: number) {
  const P = 2 * p, Q = 2 * q, points: [number, number][] = [];
  let x = 1, y = 0, dx = 1, dy = 1;
  do {
    points.push([x, y]); x += dx; y += dy;
    if (x === 0) dx = 1; if (x === P) dx = -1; if (y === 0) dy = 1; if (y === Q) dy = -1;
  } while (!(x === 1 && y === 0) && points.length < 8 * p * q);
  const N = points.length, runs: { at: number; d: string }[] = [];
  const along = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const put = (v: number[]) => n(x0 + v[0] * s) + ' ' + n(y0 + v[1] * s);
  let current = '';
  points.forEach((c, i) => {
    const a = points[(i + N - 1) % N], b = points[(i + 1) % N];
    if (!current) current = 'M' + put(along(c, a, 0.5));
    if (c[0] === 0 || c[1] === 0 || c[0] === P || c[1] === Q) {
      current += 'L' + put(along(c, a, 0.55)) + 'Q' + put(c) + ' ' + put(along(c, b, 0.55));
    } else if ((c[0] % 2 === 1) === ((b[0] - a[0]) * (b[1] - a[1]) < 0)) {
      runs.push({ at: i / N, d: current + 'L' + put(along(c, a, 0.17)) });
      current = 'M' + put(along(c, b, 0.17));
    } else current += 'L' + put(c);
  });
  runs.push({ at: 1, d: current + 'L' + put(along(points[N - 1], points[0], 0.5)) });
  const dots: [number, number][] = [];
  for (let i = 0; i < p; i++) for (let j = 0; j < q; j++) dots.push([x0 + (2 * i + 1) * s, y0 + (2 * j + 1) * s]);
  return { runs, dots, visited: N, crossings: 4 * p * q };
}

/** Original contactless mark built from the emblem angle; not the EMVCo or NFC Forum symbol. */
export function tapMark(x: number, y: number, h: number): string {
  return [[0, 0.34], [1, 0.67], [2, 1]].map(([i, k]) => {
    const a = h * k / 2, X = x + h * (0.2 + i * 0.24), c = a * 0.42, v = c * 0.903;
    return `M${n(X - c)} ${n(y - a)}L${n(X)} ${n(y - a + v)}L${n(X)} ${n(y + a - v)}L${n(X - c)} ${n(y + a)}`;
  }).join('');
}
