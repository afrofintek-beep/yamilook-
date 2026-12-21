// Slash-separated alternatives, with the displayed phrase first.
const packs = {
  "pt": {
    "tag": "pt-PT",
    "total": "Total",
    "title": "Título",
    "count": "Somos",
    "add": "Adicionar",
    "remove": "Retirar",
    "summary": "Resumo",
    "reset": "Recomeçar",
    "equal": "Dividir igualmente",
    "price": "a",
    "fixTotal": "Corrigir total",
    "fixTitle": "Corrigir título",
    "clear": "Limpar participantes",
    "dinner": "Jantar",
    "water": "águas",
    "numbers": "quatro",
    "thousand": "mil",
    "thirty": "trinta",
    "hint": "Escolha português no ditado do teclado ou escreva.",
    "blocked": "pagar"
  },
  "en": {
    "tag": "en-US",
    "total": "Total/the total is/the bill was",
    "title": "Title/expense name",
    "count": "We are/there are/split between",
    "add": "Add/include",
    "remove": "Remove/delete",
    "summary": "Summary/help/repeat",
    "reset": "Start over/restart/reset",
    "equal": "Split equally/split evenly",
    "price": "at/for",
    "fixTotal": "Change total/correct total",
    "fixTitle": "Change title/correct title",
    "clear": "Clear participants",
    "dinner": "Dinner",
    "water": "waters",
    "numbers": "one two three four five six seven eight nine ten",
    "thousand": "thousand",
    "thirty": "thirty",
    "hint": "Choose English for keyboard dictation or type.",
    "blocked": "pay/send/transfer/charge/authorize"
  },
  "fr": {
    "tag": "fr-FR",
    "total": "Total/le total est de/montant",
    "title": "Titre/nom de la dépense",
    "count": "Nous sommes/on est/diviser entre",
    "add": "Ajouter/ajoute",
    "remove": "Retirer/retire/enlever",
    "summary": "Résumé/aide/répéter",
    "reset": "Recommencer/recommence",
    "equal": "Partager à parts égales/diviser également",
    "price": "à/pour",
    "fixTotal": "Corriger le total/modifier le total",
    "fixTitle": "Corriger le titre/modifier le titre",
    "clear": "Effacer les participants",
    "dinner": "Dîner",
    "water": "eaux",
    "numbers": "un deux trois quatre cinq six sept huit neuf dix",
    "thousand": "mille",
    "thirty": "trente",
    "hint": "Sélectionnez le français pour la dictée du clavier ou écrivez.",
    "blocked": "payer/paie/paye/envoyer/envoie/virer/transférer"
  },
  "ln": {
    "tag": "ln-CD",
    "total": "Motángo mobimba/nyonso/total",
    "title": "Motó ya likambo/nkombo/titre",
    "count": "Tozali/biso tozali",
    "add": "Bakisá",
    "remove": "Longolá",
    "summary": "Bokuse/na mokuse/lisalisi",
    "reset": "Bandá lisusu",
    "equal": "Kabolá ndenge moko/kabolá ndenge se",
    "price": "na",
    "fixTotal": "Bongisá motángo",
    "fixTitle": "Bongisá nkombo",
    "clear": "Longolá bato nyonso",
    "dinner": "Bilei",
    "water": "mai",
    "numbers": "moko mibale misato minei mitano motoba nsambo mwambe libwa zomi",
    "thousand": "nkóto",
    "thirty": "ntuku misato",
    "hint": "Poná lingála na klavye mpo na koloba to komá.",
    "blocked": "futá/tindá/kofuta/kotinda"
  },
  "sw": {
    "tag": "sw-KE",
    "total": "Jumla/jumla ni",
    "title": "Kichwa/jina",
    "count": "Tuko/tuna watu",
    "add": "Ongeza",
    "remove": "Ondoa",
    "summary": "Muhtasari/msaada",
    "reset": "Anza upya",
    "equal": "Gawa sawa/gawanya sawa",
    "price": "kwa",
    "fixTotal": "Badili jumla",
    "fixTitle": "Badili kichwa",
    "clear": "Futa washiriki",
    "dinner": "Chakula",
    "water": "maji",
    "numbers": "moja mbili tatu nne tano sita saba nane tisa kumi",
    "thousand": "elfu",
    "thirty": "thelathini",
    "hint": "Chagua Kiswahili kwenye kibodi ili kutamka au uandike.",
    "blocked": "lipa/tuma/hamisha"
  },
  "ar": {
    "tag": "ar-SA",
    "total": "المجموع/الإجمالي/المبلغ",
    "title": "العنوان/عنوان",
    "count": "نحن/عدد الأشخاص",
    "add": "أضف/إضافة",
    "remove": "احذف/إزالة",
    "summary": "ملخص/الملخص/مساعدة",
    "reset": "ابدأ من جديد",
    "equal": "قسم بالتساوي/تقسيم بالتساوي",
    "price": "بسعر/مقابل",
    "fixTotal": "تعديل المجموع",
    "fixTitle": "تعديل العنوان",
    "clear": "مسح المشاركين",
    "dinner": "العشاء",
    "water": "مياه",
    "numbers": "واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة",
    "thousand": "ألف/ألفا/آلاف",
    "thirty": "ثلاثون/ثلاثين",
    "hint": "اختر العربية للإملاء بلوحة المفاتيح أو اكتب.",
    "blocked": "ادفع/دفع/أرسل/إرسال/حول/تحويل"
  },
  "am": {
    "tag": "am-ET",
    "total": "ድምር/ጠቅላላ",
    "title": "ርዕስ",
    "count": "ብዛት/ሰዎች",
    "add": "ጨምር",
    "remove": "አስወግድ",
    "summary": "ማጠቃለያ/እርዳታ",
    "reset": "እንደገና ጀምር",
    "equal": "እኩል ክፈል",
    "price": "በ",
    "fixTotal": "ድምር አስተካክል",
    "fixTitle": "ርዕስ አስተካክል",
    "clear": "ተሳታፊዎችን አጽዳ",
    "dinner": "እራት",
    "water": "ውሃ",
    "numbers": "አንድ ሁለት ሶስት አራት አምስት ስድስት ሰባት ስምንት ዘጠኝ አስር",
    "thousand": "ሺህ",
    "thirty": "ሰላሳ",
    "hint": "ለድምፅ ግቤት በቁልፍ ሰሌዳው አማርኛን ይምረጡ ወይም ይጻፉ።",
    "blocked": "ክፈልልኝ/ላክ/አስተላልፍ"
  },
  "sn": {
    "tag": "sn-ZW",
    "total": "Mari yose/mari yese",
    "title": "Musoro/zita",
    "count": "Tiri",
    "add": "Wedzera",
    "remove": "Bvisa",
    "summary": "Pfupiso/rubatsiro",
    "reset": "Tanga patsva",
    "equal": "Govana zvakaenzana",
    "price": "pa",
    "fixTotal": "Gadzirisa mari",
    "fixTitle": "Gadzirisa musoro",
    "clear": "Bvisa vanhu vose",
    "dinner": "Manheru",
    "water": "mvura",
    "numbers": "imwe mbiri nhatu ina shanu nhanhatu nomwe sere pfumbamwe gumi",
    "thousand": "chiuru/zviuru",
    "thirty": "makumi matatu",
    "hint": "Sarudza chiShona pakibhodhi kuti utaure kana kunyora.",
    "blocked": "bhadhara/tumira"
  },
  "yo": {
    "tag": "yo-NG",
    "total": "Àpapọ̀/àpapọ̀ owó",
    "title": "Àkọlé",
    "count": "A jẹ́",
    "add": "Fi kún/ṣàfikún",
    "remove": "Yọ",
    "summary": "Àkótán/ìrànlọ́wọ́",
    "reset": "Bẹ̀rẹ̀ lẹ́ẹ̀kan sí i",
    "equal": "Pín dọ́gba",
    "price": "ní",
    "fixTotal": "Ṣàtúnṣe àpapọ̀",
    "fixTitle": "Ṣàtúnṣe àkọlé",
    "clear": "Yọ gbogbo ènìyàn",
    "dinner": "Oúnjẹ",
    "water": "omi",
    "numbers": "ọ̀kan méjì mẹ́ta mẹ́rin márùn-ún mẹ́fà méje mẹ́jọ mẹ́sàn-án mẹ́wàá",
    "thousand": "ẹgbẹ̀rún",
    "thirty": "ọgbọ̀n",
    "hint": "Yan Yorùbá lórí àtẹ bọ́tìnnì láti sọ tàbí kọ ọ́.",
    "blocked": "sanwó/firánṣẹ́/gbéwọlé"
  },
  "zu": {
    "tag": "zu-ZA",
    "total": "Isamba/inani",
    "title": "Isihloko",
    "count": "Sibangu/singu",
    "add": "Faka/engeza",
    "remove": "Susa",
    "summary": "Isifinyezo/usizo",
    "reset": "Qala kabusha",
    "equal": "Hlukanisa ngokulinganayo",
    "price": "ngo",
    "fixTotal": "Lungisa isamba",
    "fixTitle": "Lungisa isihloko",
    "clear": "Susa bonke",
    "dinner": "Isidlo",
    "water": "amanzi",
    "numbers": "kunye kubili kuthathu kune kuhlanu isithupha isikhombisa isishiyagalombili isishiyagalolunye ishumi",
    "thousand": "inkulungwane/izinkulungwane",
    "thirty": "amashumi amathathu",
    "hint": "Khetha isiZulu kukhibhodi ukuze ukhulume noma uthayiphe.",
    "blocked": "khokha/thumela/dlulisa"
  }
};

type Pack = typeof packs.pt;
const pack = (lang: string): Pack => Object.prototype.hasOwnProperty.call(packs, lang) ? packs[lang as keyof typeof packs] : packs.pt;
const first = (s: string) => s.split('/')[0];
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const variants = (s: string) => fold(s).split('/').sort((a,b)=>b.length-a.length);

export function voiceHelp(lang: string) {
  const p = pack(lang);
  const total = first(p.total)+' 30000';
  const item = first(p.add)+' 3 '+p.water+' '+first(p.price)+' 2500';
  const common = [total, first(p.title)+' '+p.dinner];
  return { tag:p.tag, hint:p.hint, total, item,
    quick:[...common,first(p.equal),item].join(' · '),
    guide:[...common,first(p.count)+' 4',first(p.add)+' Ana',first(p.remove)+' Ana',
      ...[p.summary,p.reset,p.fixTotal,p.fixTitle,p.clear].map(first)].join(' · ') };
}

function numberInput(raw:string, p:Pack) {
  const value = fold(raw).replace(/\s+(?:kz|aoa|kwanzas?|كوانزا)$/u,'').replace(/٬/g,' ').replace(/٫/g,',');
  if (value === 'une' && p === packs.fr) return '1';
  const words = fold(p.numbers).split(' ');
  const small = (s:string) => /^\d{1,3}$/.test(s) ? Number(s) :
    variants(p.thirty).includes(s) ? 30 :
    p === packs.en && ['twenty','forty','fifty','sixty','seventy','eighty','ninety'].includes(s)
      ? ['','','twenty','','forty','fifty','sixty','seventy','eighty','ninety'].indexOf(s)*10
      : p === packs.fr && ['vingt','quarante','cinquante','soixante'].includes(s)
      ? ['','','vingt','','quarante','cinquante','soixante'].indexOf(s)*10
      : words.indexOf(s)+1;
  if (p === packs.en && /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(value)) return value.replace(/,/g,'');
  if (/^\d+(?:[,.]\d{1,2})?$|^\d{1,3}([. ]\d{3})+(,\d{1,2})?$/.test(value)) return value;
  for (const scale of variants(p.thousand)) {
    if (value === scale) return ['آلاف','zviuru','izinkulungwane'].includes(scale) ? '' : '1000';
    const n = value.startsWith(scale+' ') ? small(value.slice(scale.length+1))
      : value.endsWith(' '+scale) ? small(value.slice(0,-scale.length-1)) : 0;
    if (n) return String(n*1000);
  }
  return small(value) ? String(small(value)) : '';
}

// Translate only the instruction. The existing parser validates the draft and amounts.
export function asDraftCommand(raw:string,lang:string,freeTitle=false):string {
  const p = pack(lang);
  if (p === packs.pt) return raw;
  const text = raw.trim().replace(/[.!?؟።]+$/u,'').replace(/\s+/g,' ')
    .replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
  const key = fold(text);
  const exact = [[p.summary,'resumo'],[p.reset,'recomeçar'],[p.equal,'dividir igualmente'],
    [p.fixTotal,'corrigir total'],[p.fixTitle,'corrigir título'],[p.clear,'limpar participantes']];
  for (const [phrase,cmd] of exact) if(variants(phrase).includes(key)) return cmd;
  if (variants(p.blocked).some(w=>key.split(/[\s,؛،]+/).includes(w))) return '';
  function tail(phrase:string) {
    for (const prefix of variants(phrase)) {
      if(key.startsWith(prefix+' ')) return text.split(' ').slice(prefix.split(' ').length).join(' ');
    }
    return '';
  }
  const total = tail(p.total);
  if(total) {
    const amount = numberInput(total,p);
    return amount ? 'total '+amount : 'total';
  }
  const title = tail(p.title);
  if(title) return 'título '+title;
  const count = tail(p.count);
  if(count) return 'somos '+(numberInput(count.replace(/ (people|personnes|watu|bato|أشخاص)$/i,''),p)||'0');
  if(p === packs.zu && /^(sibangu|singu)[ -]?\d+$/.test(key)) return 'somos '+key.replace(/\D/g,'');
  const remove = tail(p.remove);
  if(remove) return 'retirar '+remove;
  const add = tail(p.add);
  if(add) {
    const tokens = add.split(' ');
    let at = tokens.length-1;
    while(at>0 && !variants(p.price).includes(fold(tokens[at]))) at--;
    if(at>0) {
      const amount = numberInput(tokens.slice(at+1).join(' '),p);
      if(!amount) return '';
      const label = tokens.slice(0,at);
      const qty = numberInput(label[0],p);
      if(qty && label.length>1) {
        if(!/^\d+$/.test(qty)) return '';
        label[0] = qty;
      }
      return 'adicionar '+label.join(' ')+' a '+amount;
    }
    return 'adicionar '+add;
  }
  const amount = numberInput(text,p);
  if(amount) return amount;
  if (freeTitle && text) return 'título '+text;
  return text;
}
