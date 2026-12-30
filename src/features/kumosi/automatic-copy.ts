// Pilot-only wording. Keep it together so all ten locales can be reviewed
// independently of the existing interface catalogue.
const copy = {
 pt: ['Nos dois aparelhos, toque em Ligar por perto. Confirme o perfil e aceite o contacto explicitamente. É necessária Internet.',
      'A mostrar o cartão e a procurar por perto.', 'A mostrar o cartão.',
      'Opções avançadas', 'Mostrar apenas o meu cartão', 'Procurar apenas outras pessoas'],
 en: ['On both phones, tap Connect nearby. Check the profile and explicitly accept the contact. Internet is required.',
      'Showing your card and searching nearby.', 'Showing your card.',
      'Advanced options', 'Only show my card', 'Only search for people nearby'],
 fr: ['Sur les deux téléphones, appuyez sur Se connecter à proximité. Vérifiez le profil et acceptez explicitement le contact. Internet est nécessaire.',
      'Présentation de votre carte et recherche à proximité.', 'Présentation de votre carte.',
      'Options avancées', 'Afficher uniquement ma carte', 'Rechercher uniquement les personnes à proximité'],
 ar: ['على كلا الهاتفين، اضغط على الاتصال عن قرب. تحقق من الملف الشخصي واقبل جهة الاتصال صراحةً. يلزم الاتصال بالإنترنت.',
      'جارٍ عرض بطاقتك والبحث عن أجهزة قريبة.', 'جارٍ عرض بطاقتك.',
      'خيارات متقدمة', 'عرض بطاقتي فقط', 'البحث عن الأشخاص القريبين فقط'],
 am: ['በሁለቱም ስልኮች አቅራቢያ ለመገናኘት ይንኩ። መገለጫውን ያረጋግጡ እና ግንኙነቱን በግልጽ ይቀበሉ። ኢንተርኔት ያስፈልጋል።',
      'ካርድዎን በማሳየት እና በአቅራቢያ በመፈለግ ላይ።', 'ካርድዎን በማሳየት ላይ።',
      'የላቁ አማራጮች', 'ካርዴን ብቻ አሳይ', 'በአቅራቢያ ያሉ ሰዎችን ብቻ ፈልግ'],
 sw: ['Kwenye simu zote mbili, gusa Unganisha karibu. Hakiki wasifu na ukubali anwani mwenyewe. Intaneti inahitajika.',
      'Inaonyesha kadi yako na kutafuta vifaa vilivyo karibu.', 'Inaonyesha kadi yako.',
      'Chaguo za kina', 'Onyesha kadi yangu tu', 'Tafuta watu walio karibu tu'],
 ln: ['Na batelefone nyonso mibale, finá mpo na kokangana pene. Talá profil mpe ndimá contact yo moko. Internet esengeli.',
      'Ezali kolakisa karte na yo mpe koluka pene.', 'Ezali kolakisa karte na yo.',
      'Baponi mosusu', 'Lakisa kaka karte na ngai', 'Luká kaka bato ya pene'],
 yo: ['Lórí fóònù méjèèjì, tẹ bọ́tìnì ìsopọ̀ nítòsí. Ṣàyẹ̀wò profaili kí o sì gba ìbáṣepọ̀ náà fúnra rẹ. Íńtánẹ́ẹ̀tì ṣe pàtàkì.',
      'Ó ń fi káàdì rẹ hàn, ó sì ń wá ẹ̀rọ nítòsí.', 'Ó ń fi káàdì rẹ hàn.',
      'Àwọn àṣàyàn sí i', 'Fi káàdì mi hàn nìkan', 'Wá àwọn ènìyàn tó wà nítòsí nìkan'],
 sn: ['Pamafoni ese ari maviri, baya Batanidza pedyo. Tarisa nhoroondo yemushandisi uye bvuma munhu wacho pachena. Indaneti inodiwa.',
      'Kuratidza kadhi rako nekutsvaga pedyo.', 'Kuratidza kadhi rako.',
      'Dzimwe sarudzo', 'Ratidza kadhi rangu chete', 'Tsvaga vanhu vari pedyo chete'],
 zu: ['Kuzo zombili izingcingo, cindezela Xhuma eduze. Hlola iphrofayela bese wamukela oxhumana naye ngokwakho. I-inthanethi iyadingeka.',
      'Ibonisa ikhadi lakho futhi isesha eduze.', 'Ibonisa ikhadi lakho.',
      'Ezinye izinketho', 'Bonisa ikhadi lami kuphela', 'Sesha abantu abaseduze kuphela'],
} as const;
export function proximityCopy(locale: string) {
  const [instructions, automatic, hosting, advanced, showOnly, searchOnly] = copy[locale as keyof typeof copy] || copy.en;
  return { instructions, automatic, hosting, advanced, showOnly, searchOnly };
}
