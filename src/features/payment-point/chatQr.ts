import { parseOrderLink } from './api';

export type OriginChat = { chat: string; sender: string; message: string; order: string };
let delivery: (OriginChat & { buyer: string; until: number }) | undefined;

export function queueReceipt(origin: OriginChat, buyer: string) {
  delivery = { ...origin, buyer, until: Date.now() + 30000 };
}

export function takeReceipt(chat: string, buyer: string, peers: string[]) {
  const item = delivery;
  if (!item || item.chat !== chat || item.buyer !== buyer || item.until <= Date.now()) return;
  if (peers.length !== 1 || peers[0] !== item.sender || item.sender === buyer) return;
  delivery = undefined;
  return item;
}

// Read only the pixels of the image already displayed. Never navigate to QR contents.
export async function readChatImage(image: HTMLImageElement) {
  const src = image.currentSrc || image.src;
  if (!src || !image.naturalWidth || !image.naturalHeight) return;
  const { default: jsQR } = await import('jsqr');
  if (!image.isConnected || src !== (image.currentSrc || image.src)) return;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1450 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  function pixels(source: HTMLImageElement) {
    ctx!.drawImage(source, 0, 0, canvas.width, canvas.height);
    return ctx!.getImageData(0, 0, canvas.width, canvas.height);
  }
  let data: ImageData;
  try { data = pixels(image); }
  catch {
    // Private media can be displayed without CORS. Retry anonymously for canvas access.
    if (!src.startsWith('https://')) return;
    const copy = new Image();
    copy.crossOrigin = 'anonymous';
    copy.referrerPolicy = 'no-referrer';
    copy.src = src;
    await copy.decode();
    if (!image.isConnected || src !== (image.currentSrc || image.src)) return;
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    data = pixels(copy);
  }
  const qr = jsQR(data.data, data.width, data.height, { inversionAttempts: 'dontInvert' });
  if (!qr) return;
  try { return parseOrderLink(qr.data.trim()); } catch { return; }
}
