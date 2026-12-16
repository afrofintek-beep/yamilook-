export function profileHandoff(hash: string, userId?: string, profileId?: string | null) {
  const expected = hash.slice(1);
  if (!/^#[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(hash)) return 'invalid';
  if (!userId) return 'login';
  if (expected !== userId) return 'different';
  return profileId === userId ? 'allow' : 'unverified';
}
