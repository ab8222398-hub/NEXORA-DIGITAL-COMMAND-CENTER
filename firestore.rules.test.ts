/**
 * NEXORA Security Rules Verification Spec (Dirty Dozen Adversarial Suite)
 * Validates every invariant declared in security_spec.md against firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  description: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 'DD-01',
    description: 'Unauthenticated read on user profile',
    operation: 'get',
    path: '/users/userA',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Unverified email write rejected',
    operation: 'create',
    path: '/users/userA/projects/proj_1',
    auth: { uid: 'userA', email_verified: false },
    payload: { ownerId: 'userA', title: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Cross-tenant list on another user tasks',
    operation: 'list',
    path: '/users/userB/tasks',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'PII collection listing blocked',
    operation: 'list',
    path: '/users/userA/private',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Identity spoofing via ownerId mismatch',
    operation: 'create',
    path: '/users/userA/tasks/task_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Shadow field injection on UserProfile',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', displayName: 'A', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Orphaned projectId reference rejected',
    operation: 'create',
    path: '/users/userA/tasks/task_orphan',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', projectId: 'does_not_exist', title: 'Orphan' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'ID poisoning with invalid characters',
    operation: 'create',
    path: '/users/userA/tasks/bad$id!@#',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', title: 'Poison' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Backdated createdAt timestamp forgery',
    operation: 'create',
    path: '/users/userA/goals/goal_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', title: 'Goal', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Immutable ownerId modification on update',
    operation: 'update',
    path: '/users/userA/projects/proj_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Value poisoning on dailyFocusTargetMinutes',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { dailyFocusTargetMinutes: -100 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Unbounded completedDates array exhaustion',
    operation: 'create',
    path: '/users/userA/habits/habit_1',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      title: 'Meditate',
      completedDates: Array.from({ length: 400 }, (_, i) => `2026-01-${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
];
