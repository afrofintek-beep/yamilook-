// Keep new registration handles within the existing account rules.
export function normalizeRegistrationUsername(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidRegistrationUsername(value: string): boolean {
  return /^[a-zA-Z0-9_]{3,20}$/.test(value);
}

// Suggestions are optional and never change the user's chosen handle.
export function registrationUsernameCandidates(displayName: string): string[] {
  const name = displayName.trim();
  if (name.length < 2) return [];
  const ascii = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const words = ascii.match(/[a-z0-9]+/g) ?? [];
  const first = words[0] ?? '';
  const last = words.length > 1 ? words[words.length - 1] : '';
  const hash = Array.from(name).reduce((acc, char) => (Math.imul(acc, 31) + (char.codePointAt(0) ?? 0)) >>> 0, 0).toString(36);
  const base = words.length ? [first, last].filter(Boolean).join('_') : 'user_' + hash;
  const suffix = (value: string, ending: string) => value.slice(0, 20 - ending.length) + ending;
  const candidates = [
    base.slice(0, 20),
    (first + last).slice(0, 20),
    (first + last.slice(0, 1)).slice(0, 20),
    suffix(base, '_1'),
    suffix(base, '_2'),
    suffix(base, '_' + hash.slice(-4)),
  ];
  return [...new Set(candidates.filter(isValidRegistrationUsername))].slice(0, 5);
}
