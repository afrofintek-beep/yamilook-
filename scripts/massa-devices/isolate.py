from pathlib import Path
import os,shutil
assert os.environ['VITE_SUPABASE_URL']=='https://bloylbicrdmiuemdodpb.supabase.co'
assert os.environ['VITE_SUPABASE_PUBLISHABLE_KEY'].startswith('sb_publishable_')
def edit(file,old,new):
    path=Path(file)
    body=path.read_text()
    assert body.count(old)==1, old
    path.write_text(body.replace(old,new))
edit('android/app/build.gradle','(isKosolola ? "com.kosolola.app" :','(isKosolola ? "com.kosolola.app.massa" :')
edit('android/app/build.gradle','KOSOLOLA (Teste)','MASSA TAP Piloto')
edit('src/papos-main.tsx','<PaposApp />','<Pilot><PaposApp /></Pilot>')
edit('src/papos-main.tsx',"import React from 'react';","import React from 'react';\nimport Pilot from './MassaDevicePilot';")
shutil.copy('scripts/massa-devices/Pilot.tsx','src/MassaDevicePilot.tsx')
# Only the sandbox wallet ACL. Do not infer membership from authentication.
edit('src/features/integration-access/api.ts',"  const result = await manage('status',", """  if (import.meta.env.VITE_SUPABASE_URL==='https://bloylbicrdmiuemdodpb.supabase.co') {
    const {data:{user}}=await supabase.auth.getUser();
    const {data,error}=await supabase.rpc('has_wallet_access' as never);
    if(!user || error) throw new Error('integration_access_unavailable');
    return {userId:user.id, wallet:data===true, googleMaps:false, maguela:false, admin:false, businessRegistration:false};
  }
  const result = await manage('status',""")


# Install only in a disposable MASSA pilot checkout. Regular apps stay unchanged.
pay = 'src/features/payment-point/'
shutil.copy('scripts/massa-devices/checkout/format.ts', pay+'TapFormat.ts')
edit(pay+'TapPanel.tsx', "import { useEffect,", "import { encodeTap } from './TapFormat';\nimport { useEffect,")
edit(pay+'TapPanel.tsx', 'money, orderLink, parseAmount', 'money, parseAmount')
edit(pay+'TapPanel.tsx', 'value={orderLink(order.id)}', 'value={encodeTap(order.id)}')
edit(pay+'PaymentPoint.tsx', "import { TapPanel,", "import { encodeTap } from './TapFormat';\nimport { TapPanel,")
edit(pay+'PaymentPoint.tsx','value={orderLink(order.id)}',"""value={order.description === 'NFC · MASSA/KUMBU · TAP · Simulação' ? encodeTap(order.id) : orderLink(order.id)}""")
edit(pay+'bill.ts',"import { parseOrderLink }", "import { decodeTap } from './TapFormat';\nimport { parseOrderLink }")
edit(pay+'bill.ts','  const code = raw.trim();',"""  if (raw.startsWith('MASSA:')) return decodeTap(raw);
  const code = raw.trim();""")

# Open the secure checkout without sharing a session or placing an amount in the URL.
shutil.copy('scripts/massa-devices/checkout/SiteLink.tsx', pay+'SiteLink.tsx')
edit(pay+'SiteLink.tsx', "from './format'", "from './TapFormat'")
edit('src/MassaDevicePilot.tsx', 'import React,',"""import {SiteLink} from '@/features/payment-point/SiteLink';
import React,""")
edit('src/MassaDevicePilot.tsx', '<div className="border-t', '<SiteLink/><div className="border-t')
edit(pay+'PaymentPoint.tsx', "import { encodeTap }", "import { SiteLink } from './SiteLink';\nimport { encodeTap }")
edit(pay+'PaymentPoint.tsx', '<Button disabled={busy || debitUnavailable || orderPaymentBlocked || !wallet || wallet.purchased + wallet.earned < order.amount} onClick={() => {',
 """{order.description==='NFC · MASSA/KUMBU · TAP · Simulação' ? <SiteLink id={order.id}/> : <Button disabled={busy || debitUnavailable || orderPaymentBlocked || !wallet || wallet.purchased + wallet.earned < order.amount} onClick={() => {""")
edit(pay+'PaymentPoint.tsx', '>{uiText("Confirmar simulação")}</Button></>}', '>{uiText("Confirmar simulação")}</Button>}</>}')
edit(pay+'PaymentPoint.tsx', "{order.own && order.status === 'paid' && !['appypay', 'unitel'].includes(order.payment_provider || '') && !externalOrderConfirmed && <Button",
 """{order.own && order.status==='paid' && order.description==='NFC · MASSA/KUMBU · TAP · Simulação' && <SiteLink id={order.id}/>}
        {order.own && order.description!=='NFC · MASSA/KUMBU · TAP · Simulação' && order.status === 'paid' && !['appypay', 'unitel'].includes(order.payment_provider || '') && !externalOrderConfirmed && <Button""")
edit(pay+'PaymentPoint.tsx', '{order.id === id && ((order.own', "{order.description!=='NFC · MASSA/KUMBU · TAP · Simulação' && order.id === id && ((order.own")
