import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isValidRegistrationUsername, normalizeRegistrationUsername, registrationUsernameCandidates } from '@/lib/registration-username';

export type RegistrationUsernameStatus = 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'unknown';

async function lookupUsername(username: string): Promise<'available' | 'taken' | 'unknown'> {
  try {
    // This existing public lookup compares lower(trim(username)), including legacy accounts.
    const { data, error } = await supabase.rpc('get_public_profile', { p_username: username });
    if (error) return 'unknown';
    return data == null ? 'available' : 'taken';
  } catch {
    return 'unknown';
  }
}

export function useRegistrationUsername(value: string, name: string, enabled = true) {
  const username = normalizeRegistrationUsername(value);
  const valid = isValidRegistrationUsername(username);
  const [lookup, setLookup] = useState<{ username: string; status: 'available' | 'taken' | 'unknown' } | null>(null);
  const candidates = useMemo(() => registrationUsernameCandidates(name), [name]);
  const candidateKey = candidates.join('|');
  const [suggestionResult, setSuggestionResult] = useState<{ key: string; items: string[] } | null>(null);

  useEffect(() => {
    setLookup(null);
    if (!enabled || !valid) return;
    let active = true;
    const timer = setTimeout(() => {
      void lookupUsername(username).then(status => {
        if (active) setLookup({ username, status });
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [enabled, username, valid]);

  useEffect(() => {
    setSuggestionResult(null);
    if (!enabled || !candidateKey) return;
    let active = true;
    const timer = setTimeout(() => {
      const pending = candidateKey.split('|');
      void Promise.all(pending.map(async item => ({ item, status: await lookupUsername(item) }))).then(results => {
        if (active) setSuggestionResult({ key: candidateKey, items: results.filter(result => result.status === 'available').map(result => result.item).slice(0, 3) });
      });
    }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [enabled, candidateKey]);

  const status: RegistrationUsernameStatus = !enabled || !username ? 'idle' : !valid ? 'invalid' : lookup?.username === username ? lookup.status : 'checking';
  const suggestions = enabled && suggestionResult?.key === candidateKey ? suggestionResult.items.filter(item => item !== username) : [];
  return { status, suggestions };
}
