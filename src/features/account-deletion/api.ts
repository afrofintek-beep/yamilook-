import { supabase } from '@/integrations/supabase/client';

export type DeletionRequest = {
  id: string;
  requested_at: string;
  processing_days: number;
};
export type DeletionStatus = {
  processingDays: number | null;
  request: DeletionRequest | null;
};

function validDays(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export async function accountDeletion(action: 'status' | 'submit', signal?: AbortSignal): Promise<DeletionStatus> {
  const { data, error } = await supabase.functions.invoke('request-account-deletion', {
    body: { action },
    signal,
    timeout: 15000,
  });
  if (error || !data || (data.processingDays !== null && !validDays(data.processingDays))) {
    throw new Error('account_deletion_unavailable');
  }
  const receipt = data.request;
  if (receipt !== null && (!receipt || typeof receipt.id !== 'string'
    || !Number.isFinite(Date.parse(receipt.requested_at)) || !validDays(receipt.processing_days))) {
    throw new Error('account_deletion_invalid_receipt');
  }
  if (action === 'submit' && !receipt) throw new Error('account_deletion_missing_receipt');
  return { processingDays: data.processingDays, request: receipt };
}
