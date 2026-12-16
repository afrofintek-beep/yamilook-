import type { FeaturePolicy } from './api';

// Removing the last group must never turn a restricted rule into an unrestricted one.
export function toggleGroup(policy: FeaturePolicy, id: string): FeaturePolicy | null {
  const { mode, criteria, enabled } = policy;
  if (!enabled || mode === 'admins' || mode === 'all') return null;
  if (mode === 'selected') return {
    ...policy, mode: 'criteria', criteria: { groupIds: [id], role: 'any', minAccountAgeDays: 0 },
  };
  if (!criteria.groupIds.length) return null;
  const groupIds = criteria.groupIds.includes(id)
    ? criteria.groupIds.filter(value => value !== id)
    : [...criteria.groupIds, id];
  return { ...policy, mode: groupIds.length ? 'criteria' : 'selected', criteria: { ...criteria, groupIds } };
}

