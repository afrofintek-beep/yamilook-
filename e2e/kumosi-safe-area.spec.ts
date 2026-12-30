import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('dark app theme preserves KUMOSI control contrast and safe-area scrollport', async ({ page }) => {
  await page.setContent('<html class="dark"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><body style="margin:0"><div class="kumosi-theme" style="--kumosi-safe-top:59px;--kumosi-safe-bottom:34px"><div class="kumosi-scroll"><div style="height:1200px;padding:16px"><button class="kumosi-action">Ligar por perto</button><button class="kumosi-action kumosi-outline">Ver cartão 1</button><button class="kumosi-action" disabled>Mostrar por Bluetooth</button><div style="height:1000px"></div><button class="kumosi-action kumosi-outline" id="last">Ver contactos</button></div></div></div></body></html>');
  await page.addStyleTag({ content: readFileSync('src/features/kumosi/kumosi.css','utf8') });
  await expect(page.locator('.kumosi-theme')).toHaveCSS('color-scheme','dark');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await expect(page.locator('.kumosi-theme')).toHaveCSS('color-scheme','light');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  const colors = await page.locator('button').evaluateAll(buttons => buttons.map(b => {
    const style = getComputedStyle(b);
    const luminance = (value: string) => {
      const rgb = value.match(/[\d.]+/g)!.slice(0,3).map(v => Number(v)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
      return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
    };
    const values=[luminance(style.color),luminance(style.backgroundColor)].sort((a,b)=>b-a);
    return (values[0]+.05)/(values[1]+.05);
  }));
  colors.forEach(ratio => expect(ratio).toBeGreaterThanOrEqual(4.5));
  const dimensions = await page.locator('.kumosi-scroll').evaluate(el => {
    const r = el.getBoundingClientRect();
    el.scrollTop = el.scrollHeight;
    const b = el.getBoundingClientRect();
    return { top:r.top, bottom:r.bottom, height:innerHeight, afterTop:b.top, afterBottom:b.bottom, scroll:el.scrollTop, windowScroll:scrollY };
  });
  expect(dimensions.top).toBeGreaterThanOrEqual(59);
  expect(dimensions.bottom).toBeLessThanOrEqual(dimensions.height-34+1);
  expect(dimensions.afterTop).toBe(dimensions.top);
  expect(dimensions.afterBottom).toBe(dimensions.bottom);
  expect(dimensions.scroll).toBeGreaterThan(0);
  expect(dimensions.windowScroll).toBe(0);
});
