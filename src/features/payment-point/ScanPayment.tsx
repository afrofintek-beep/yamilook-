import { walletServiceText } from './wallet-copy';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { readPaymentCode } from './bill';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export function profileId(raw: string) {
  try {
    const url = new URL(raw);
    const match = url.pathname.match(/^\/profile\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/?$/i);
    if (url.protocol === 'https:' && ['yamilook.com','www.yamilook.com','kosolola.com','www.kosolola.com'].includes(url.host) && match) return match[1].toLowerCase();
  } catch { /* malformed URL */ }
  throw new Error('Use uma ligação ou QR de perfil YAMILOOK ou KOSOLOLA.');
}

export function ScanPayment({ onScan, profile = false }: { profile?: boolean; onScan: (id: string) => void }) {
  useUiLocale();
  const decode = profile ? profileId : readPaymentCode;
  const video = useRef<HTMLVideoElement>(null);
  const onResult = useRef(onScan); onResult.current = onScan;
  const [error, setError] = useState('');
  const [cameraIssue, setCameraIssue] = useState<'unavailable' | 'denied' | 'failed'>();
  const [link, setLink] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [camera, setCamera] = useState<'starting' | 'ready' | 'failed'>('starting');
  useEffect(() => {
    setCamera('starting');
    setError('');
    setCameraIssue(undefined);
    let stopped = false; let stream: MediaStream | undefined; let frame = 0;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const scan = () => {
      if (stopped) return;
      const element = video.current;
      if (element && element.readyState >= 2 && element.videoWidth && context) {
        canvas.width = Math.min(element.videoWidth, 640);
        canvas.height = Math.round(element.videoHeight * canvas.width / element.videoWidth);
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        const data = context.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(data.data, data.width, data.height);
        if (qr) {
          try { const id = decode(qr.data); stream?.getTracks().forEach(t => t.stop()); onResult.current(id); return; }
          catch (e) { setError(walletServiceText(e, uiText("QR de pagamento inválido."))); }
        }
      }
      frame = requestAnimationFrame(scan);
    };
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('failed');
      setCameraIssue('unavailable');
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(async media => {
      if (stopped) { media.getTracks().forEach(t => t.stop()); return; }
      stream = media;
      if (video.current) { video.current.srcObject = media; await video.current.play(); if (!stopped) { setCamera('ready'); scan(); } }
    }).catch(cause => {
      if (stopped) return;
      stream?.getTracks().forEach(track => track.stop());
      setCamera('failed');
      setCameraIssue(cause?.name === 'NotAllowedError' ? 'denied' : 'failed');
    });
    return () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); };
  }, [attempt, decode]);
  const cameraError = !cameraIssue ? '' : profile
    ? uiText('Verifique a permissão da câmara ou importe uma imagem do QR.')
    : cameraIssue === 'denied'
      ? uiText('Permita o acesso à câmara nas definições ou cole a ligação.')
      : uiText('Não foi possível abrir a câmara. Tente novamente ou cole a ligação.');
  return <div className="space-y-3">
    {camera === 'starting' && <p role="status">{uiText("A activar a câmara…")}</p>}
    {camera === 'failed' && <Button variant="outline" onClick={() => setAttempt(value => value + 1)}>{profile ? uiText("Tentar novamente com a câmara") : uiText("Tentar novamente")}</Button>}
    <p className="text-sm text-muted-foreground">{profile ? uiText("Leia o QR de perfil do destinatário.") : uiText("Apenas pedidos MASSA de teste. QR de TPA MULTICAIXA e UNITEL Money ainda não são aceites.")}</p>
    <video hidden={camera !== 'ready'} ref={video} playsInline muted className="w-full rounded-xl bg-black" />
    {!profile && <><label className="block text-sm">{uiText("Ligação do pedido")}<Input value={link} onChange={e => setLink(e.target.value)} /></label>
    <Button disabled={!link.trim()} onClick={() => { try { onScan(decode(link)); } catch (e) { setError(walletServiceText(e, uiText("QR de pagamento inválido."))); } }}>{uiText("Abrir pedido")}</Button></>}
    {(error || cameraError) && <p role="alert">{error || cameraError}</p>}
  </div>;
}
