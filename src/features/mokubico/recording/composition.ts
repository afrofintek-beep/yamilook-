export type Shot = 'gallery' | 'speaker' | 'director';
export type Frame = { x: number; y: number; w: number; h: number };
export type Source = { key: string; person: string; screen: boolean; label: string };
export type Settings = { portrait: boolean; shot: Shot; focus: string; solo: boolean };

function grid(count: number, area: Frame): Frame[] {
  if (!count) return [];
  const vertical = area.h > area.w;
  const rows = vertical ? Math.ceil(Math.sqrt(count)) : Math.ceil(count / Math.ceil(Math.sqrt(count)));
  const result: Frame[] = [];
  const h = area.h / rows;
  for (let row = 0; row < rows; row++) {
    const cols = Math.ceil((count - result.length) / (rows - row));
    const w = area.w / cols;
    for (let col = 0; col < cols; col++) {
      result.push({ x: area.x + col*w, y: area.y + row*h, w, h });
    }
  }
  return result;
}

export function frames(n: number, w: number, h: number, spotlight: boolean): Frame[] {
  if (!n) return [];
  if (n === 1 || (!spotlight && n !== 3 && n < 7)) return grid(n, {x:0,y:0,w,h});
  const ratio = n === 3 ? 0.6 : n > 6 ? 0.58 : 0.68;
  if (h > w) {
    const main = Math.round(h * ratio);
    return [{x:0,y:0,w,h:main}, ...grid(n-1,{x:0,y:main,w,h:h-main})];
  }
  const main = Math.round(w * ratio);
  return [{x:0,y:0,w:main,h}, ...grid(n-1,{x:main,y:0,w:w-main,h})];
}

export function arrange<T extends Source>(items: T[], settings: Settings, speaker: string) {
  const manual = settings.shot === 'director';
  const selected = manual ? items.find(i => i.key === settings.focus) : undefined;
  const lead = selected ?? items.find(i => i.screen) ??
    (settings.shot === 'speaker' ? items.find(i => i.person === speaker) : undefined);
  // A solo selection must never silently switch to a different camera.
  if (manual && settings.solo && settings.focus) return selected ? [selected] : [];
  return lead ? [lead, ...items.filter(i => i !== lead)] : items;
}

export function paint(ctx: CanvasRenderingContext2D, source: HTMLVideoElement, frame: Frame, screen: boolean) {
  const {x,y,w,h} = frame;
  const sw = source.videoWidth, sh = source.videoHeight;
  if (!sw || !sh) return;
  const scale = (screen ? Math.min : Math.max)(w/sw, h/sh);
  const dw = sw*scale, dh = sh*scale;
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(x,y,w,h);
    ctx.clip();
    ctx.drawImage(source, x+(w-dw)/2, y+(h-dh)/2, dw, dh);
  } finally { ctx.restore(); }
}

// Geometry shared by object-fit:contain, screens and uploaded visuals.
export function containedFrame(frame:Frame, sw:number, sh:number):Frame {
  if(!(sw>0 && sh>0))return frame;
  const scale=Math.min(frame.w/sw,frame.h/sh);
  const w=sw*scale,h=sh*scale;
  return {x:frame.x+(frame.w-w)/2,y:frame.y+(frame.h-h)/2,w,h};
}
