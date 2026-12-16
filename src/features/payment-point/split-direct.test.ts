import { beforeEach, expect, it, vi } from 'vitest';
import { deliverSplit } from './split-direct';
const m = vi.hoisted(() => ({
  contact: vi.fn(),
  group: vi.fn(),
  insert: vi.fn(),
  chat: vi.fn(),
  rpc: vi.fn(),
  view: vi.fn(),
  notify: vi.fn(),
  single: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u' } } } }),
    },
    rpc: m.rpc,
    from: (table: string) =>
      table === 'contacts'
        ? {
            select: () => ({
              eq: () => ({
                eq: () => ({ maybeSingle: m.contact, single: m.contact }),
              }),
            }),
          }
        : {
            insert: m.insert,
            select: () => ({ eq: () => ({ single: m.single }) }),
          },
  },
}));
vi.mock('@/lib/chat-conversations', () => ({ createChatConversation: m.chat }));
vi.mock('@/lib/call-push', () => ({ notifyPaymentRequest: m.notify }));
vi.mock('./api', () => ({ money: String, paymentAction: m.view }));
const part = { recipient: 'a', amount: 750000, id: 'order' };
const order = {
  ...part,
  status: 'pending',
  seller_id: 'u',
  expires_at: '2099-01-01',
  description: 'Parte',
};
const run = () => deliverSplit('u', part, () => true);
beforeEach(() => {
  vi.resetAllMocks();
  m.contact.mockResolvedValue({
    data: { contact_user_id: 'a', is_blocked: false },
  });
  m.chat.mockResolvedValue({ data: { id: 'private', type: 'direct' } });
  m.rpc.mockResolvedValue({ data: true });
  m.view.mockResolvedValue(order);
  m.insert.mockResolvedValue({});
});
it('sends one private payment card and confirms duplicate retries without another notification', async () => {
  await run();
  expect(m.chat).toHaveBeenCalledWith(['a']);
  const message = m.insert.mock.calls[0][0];
  expect(message).toMatchObject({
    id: 'order',
    sender_id: 'u',
    conversation_id: 'private',
    content: expect.stringContaining('payment-point/order'),
  });
  m.insert.mockResolvedValue({ error: { code: '23505' } });
  m.single.mockResolvedValue({ data: message });
  await run();
  expect(m.notify).toHaveBeenCalledOnce();
  m.single.mockResolvedValue({
    data: { ...message, conversation_id: 'other' },
  });
  await expect(run()).rejects.toThrow();
});
it('skips paid or expired orders', async () => {
  for (const patch of [{ status: 'paid' }, { expires_at: '2000-01-01' }]) {
    m.view.mockResolvedValue({ ...order, ...patch });
    await run();
  }
  expect(m.insert).not.toHaveBeenCalled();
});
it('refuses groups, denied wallets and mismatched amounts', async () => {
  m.contact.mockResolvedValueOnce({
    data: { contact_user_id: 'a', is_blocked: true },
  });
  await expect(run()).rejects.toThrow();
  expect(m.chat).not.toHaveBeenCalled();
  m.chat.mockResolvedValueOnce({ data: { id: 'group', type: 'group' } });
  await expect(run()).rejects.toThrow();
  m.rpc.mockResolvedValueOnce({ data: false });
  await expect(run()).rejects.toThrow();
  m.view.mockResolvedValue({ ...order, amount: 1 });
  await expect(run()).rejects.toThrow();
  expect(m.insert).not.toHaveBeenCalled();
});
vi.mock('./SplitInvite', () => ({ splitGroup: m.group }));
it('allows an invited non-contact only with verified membership', async () => {
  m.contact.mockResolvedValue({ data: null, error: null });
  const guest = { ...part, groupId: 'group' };
  m.group.mockResolvedValueOnce({ members: [] });
  await expect(deliverSplit('u', guest, () => true)).rejects.toThrow();
  expect(m.insert).not.toHaveBeenCalled();
  m.group.mockResolvedValueOnce({ members: [{ id: 'a' }] });
  await deliverSplit('u', guest, () => true);
  expect(m.insert).toHaveBeenCalledOnce();
});
