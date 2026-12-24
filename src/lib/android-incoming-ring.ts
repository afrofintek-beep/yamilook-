import { Capacitor, registerPlugin } from '@capacitor/core';

type Ring = {start(data:{id:string;volume:number}):Promise<void>;stop(data:{id:string}):Promise<void>};
let native: Ring | undefined;
let sequence = 0;
export function androidIncomingRing(volume:number, fallback:()=>void) {
  if (Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('IncomingRing')) return null;
  const plugin = native ??= registerPlugin<Ring>('IncomingRing');
  const id = Date.now() + '-' + (++sequence);
  let cancelled = false;
  const stop = () => void plugin.stop({id}).catch(()=>{});
  void plugin.start({id,volume}).then(() => { if (cancelled) stop(); }, () => {
    if (!cancelled) fallback();
  });
  return () => { cancelled = true; stop(); };
}
