import { createClient } from 'npm:@supabase/supabase-js@2.90.1';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const fields = 'id, requested_at, processing_days';

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);

  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return reply({ error: 'unauthenticated' }, 401);
  const payload = await request.json().catch(() => null);
  const action = payload?.action;
  if (action !== 'status' && action !== 'submit') return reply({ error: 'invalid_action' }, 400);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return reply({ error: 'unavailable' }, 503);

  try {
    const options = { auth: { autoRefreshToken: false, persistSession: false } };
    const authClient = createClient(url, anonKey, options);
    const { data, error } = await authClient.auth.getUser(token);
    const userId = data.user?.id;
    if (error || !userId) return reply({ error: 'unauthenticated' }, 401);

    const configuredDays = Number(Deno.env.get('YAMILOOK_ACCOUNT_DELETION_PROCESSING_DAYS'));
    const processingDays = Number.isInteger(configuredDays) && configuredDays > 0 && configuredDays <= 32767
      ? configuredDays : null;
    const db = createClient(url, serviceKey, options);
    const lookup = () => db.from('account_deletion_requests').select(fields).eq('user_id', userId).maybeSingle();
    const state = (receipt: unknown) => reply({ processingDays, request: receipt });

    const existing = await lookup();
    if (existing.error) throw new Error('lookup');
    if (existing.data || action === 'status') return state(existing.data);
    if (processingDays === null) return reply({ error: 'unavailable' }, 503);

    const { error: writeError } = await db.from('account_deletion_requests').upsert({
      user_id: userId,
      processing_days: processingDays,
    }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (writeError) throw new Error('write');

    // Read the original receipt even if another request won a concurrent insert.
    const saved = await lookup();
    if (saved.error || !saved.data) throw new Error('receipt');
    return state(saved.data);
  } catch {
    console.error('Account deletion request could not be processed');
    return reply({ error: 'unavailable' }, 503);
  }
});
