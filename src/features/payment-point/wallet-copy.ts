import i18n from '@/i18n';
import { uiText } from '@/i18n/ui-copy';
import catalogue from '@/i18n/wallet/pt.json';

/** Resolve only fixed copy we ship. Account data and service details never become translation keys. */
export function walletCopy(source: string, values?: Record<string, string | number>): string {
  if (!Object.prototype.hasOwnProperty.call(catalogue, source)) return source;
  return i18n.t(source, { ns: 'interface', keySeparator: false, nsSeparator: false, defaultValue: source, ...values });
}

export function walletServiceText(error: unknown, fallback = uiText('Não foi possível concluir. Tenta novamente.')): string {
  const message = error instanceof Error ? error.message : '';
  switch (message) {
    case 'As saídas de dinheiro estão bloqueadas': return uiText('As saídas de dinheiro estão bloqueadas.');
    case 'Confirme primeiro a sessão com o segundo factor da sua conta.':
    case 'Para registar a primeira chave, confirme a sessão com o segundo factor da sua conta.':
      return uiText('Confirma a sessão com o segundo factor da tua conta.');
    case 'Saldo elegível insuficiente': return uiText('Saldo elegível insuficiente');
    case 'O valor excede o limite definido para a carteira': return uiText('O valor excede o limite definido para a carteira.');
    case 'Saldo insuficiente': return uiText('Saldo insuficiente');
    case 'Operação indisponível':
    case 'Pedido indisponível': return uiText('Pedido indisponível. Actualize a carteira.');
    case 'Valor inválido':
    case 'Valor fora do saldo disponível': return uiText('Valor inválido');
    case 'Sessão necessária': return walletCopy('Entre novamente na carteira.');
    case 'Acesso reservado':
    case 'Sem permissão': return uiText('Acesso reservado');
    default: return Object.prototype.hasOwnProperty.call(catalogue, message) ? walletCopy(message) : fallback;
  }
}
