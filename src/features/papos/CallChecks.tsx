import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PhoneCall, Activity } from 'lucide-react';
import { androidFcm } from '@/features/native-push/client';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { Button } from '@/components/ui/button';



import { testPulse } from '@/lib/vibration';
import { useRingtonePreview, type RingtoneOptions } from '@/hooks/useRingtone';

const labels: Record<string,string> = {
pt:'Testar chamada|Parar teste|Diagnosticar chamadas|Simulação local|Notificações|Microfone|Câmara|Servidor|Não verificado|Activo|Inactivo ou recusado|Para confirmar a recepção, bloqueie o ecrã e peça a alguém que lhe ligue.|Vibração indisponível|Som desligado',
en:'Test call|Stop test|Check calls|Local simulation|Notifications|Microphone|Camera|Server|Unverified|Enabled|Off or denied|Lock the screen and ask someone to call to verify reception.|Vibration unavailable|Sound off',
fr:'Tester un appel|Arrêter le test|Diagnostic des appels|Simulation locale|Notifications|Microphone|Caméra|Serveur|Non vérifié|Activé|Désactivé ou refusé|Verrouillez l’écran et demandez à quelqu’un de vous appeler pour vérifier la réception.|Vibration indisponible|Son désactivé',
ar:'اختبار مكالمة|إيقاف الاختبار|تشخيص المكالمات|محاكاة محلية|الإشعارات|الميكروفون|الكاميرا|الخادم|لم يتم التحقق|مفعّل|معطّل أو مرفوض|اقفل الشاشة واطلب من شخص الاتصال بك للتحقق من الاستقبال.|الاهتزاز غير متاح|الصوت متوقف',
sw:'Jaribu simu|Simamisha jaribio|Kagua simu|Igizo kwenye kifaa|Arifa|Maikrofoni|Kamera|Seva|Haijathibitishwa|Imewashwa|Imezimwa au imekataliwa|Funga skrini na umwombe mtu akupigie ili kuthibitisha upokeaji.|Mtetemo haupatikani|Sauti imezimwa',
ln:'Meká libiangi|Sukisá komeka|Talá ndenge mabíangi esalaka|Komeka na telefone oyo|Mayebisi|Mikro|Kamera|Serveur|Etalelami naino te|Ezali kosala|Ekangami to eboyami|Kangá écran mpe sɛngá moto abenga yo mpo na kotala soki libiangi ekokóma.|Koningana ezali te|Mongongo ekangami',
sn:'Edza runhare|Misa kuyedza|Ongorora nhare|Kuyedza pafoni ino|Zviziviso|Maikorofoni|Kamera|Seva|Hazvina kusimbiswa|Yakabatidzwa|Yakadzimwa kana kurambwa|Kiya sikirini wokumbira mumwe munhu kuti akufonere kuti uone kana runhare ruchipinda.|Kudedera hakuwanikwi|Ruzha rwakadzimwa',
zu:'Hlola ucingo|Misa ukuhlola|Hlola izilungiselelo zezingcingo|Ukulingisa kule foni|Izaziso|Imakrofoni|Ikhamera|Iseva|Akuqinisekisiwe|Kuvuliwe|Kuvaliwe noma kunqatshiwe|Khiya isikrini bese ucela othile akushayele ukuze uqinisekise ukuthi izingcingo ziyangena.|Ukudlidliza akutholakali|Umsindo uvaliwe',
yo:'Dán ìpè wò|Dá ìdánwò dúró|Ṣàyẹ̀wò àwọn ìpè|Àfiwé lórí fóònù yìí|Àwọn ìfitónilétí|Ẹ̀rọ gbóhùngbóhùn|Kámẹ́rà|Sáfà|Kò tíì jẹ́rìí|Ó wà ní ṣíṣí|A pa á tàbí kọ̀ ọ́|Tì ojú fóònù kí o sì ní kí ẹnìkan pè ọ́ láti jẹ́rìí pé ìpè ń wọlé.|Ìgbọ̀n kò sí|Ohùn ti wa ni pípa',
am:'ጥሪ ሞክር|ሙከራውን አቁም|ጥሪዎችን መርምር|በዚህ ስልክ ላይ ሙከራ|ማሳወቂያዎች|ማይክሮፎን|ካሜራ|አገልጋይ|አልተረጋገጠም|ነቅቷል|ጠፍቷል ወይም ተከልክሏል|ጥሪ መቀበልዎን ለማረጋገጥ ማያ ገጹን ይቆልፉና አንድ ሰው እንዲደውልልዎ ይጠይቁ።|ንዝረት አይገኝም|ድምፅ ጠፍቷል'
};

const state = (value?: boolean) => value === true ? 9 : value === false ? 10 : 8;
const permission = (value: string) => value === 'granted' ? 9 : value === 'denied' ? 10 : 8;

async function diagnose() {
  const result = Array<number>(7).fill(8);
  await Promise.all([
    async () => {
      if (Capacitor.isPluginAvailable('PushNotifications')) result[0] = permission((await PushNotifications.checkPermissions()).receive);
      else if ('Notification' in window) result[0] = permission(Notification.permission);
    },
    ...['microphone','camera'].map((name,i) => async () => {
      result[i+1] = permission((await navigator.permissions.query({name: name as PermissionName})).state);
    }),
    async () => {
      const {callKitSupported,callKitBridge} = await import('@/features/native-push/callkit');
      if (callKitSupported()) result[6] = state((await callKitBridge().snapshot()).enabled);
    },
    async () => {
      const {supabase} = await import('@/integrations/supabase/client');
      const {data:{session}} = await supabase.auth.getSession();
      if (!session) return;
      const {isNativePush,wantsNativePush,nativeApi} = await import('@/features/native-push/client');
      if (!isNativePush()) {
        const {error} = await supabase.auth.getUser();
        if (!error) result[3] = 9;
        return;
      }
      const status = await nativeApi({action:'status'},session.access_token);
      result[3] = 9;
      if (wantsNativePush(session.user.id)) {
        result[4] = state(status.enabled);
        result[5] = state(status.voip);
      }
    }
  ].map(check => check().catch(() => undefined)));
  return result;
}

type Preferences = { ringtone_enabled?: boolean|null; ringtone_volume?: number|null; ringtone_pattern?: string|null; call_vibration_enabled?: boolean|null };
export default function CallChecks({settings, beforeTest}: {settings?: Preferences|null; beforeTest?: () => void}) {
  const {i18n} = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language || 'pt').split('-')[0];
  const l = (labels[lang] || labels.en).split('|');
  const volume = settings?.ringtone_volume ?? 0.5;
  const pattern = (settings?.ringtone_pattern ?? 'default') as RingtoneOptions['pattern'];
  const sound = settings?.ringtone_enabled !== false && volume > 0 && pattern !== 'silent';
  const vibrate = settings?.call_vibration_enabled ?? true;
  const {playPreview,stopRingtone} = useRingtonePreview({volume,pattern,ringtoneEnabled:sound,vibrationEnabled:false});
  const [active,setActive] = useState(false);
  const [failed,setFailed] = useState(false);
  const [busy,setBusy] = useState(false);
  const [rows,setRows] = useState<number[]>([]);
  useEffect(() => {
    if (!active) return;
    const end = () => { stopRingtone(); setActive(false); };
    const timer = window.setTimeout(end,5000);
    document.addEventListener('visibilitychange',end);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange',end); stopRingtone(); };
  },[active,stopRingtone]);
  function preview() {
    if (active) { setActive(false); stopRingtone(); return; }
    beforeTest?.();
    setFailed(false);
    setActive(true);
    if (sound) playPreview(5000);
    if (vibrate) void testPulse().then(ok => setFailed(!ok)).catch(() => setFailed(true));
  }
  return <div dir={lang==='ar'?'rtl':'ltr'} className="space-y-2 pt-2">
    <Button type="button" variant="outline" className="w-full h-auto min-h-11 whitespace-normal" disabled={!settings && !active} onClick={preview}>
      <PhoneCall className="size-4 me-2" />{active?l[1]:l[0]}
    </Button>
    {active && <div role="status" className="rounded-xl bg-muted p-3 text-center">
      <PhoneCall className="mx-auto animate-pulse" />{l[3]} · {sound?Math.round(volume*100)+'%':l[13]}
      {failed && <p>{l[12]}</p>}
    </div>}
    <Button type="button" variant="outline" className="w-full h-auto min-h-11 whitespace-normal" disabled={busy}
      onClick={async () => {
        setBusy(true); setRows([]);
        try { setRows(await Promise.race([diagnose(),new Promise<number[]>(resolve => setTimeout(() => resolve(Array(7).fill(8)),15000))])); }
        finally { setBusy(false); }
      }}><Activity className="size-4 me-2" />{l[2]}{busy && '…'}</Button>
    {rows.length>0 && <div role="status" className="text-sm space-y-2">
      {(androidFcm ? rows.slice(0,5) : rows).map((v,i) => <div key={i} className="flex flex-wrap justify-between gap-1">
        <span>{[...l.slice(4,8),androidFcm ? 'Firebase (Android)' : 'Push (iOS)','VoIP (iOS)','CallKit'][i]}</span>
        <span>{v===9?'🟢':v===10?'🔴':'🟡'} {l[v]}</span>
      </div>)}
      <p>{l[11]}</p>
    </div>}
  </div>;
}
