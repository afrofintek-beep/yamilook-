
export interface PaymentOrder {
  id: string; seller_id: string; buyer_id?: string; seller_name?: string;
  amount: number; description: string; status: string; expires_at: string; own?: boolean;
  payment_provider?: string | null;
}
export interface Withdrawal {
  id: string; user_id: string; amount: number; destination: string;
  status: string; evidence?: string; created_at: string;
}
export interface Overview {
  mode: 'sandbox'; country_code: 'AO'; currency: 'AOA'; admin: boolean;
  wallet: { user_id: string; purchased: number; earned: number; reserved: number; merchant: boolean };
  orders: PaymentOrder[]; withdrawals: Withdrawal[];
  entries: { id: number; amount: number; operation: string; reference: string; created_at: string }[];
}
export class PaymentRejected extends Error {}
export async function paymentAction<T = { id: string }>(action: string, id?: string, amount?: number, text?: string): Promise<T> {
  const { supabase } = await import('@/integrations/supabase/client');
  const { data, error } = await supabase.rpc('payment_point_action' as never, {
    p_action: action, p_id: id ?? null, p_amount: amount ?? null, p_text: text ?? null,
  } as never);
  if (error) {
    if (/^[0-9A-Z]{5}$/.test(error.code || '')) throw new PaymentRejected(error.message);
    throw new Error(error.message);
  }
  return data as T;
}
export function parseAmount(value: string): number {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(normalized)) throw new Error('Introduza um valor com até duas casas decimais.');
  const amount = Math.round(Number(normalized) * 100);
  if (amount < 1 || amount > 100000000) throw new Error('O limite por operação de teste é 1.000.000 Kz.');
  return amount;
}
export const money = (value: number) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value / 100) + ' Kz';
export const orderLink = (id: string) => `${window.location.origin}${window.location.pathname.startsWith("/papos-app/") ? "/papos-app" : ""}/payment-point/${id}`;
export function parseOrderLink(value: string): string {
  const url = new URL(value);
  const publicOrigins = ['https://yamilook.com', 'https://www.yamilook.com'];
  const walletOrigins = [...publicOrigins, 'https://kosolola.com', 'https://www.kosolola.com'];
  const acceptsWalletOrder = walletOrigins.includes(window.location.origin) && walletOrigins.includes(url.origin);
  if (url.username || url.password || (url.origin !== window.location.origin && !acceptsWalletOrder)) throw new Error('Este QR não pertence à Yamilook.');
  const match = url.pathname.match(/^\/(?:papos-app\/)?payment-point\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i);
  if (!match) throw new Error('QR de pagamento inválido.');
  return match[1];
}
