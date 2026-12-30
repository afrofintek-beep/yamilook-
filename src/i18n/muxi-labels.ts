// Menu, composer and theme controls shared by the desktop and compact layouts.
interface MuxiLabels { business: string; themeError: string; toggle: string; composer: string }
const labels: Record<string, MuxiLabels> = {
  pt: { business: 'Negócios', themeError: 'Não foi possível sincronizar o tema.', toggle: 'Alternar entre modo claro e escuro', composer: 'O que se passa na tua banda?' },
  en: { business: 'Businesses', themeError: 'Could not sync the theme.', toggle: 'Switch between light and dark mode', composer: 'What’s happening in your neighbourhood?' },
  fr: { business: 'Entreprises', themeError: 'Impossible de synchroniser le thème.', toggle: 'Passer du mode clair au mode sombre et inversement', composer: 'Quoi de neuf dans ton quartier ?' },
  ar: { business: 'الأعمال', themeError: 'تعذرت مزامنة المظهر.', toggle: 'التبديل بين الوضع الفاتح والداكن', composer: 'ماذا يحدث في حيّك؟' },
  am: { business: 'ንግዶች', themeError: 'ገጽታውን ማመሳሰል አልተቻለም።', toggle: 'በብርሃን እና በጨለማ ሁነታ መካከል ቀይር', composer: 'በአካባቢዎ ምን እየተከሰተ ነው?' },
  sw: { business: 'Biashara', themeError: 'Imeshindikana kusawazisha mandhari.', toggle: 'Badilisha kati ya hali angavu na hali nyeusi', composer: 'Kuna nini mtaani kwako?' },
  ln: { business: 'Mimbongo', themeError: 'Tokoki te koyokanisa langi ya emoniseli.', toggle: 'Bongola emoniseli kati na pole mpe molili', composer: 'Nini ezali koleka na kartye na yo?' },
  yo: { business: 'Àwọn òwò', themeError: 'A kò lè mú àwọ̀ ìṣàfihàn bá ara mu.', toggle: 'Yí padà láàárín ìmọ́lẹ̀ àti òkùnkùn', composer: 'Kí ló ń ṣẹlẹ̀ ládùúgbò rẹ?' },
  sn: { business: 'Mabhizimisi', themeError: 'Hatina kukwanisa kuenzanisa dingindira.', toggle: 'Chinja pakati pechiedza nerima', composer: 'Chii chiri kuitika munharaunda yako?' },
  zu: { business: 'Amabhizinisi', themeError: 'Ayikwazanga ukuvumelanisa itimu.', toggle: 'Shintsha phakathi kwemodi ekhanyayo nemnyama', composer: 'Kwenzekani endaweni yangakini?' },
};

export const muxiLabels = (locale: string) => labels[locale] ?? labels.pt;
