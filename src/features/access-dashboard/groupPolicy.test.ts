import { describe, expect, it } from 'vitest';
import type { FeaturePolicy } from './api';
import { toggleGroup } from './groupPolicy';

const base: FeaturePolicy = {
  feature: 'wallet', enabled: true, revision: 4, updatedAt: '', mode: 'criteria',
  startsAt: null, endsAt: '2027-01-01T00:00:00Z',
  criteria: { role: 'user', minAccountAgeDays: 7, groupIds: ['a'] },
};

describe('group matrix', () => {
  it('preserves existing groups, role, age, schedule and revision', () => {
    const next = toggleGroup(base, 'b');
    expect(next).toEqual({ ...base, criteria: { ...base.criteria, groupIds: ['a', 'b'] } });
    expect(toggleGroup(next!, 'b')).toEqual(base);
  });
  it('removing the last group cannot open access to non-members', () => {
    expect(toggleGroup(base, 'a')?.mode).toBe('selected');
  });
  it('adds only the requested group to selected mode without reactivating dormant criteria', () => {
    expect(toggleGroup({ ...base, mode: 'selected' }, 'b')).toEqual({
      ...base, criteria: { role: 'any', minAccountAgeDays: 0, groupIds: ['b'] },
    });
  });
  it('leaves global rules, admin-only rules and paused features alone', () => {
    expect(toggleGroup({ ...base, mode: 'all' }, 'b')).toBeNull();
    expect(toggleGroup({ ...base, mode: 'admins' }, 'b')).toBeNull();
    expect(toggleGroup({ ...base, enabled: false }, 'b')).toBeNull();
    expect(toggleGroup({ ...base, criteria: { ...base.criteria, groupIds: [] } }, 'b')).toBeNull();
  });
});
