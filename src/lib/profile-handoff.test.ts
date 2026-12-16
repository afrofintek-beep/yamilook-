import { test, expect } from 'vitest';
import { profileHandoff } from './profile-handoff';
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
test('only opens the matching Kosolola account and loaded profile', () => {
  expect(profileHandoff('#'+a,a,a)).toBe('allow');
  expect(profileHandoff('#'+a,b,b)).toBe('different');
  expect(profileHandoff('#'+a,a,b)).toBe('unverified');
  expect(profileHandoff('#'+a,a)).toBe('unverified');
  expect(profileHandoff('#'+a)).toBe('login');
  expect(profileHandoff('',a,a)).toBe('invalid');
  expect(profileHandoff('#bad',a,a)).toBe('invalid');
});
