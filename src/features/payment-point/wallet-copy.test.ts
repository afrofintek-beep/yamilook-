import { afterEach, expect, it } from 'vitest';
import i18n, { changeAppLanguage } from '@/i18n';
import { appLanguages } from '@/i18n/afroloc-languages';
import portuguese from '@/i18n/wallet/pt.json';
import { uiText } from '@/i18n/ui-copy';
import { walletServiceText } from './wallet-copy';

afterEach(() => changeAppLanguage('pt'));

it('localizes recognized service errors and uses a user-facing fallback for internal details', async () => {
  await changeAppLanguage('fr');
  expect(walletServiceText(new Error('Saldo insuficiente'))).toBe('Solde insuffisant');
  expect(walletServiceText(new Error('O valor excede o limite definido para a carteira')))
    .toBe('Le montant dépasse le plafond du portefeuille.');
  expect(walletServiceText(new Error('internal_error: request-id'))).toBe(uiText('Não foi possível concluir. Tenta novamente.'));
});

it('loads every wallet string in each active language with its interpolation variables', async () => {
  const variables = (value: string) => [...value.matchAll(/{{\s*(\w+)\s*}}/g)].map(match => match[1]).sort();
  for (const { code } of appLanguages) {
    await changeAppLanguage(code);
    for (const source of Object.keys(portuguese)) {
      const translated = i18n.getResource(code, 'interface', source, { keySeparator: false });
      expect(translated, `${code}: ${source}`).toBeTypeOf('string');
      expect(translated.trim(), `${code}: ${source}`).not.toBe('');
      expect(variables(translated), `${code}: ${source}`).toEqual(variables(source));
    }
  }
});
