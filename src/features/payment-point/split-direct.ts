import { money, paymentAction, type PaymentOrder } from './api';
import { createChatConversation } from '@/lib/chat-conversations';
import { supabase } from '@/integrations/supabase/client';
import { notifyPaymentRequest } from '@/lib/call-push';

export type Delivery = {
  id: string;
  amount: number;
  recipient: string;
  groupId?: string;
};

export async function deliverSplit(
  owner: string,
  part: Delivery,
  active: () => boolean,
) {
  if (!active() || !owner || !part.recipient || part.recipient === owner)
    throw Error('recipient');
  const { data: session } = await supabase.auth.getSession();
  if (!active() || session.session?.user.id !== owner) throw Error('session');
  const lookup = supabase
    .from('contacts')
    .select('contact_user_id,is_blocked')
    .eq('user_id', owner)
    .eq('contact_user_id', part.recipient);
  const contact = part.groupId
    ? await lookup.maybeSingle()
    : await lookup.single();
  if (part.groupId) {
    const { splitGroup } = await import('./SplitInvite');
    const group = await splitGroup(owner, part.groupId);
    if (!group.members.some((m) => m.id === part.recipient))
      throw Error('membership');
  }
  if (
    !active() ||
    contact.error ||
    (!contact.data && !part.groupId) ||
    (contact.data &&
      (contact.data.contact_user_id !== part.recipient ||
        contact.data.is_blocked))
  )
    throw Error('contact');
  // The direct-chat RPC verifies both memberships and exactly two participants.
  const { data: chat, error } = await createChatConversation([part.recipient]);
  if (!active() || error || !chat?.id || chat.type !== 'direct')
    throw Error('conversation');
  const access = await supabase.rpc(
    'wallet_chat_allowed' as never,
    { p_conversation: chat.id } as never,
  );
  if (!active() || access.error || access.data !== true) throw Error('wallet');
  const order = await paymentAction<PaymentOrder>('view', part.id);
  if (
    !active() ||
    order.id !== part.id ||
    order.seller_id !== owner ||
    order.amount !== part.amount
  )
    throw Error('order');
  if (
    order.status !== 'pending' ||
    !(Date.parse(order.expires_at) > Date.now())
  )
    return order;
  const content = [
    'Pedido de pagamento · TESTE',
    order.description,
    money(order.amount),
    'Pagar pedido: https://www.yamilook.com/payment-point/' + order.id,
  ].join('\n');
  // Reuse the unique order UUID in the messages table so concurrent retries cannot duplicate it.
  const result = await supabase.from('messages').insert({
    id: order.id,
    sender_id: owner,
    conversation_id: chat.id,
    message_type: 'text',
    content,
  });
  if (result.error) {
    if (result.error.code !== '23505') throw result.error;
    const existing = await supabase
      .from('messages')
      .select('sender_id,conversation_id,content')
      .eq('id', order.id)
      .single();
    if (
      existing.error ||
      existing.data?.sender_id !== owner ||
      existing.data.conversation_id !== chat.id ||
      existing.data.content !== content
    )
      throw result.error;
  } else if (active()) void notifyPaymentRequest(order.id, chat.id);
  return order;
}
