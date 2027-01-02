import {test,expect} from '@playwright/test';
import {build} from 'esbuild';
import path from 'node:path';

test('iPhone director stages a photo, takes it to program and loses controls on revoke',async({page})=>{
  const result=await build({
    entryPoints:['e2e/studio-director.fixture.tsx'],bundle:true,write:false,outdir:'out',
    alias:{'@':path.resolve('src')},jsx:'automatic',
    define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},
    plugins:[{name:'offline-room',setup(b){
      b.onResolve({filter:/StudioLibrary$|StudioLiveRehearsal$|ui-copy$|supabase\/client$|react-query$/},
        ()=>({path:'stubs',namespace:'offline'}));
      b.onLoad({filter:/.*/,namespace:'offline'},()=>({contents:`
        export const StudioLiveRehearsal=()=>null, StudioLibrary=()=>null, uiText=s=>s,
          supabase={}, useQuery=()=>({data:['pc','phone']});
      `}));
    }}]
  });
  await page.route('**/test-room',route=>route.fulfill({contentType:'text/html',body:`
    <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      *{box-sizing:border-box}body:not(.pc) #pc,body.pc #phone{visibility:hidden}
      .h-screen-safe,.h-full{height:100%}.w-full{width:100%}.object-contain{object-fit:contain}
      button{color:inherit;border:none}img{max-width:100%}p,figure{margin:0}
    </style>
    <div id="pc"></div><div id="phone"></div>`}));
  await page.goto('/test-room');
  await page.addStyleTag({content:result.outputFiles.find(f=>f.path.endsWith('.css'))!.text});
  await page.addScriptTag({content:result.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
  const phone=page.locator('#phone'),pc=page.locator('#pc');
  const switchDevice=(desktop:boolean)=>page.evaluate(v=>{document.body.classList.toggle('pc',v);},desktop);
  for(const [width,height] of [[390,844],[844,390],[390,844]]){
    await page.setViewportSize({width,height});
    await expect.poll(()=>phone.locator('.oj-watermark').evaluate(img=>{
      const frame=img.parentElement!.querySelector('video')!.getBoundingClientRect();
      const rect=img.getBoundingClientRect(),unit=Math.min(frame.width/16,frame.height/9);
      const left=frame.x+(frame.width-16*unit)/2,top=frame.y+(frame.height-9*unit)/2;
      return unit>0&&rect.width>0&&rect.x>left&&rect.y>top&&rect.right<left+16*unit&&rect.bottom<top+9*unit;
    })).toBe(true);
  }
  await phone.getByRole('button',{name:'Multimédia'}).click();
  await expect(phone.getByText(/O anfitrião deve abrir/)).toBeVisible();
  await switchDevice(true);
  await pc.getByRole('button',{name:/Bastidores/}).click();
  await pc.getByLabel('Nomear realizador').selectOption('phone');
  await pc.getByRole('button',{name:'Nomear realizador'}).click();
  await pc.getByLabel(/Enviar ao realizador/).check();
  await switchDevice(false);
  await phone.getByLabel(/Tenho autorização/).check();
  const image=await page.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=320;c.height=180;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='rgb(223, 64, 32)';ctx.fillRect(0,0,320,180);
    return c.toDataURL().split(',')[1];
  });
  await phone.locator('input[type=file]').setInputFiles({name:'ensaio.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await phone.getByRole('button',{name:'Enviar para o anfitrião'}).click();
  await expect(phone.getByText('Fotografia preparada no computador')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-scene','cameras');
  await phone.getByRole('button',{name:'Aplicar cena ao programa'}).click();
  await expect(page.locator('body')).toHaveAttribute('data-scene','media');
  const preview=phone.getByAltText('Programa recebido do anfitrião');
  await expect(preview).toBeVisible();
  await expect.poll(()=>preview.evaluate(el=>{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
    const image=el as HTMLImageElement;
    if(!image.naturalWidth)return false;
    ctx.drawImage(image,0,0,100,100);
    const [r,g,b]=ctx.getImageData(50,50,1,1).data;
    return r>170&&g<100&&b<90;
  })).toBe(true);
  await switchDevice(true);
  await pc.getByRole('button',{name:'Revogar'}).click();
  await switchDevice(false);
  await expect(phone.getByText(/O anfitrião deve abrir/)).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect(page.locator('body')).toHaveAttribute('data-scene','media');
});
