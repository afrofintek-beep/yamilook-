import { maguelaIdentityCopy } from './maguela-identity-copy';
import { maguelaPickupCopy } from './maguela-pickup-copy';
import { entryTranslations } from './entry-translations';
import { appLanguages, normalizeAppLanguage } from './afroloc-languages';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// Only load Portuguese (default) synchronously, others will be lazy-loaded
import pt from './locales/pt.json';
import ptInterface from './interface/pt.json';
import ptResidence from './residence/pt.json';
import ptAfroloc from './afroloc/pt.json';
import ptAdminInterface from './admin-interface/pt.json';
import ptManuals from './manuals/pt.json';
import ptWallet from './wallet/pt.json';

const manualLoaders = import.meta.glob('./manuals/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;

const adminInterfaceLoaders = import.meta.glob('./admin-interface/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;
const afrolocLoaders = import.meta.glob('./afroloc/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;
const residenceLoaders = import.meta.glob('./residence/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;
const interfaceLoaders = import.meta.glob('./interface/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;
const walletLoaders = import.meta.glob('./wallet/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;

export const languages = appLanguages;

// Load banda overrides for urban tone
const loadBandaOverrides = async (): Promise<Record<string, unknown>> => {
  const bandaModule = await import('./locales/pt-banda.json');
  return bandaModule.default;
};

// Deep merge helper for translation objects
const deepMerge = (base: Record<string, unknown>, overrides: Record<string, unknown>): Record<string, unknown> => {
  const result = { ...base };
  for (const key of Object.keys(overrides)) {
    if (
      typeof overrides[key] === 'object' &&
      overrides[key] !== null &&
      !Array.isArray(overrides[key]) &&
      typeof result[key] === 'object' &&
      result[key] !== null
    ) {
      result[key] = deepMerge(result[key] as Record<string, unknown>, overrides[key] as Record<string, unknown>);
    } else {
      result[key] = overrides[key];
    }
  }
  return result;
};

// i18next looks for the exact plural form (Arabic has six) and otherwise falls back to Portuguese.
// Forms a dictionary does not provide use its own general one.
const completePlurals = (value: Record<string, unknown>): Record<string, unknown> => {
  const result = { ...value };
  for (const [key, entry] of Object.entries(value)) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) result[key] = completePlurals(entry as Record<string, unknown>);
    else if (key.endsWith('_other')) for (const form of ['zero', 'one', 'two', 'few', 'many']) result[key.replace(/other$/, form)] ??= entry;
  }
  return result;
};

// Lazy load language resources
const loadBaseLanguage = async (lng: string): Promise<{ translation: Record<string, unknown> }> => {
  // Handle banda variant
  if (lng === 'pt-banda' || lng === 'pt-BANDA') {
    const bandaOverrides = await loadBandaOverrides();
    return { translation: deepMerge(pt as Record<string, unknown>, bandaOverrides) };
  }

  switch (normalizeAppLanguage(lng)) {
    case 'yo':
      return { translation: (await import('./locales/yo.json')).default };
    case 'sn':
      return { translation: (await import('./locales/sn.json')).default };
    case 'zu':
      return { translation: (await import('./locales/zu.json')).default };
    case 'en':
      return { translation: (await import('./locales/en.json')).default };
    case 'kmb':
      return { translation: (await import('./locales/kmb.json')).default };
    case 'umb':
      return { translation: (await import('./locales/umb.json')).default };
    case 'kg':
      return { translation: (await import('./locales/kg.json')).default };
    case 'cjk':
      return { translation: (await import('./locales/cjk.json')).default };
    case 'fr':
      return { translation: (await import('./locales/fr.json')).default };
    case 'ln':
      return { translation: (await import('./locales/ln.json')).default };
    case 'sw':
      return { translation: (await import('./locales/sw.json')).default };
    case 'am':
      return { translation: (await import('./locales/am.json')).default };
    case 'ar':
      return { translation: (await import('./locales/ar.json')).default };
    default:
      return { translation: pt };
  }
};

const loadLanguage = async (lng: string) => {
  const code = normalizeAppLanguage(lng);
  const [resources, interfaceCopy, adminCopy, manualCopy, residenceCopy, afrolocCopy, walletCopy] = await Promise.all([
    loadBaseLanguage(lng),
    interfaceLoaders[`./interface/${code}.json`]?.() ?? Promise.resolve(ptInterface),
    adminInterfaceLoaders[`./admin-interface/${code}.json`]?.() ?? Promise.resolve(ptAdminInterface),
    manualLoaders[`./manuals/${code}.json`]?.() ?? Promise.resolve(ptManuals),
    residenceLoaders[`./residence/${code}.json`]?.() ?? Promise.resolve(ptResidence),
    afrolocLoaders[`./afroloc/${code}.json`]?.() ?? Promise.resolve(ptAfroloc),
    walletLoaders[`./wallet/${code === 'pt-banda' ? 'pt' : code}.json`]?.() ?? Promise.resolve({}),
  ]);
  return { translation: { ...completePlurals(resources.translation), entry: entryTranslations[code] || entryTranslations.pt }, interface: { ...interfaceCopy, ...adminCopy, ...manualCopy, ...residenceCopy, ...afrolocCopy, ...walletCopy, ...(maguelaPickupCopy[code] || maguelaPickupCopy.pt), ...(maguelaIdentityCopy[code] || maguelaIdentityCopy.pt) } };
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      pt: { translation: { ...pt, entry: entryTranslations.pt }, interface: { ...ptInterface, ...ptAdminInterface, ...ptManuals, ...ptResidence, ...ptAfroloc, ...ptWallet, ...maguelaPickupCopy.pt, ...maguelaIdentityCopy.pt } },
    },
    fallbackLng: { yo: ['en', 'pt'], sn: ['en', 'pt'], zu: ['en', 'pt'], default: ['pt'] },
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: typeof document !== 'undefined' && document.documentElement.dataset.brand === 'kosolola'
        ? ['querystring', 'localStorage', 'htmlTag']
        : ['querystring', 'localStorage', 'navigator'],
      lookupQuerystring: 'lang',
      convertDetectedLanguage: normalizeAppLanguage,
      caches: ['localStorage'],
    },
  });

export default i18n;

// Load before changing so the first render uses the requested translations.
let languageRequest = 0;
export async function changeAppLanguage(language: string) {
  const request = ++languageRequest;
  const code = normalizeAppLanguage(language);
  if (['yo', 'sn', 'zu'].includes(code) && !i18n.hasResourceBundle('en', 'translation')) {
    const english = await loadLanguage('en');
    i18n.addResourceBundle('en', 'translation', english.translation);
    i18n.addResourceBundle('en', 'interface', english.interface);
  }
  if (!i18n.hasResourceBundle(code, 'translation') || !i18n.hasResourceBundle(code, 'interface')) {
    const resources = await loadLanguage(code);
    i18n.addResourceBundle(code, 'translation', resources.translation);
    i18n.addResourceBundle(code, 'interface', resources.interface);
  }
  if (request === languageRequest) await i18n.changeLanguage(code);
}
function syncDocumentLanguage(language: string) {
  const code = normalizeAppLanguage(language);
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
}
i18n.on('languageChanged', (language) => {
  syncDocumentLanguage(language);
  // Existing Yamilook settings also call i18next directly.
  if (!i18n.hasResourceBundle(language, 'translation') || !i18n.hasResourceBundle(normalizeAppLanguage(language), 'interface')) {
    void changeAppLanguage(language).catch(() => { /* Keep the available fallback. */ });
  }
});
void changeAppLanguage(i18n.language || 'pt').then(() => syncDocumentLanguage(i18n.language)).catch(() => { /* Portuguese remains available offline. */ });
