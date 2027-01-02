import {expect,it,vi} from 'vitest';
import {StudioMediaAudio} from './studio-media-audio';
it('routes media only to recorder and disconnects on pause or scene change',()=>{
 const source={connect:vi.fn(),disconnect:vi.fn()},gain={gain:{value:0},connect:vi.fn(),disconnect:vi.fn()};
 const ctx={createMediaElementSource:vi.fn(()=>source),createGain:vi.fn(()=>gain)} as unknown as AudioContext;
 const dest={} as MediaStreamAudioDestinationNode;
 const element={muted:true} as HTMLVideoElement;
 const mixer=new StudioMediaAudio(ctx,dest);
 mixer.sync({element,volume:.5});
 expect(source.connect).toHaveBeenCalledWith(gain);expect(gain.connect).toHaveBeenCalledWith(dest);expect(gain.gain.value).toBe(.5);
 mixer.sync({element,volume:2});expect(gain.gain.value).toBe(1);
 mixer.sync(null);expect(element.muted).toBe(true);expect(source.disconnect).toHaveBeenCalledWith(gain);
 mixer.sync({element,volume:.2});expect(ctx.createMediaElementSource).toHaveBeenCalledTimes(1);mixer.dispose();
});
