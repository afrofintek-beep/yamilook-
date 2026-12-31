import { supabase } from '@/integrations/supabase/client';
import type { Operation, Permission } from './meeting';

export async function processMeeting(grant: Permission, action: Operation, input?: string | Blob) {
  const body = new FormData();
  body.set('room',grant.room);
  body.set('recording',grant.recording);
  body.set('members',grant.members.join(','));
  body.set('action',action);
  if (input instanceof Blob) body.set('input',input,'audio.wav');
  else if (input !== undefined) body.set('input',input);
  const {data,error} = await supabase.functions.invoke('mokubico-minutes',{body});
  if (error || !data?.text) throw new Error(String(error?.context?.status ?? 'failed'));
  return String(data.text);
}

export async function minutesReady() {
  try {
    const body = new FormData();
    body.set('action','ready');
    const {data,error} = await supabase.functions.invoke('mokubico-minutes',{body});
    return !error && data?.text==='ready';
  } catch { return false; }
}
