import { isValidRegistrationUsername, normalizeRegistrationUsername, registrationUsernameCandidates } from './registration-username';

describe('registration username', () => {
  it('removes a leading @, trims and normalizes case without changing an email into a valid username', () => {
    expect(normalizeRegistrationUsername('  @Ana_Manuel  ')).toBe('ana_manuel');
    expect(isValidRegistrationUsername(normalizeRegistrationUsername('ana@example.com'))).toBe(false);
  });
  it('retains the existing character and length rules', () => {
    for (const name of ['ana', 'Ana_Manuel', 'rubson2026', 'a'.repeat(20)]) expect(isValidRegistrationUsername(name)).toBe(true);
    for (const name of ['', 'ab', 'a'.repeat(21), 'ana manuel', 'ana-manuel', 'ana@x', 'ana.1']) expect(isValidRegistrationUsername(name)).toBe(false);
  });
  it('provides distinct candidates from a name without automatically selecting one', () => {
    const names = registrationUsernameCandidates('Rubson Moreira');
    expect(names.slice(0, 3)).toEqual(['rubson_moreira', 'rubsonmoreira', 'rubsonm']);
    expect(new Set(names).size).toBe(names.length);
  });
  it('handles accents, non-Latin names and long names', () => {
    for (const name of ['António Henriques', 'አበበ ከበደ', 'اسم المستخدم', 'Veryveryveryverylong Veryverylonglastname']) {
      const candidates = registrationUsernameCandidates(name);
      expect(candidates.length).toBeGreaterThanOrEqual(3);
      expect(candidates.every(isValidRegistrationUsername)).toBe(true);
    }
    expect(registrationUsernameCandidates('')).toEqual([]);
  });
});
