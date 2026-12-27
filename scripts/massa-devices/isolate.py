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
