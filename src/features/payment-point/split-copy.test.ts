import { describe, expect, it, vi } from 'vitest';
import { uiLocale } from '@/i18n/ui-copy';
import { splitText } from './split-copy';

vi.mock('@/i18n/ui-copy', () => ({ uiLocale: vi.fn() }));
describe('MASSA split copy', () => {
  it('localizes controls and preserves unrelated text', () => {
    for (const [locale, expected] of Object.entries({"pt":"Copiar pedido","en":"Copy request","fr":"Copier la demande","ln":"Kopiá lisɛngi","sw":"Nakili ombi","ar":"نسخ الطلب","am":"ጥያቄውን ቅዳ","sn":"Kopa chikumbiro","yo":"Ṣẹ̀dà ìbéèrè","zu":"Kopisha isicelo"})) {
      vi.mocked(uiLocale).mockReturnValue(locale);
      expect(splitText('Copiar pedido')).toBe(expected);
      expect(splitText('Ana · 1.200 Kz')).toBe('Ana · 1.200 Kz');
      expect(splitText('O limite por operação de teste é 1.000.000 Kz.')).toContain('Kz');
    }
  });
});