import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AccentTheme,
  ActivityModule,
  AiWorkloadStatus,
  ComplianceFramework,
  DEFAULT_ENABLED_WIDGETS,
  FIELD_LIMITS,
  FocusModeType,
  getLocalDateKey,
  GoalCategory,
  GoalStatus,
  HabitCadence,
  InjectionRiskLevel,
  MOOD_OPTIONS,
  MoodState,
  NotificationCategory,
  OtaPlatformTarget,
  OtaRuleAction,
  OtaRuleType,
  PriorityLevel,
  ProjectAccent,
  ProjectStatus,
  SecurityCategory,
  SecurityEventStatus,
  SecuritySeverity,
  SessionTrustStatus,
  TaskItem,
  TaskStatus,
  WidgetId,
} from '../types/nexora';

function clampText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function commitOfflineAwareWrite(
  promise: Promise<unknown>,
  operationType: OperationType,
  path: string
): Promise<void> {
  const guarded = promise.catch((error) => {
    handleFirestoreError(error, operationType, path);
  });

  if (isBrowserOffline()) {
    return;
  }

  await guarded;
}

export async function logActivity(
  uid: string,
  action: string,
  module: ActivityModule
): Promise<void> {
  const path = `users/${uid}/activity`;
  const ref = doc(collection(db, path));
  await commitOfflineAwareWrite(
    setDoc(ref, {
      ownerId: uid,
      action: clampText(action, FIELD_LIMITS.activityActionMax) || 'Updated workspace',
      module,
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  fallbackDisplayName: string
): Promise<void> {
  if (isBrowserOffline()) {
    return;
  }

  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'account');

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const safeName =
        clampText(fallbackDisplayName, FIELD_LIMITS.displayNameMax) ||
        clampText(email.split('@')[0] || 'Operator', FIELD_LIMITS.displayNameMax);

      const batch = writeBatch(db);
      batch.set(userRef, {
        ownerId: uid,
        displayName: safeName,
        roleTitle: 'Systems Architect',
        accentTheme: 'cyan' as AccentTheme,
        dailyFocusTargetMinutes: 120,
        onboardingCompleted: false,
        enabledWidgets: DEFAULT_ENABLED_WIDGETS,
        widgetOrder: DEFAULT_ENABLED_WIDGETS,
        soundEnabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privateRef, {
        ownerId: uid,
        email: clampText(email, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists() && email) {
        await setDoc(privateRef, {
          ownerId: uid,
          email: clampText(email, 160),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserProfileSettings(
  uid: string,
  payload: {
    displayName: string;
    roleTitle: string;
    accentTheme: AccentTheme;
    dailyFocusTargetMinutes: number;
    onboardingCompleted: boolean;
    soundEnabled: boolean;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampText(payload.displayName, FIELD_LIMITS.displayNameMax) || 'Operator',
      roleTitle: clampText(payload.roleTitle, FIELD_LIMITS.roleTitleMax),
      accentTheme: payload.accentTheme,
      dailyFocusTargetMinutes: clampNumber(payload.dailyFocusTargetMinutes, 15, 720),
      onboardingCompleted: Boolean(payload.onboardingCompleted),
      soundEnabled: Boolean(payload.soundEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTwoFactorConfig(
  uid: string,
  payload: {
    enabled: boolean;
    method: 'totp';
    sealedSecret: string;
    recoveryCodeHashes: string[];
    enrolledAt: string;
    lastVerifiedAt: string;
  },
  existsAlready: boolean,
  activityAction?: string
): Promise<void> {
  const path = `users/${uid}/private/twoFactor`;
  const ref = doc(db, 'users', uid, 'private', 'twoFactor');
  const safeHashes = (Array.isArray(payload.recoveryCodeHashes) ? payload.recoveryCodeHashes : [])
    .map((h) => clampText(String(h), 128))
    .filter(Boolean)
    .slice(0, 8);
  const safeSealed = payload.enabled ? clampText(payload.sealedSecret, 512) : '';

  try {
    if (existsAlready) {
      await updateDoc(ref, {
        enabled: Boolean(payload.enabled),
        method: payload.method,
        sealedSecret: safeSealed,
        recoveryCodeHashes: safeHashes,
        remainingRecoveryCount: safeHashes.length,
        enrolledAt: clampText(payload.enrolledAt, 40),
        lastVerifiedAt: clampText(payload.lastVerifiedAt, 40),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        enabled: Boolean(payload.enabled),
        method: payload.method,
        sealedSecret: safeSealed,
        recoveryCodeHashes: safeHashes,
        remainingRecoveryCount: safeHashes.length,
        enrolledAt: clampText(payload.enrolledAt, 40),
        lastVerifiedAt: clampText(payload.lastVerifiedAt, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (activityAction) {
      void logActivity(uid, activityAction, 'security');
    }
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateUserWidgets(
  uid: string,
  enabledWidgets: WidgetId[],
  widgetOrder: WidgetId[]
): Promise<void> {
  const path = `users/${uid}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid), {
      enabledWidgets: enabledWidgets.slice(0, 12),
      widgetOrder: widgetOrder.slice(0, 12),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
  void logActivity(uid, 'Updated dashboard widget layout', 'widgets');
}

export async function createProject(
  uid: string,
  input: {
    title: string;
    description: string;
    status: ProjectStatus;
    priority: PriorityLevel;
    accent: ProjectAccent;
    dueDate: string;
  }
): Promise<string> {
  const path = `users/${uid}/projects`;
  const ref = doc(collection(db, path));
  await commitOfflineAwareWrite(
    setDoc(ref, {
      ownerId: uid,
      title: clampText(input.title, FIELD_LIMITS.projectTitleMax),
      description: clampText(input.description, FIELD_LIMITS.projectDescMax),
      status: input.status,
      priority: input.priority,
      accent: input.accent,
      dueDate: clampText(input.dueDate, 32),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  void logActivity(uid, `Created project "${clampText(input.title, 60)}"`, 'projects');
  return ref.id;
}

export async function updateProject(
  uid: string,
  projectId: string,
  input: {
    title: string;
    description: string;
    status: ProjectStatus;
    priority: PriorityLevel;
    accent: ProjectAccent;
    dueDate: string;
  }
): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'projects', projectId), {
      title: clampText(input.title, FIELD_LIMITS.projectTitleMax),
      description: clampText(input.description, FIELD_LIMITS.projectDescMax),
      status: input.status,
      priority: input.priority,
      accent: input.accent,
      dueDate: clampText(input.dueDate, 32),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
  void logActivity(uid, `Updated project "${clampText(input.title, 60)}"`, 'projects');
}

export async function deleteProjectAndUnlinkTasks(
  uid: string,
  projectId: string,
  linkedTasks: TaskItem[],
  projectTitle: string
): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  const batch = writeBatch(db);
  for (const task of linkedTasks) {
    batch.update(doc(db, 'users', uid, 'tasks', task.id), {
      projectId: '',
      updatedAt: serverTimestamp(),
    });
  }
  batch.delete(doc(db, 'users', uid, 'projects', projectId));
  await commitOfflineAwareWrite(batch.commit(), OperationType.DELETE, path);
  void logActivity(uid, `Deleted project "${clampText(projectTitle, 60)}"`, 'projects');
}

export async function createTask(
  uid: string,
  input: {
    projectId: string;
    title: string;
    notes: string;
    status: TaskStatus;
    priority: PriorityLevel;
    dueDate: string;
    estimatedMinutes: number;
  }
): Promise<string> {
  const path = `users/${uid}/tasks`;
  const ref = doc(collection(db, path));
  await commitOfflineAwareWrite(
    setDoc(ref, {
      ownerId: uid,
      projectId: clampText(input.projectId, 128),
      title: clampText(input.title, FIELD_LIMITS.taskTitleMax),
      notes: clampText(input.notes, FIELD_LIMITS.taskNotesMax),
      status: input.status,
      priority: input.priority,
      dueDate: clampText(input.dueDate, 32),
      estimatedMinutes: clampNumber(input.estimatedMinutes, 5, 480),
      completedAt: input.status === 'done' ? new Date().toISOString() : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  void logActivity(uid, `Added task "${clampText(input.title, 60)}"`, 'tasks');
  return ref.id;
}

export async function updateTask(
  uid: string,
  taskId: string,
  input: {
    projectId: string;
    title: string;
    notes: string;
    status: TaskStatus;
    priority: PriorityLevel;
    dueDate: string;
    estimatedMinutes: number;
    completedAt: string;
  }
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
      projectId: clampText(input.projectId, 128),
      title: clampText(input.title, FIELD_LIMITS.taskTitleMax),
      notes: clampText(input.notes, FIELD_LIMITS.taskNotesMax),
      status: input.status,
      priority: input.priority,
      dueDate: clampText(input.dueDate, 32),
      estimatedMinutes: clampNumber(input.estimatedMinutes, 5, 480),
      completedAt: clampText(input.completedAt, 40),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
  void logActivity(uid, `Updated task "${clampText(input.title, 60)}"`, 'tasks');
}

export async function toggleTaskStatus(
  uid: string,
  task: TaskItem,
  nextStatus: TaskStatus
): Promise<void> {
  const path = `users/${uid}/tasks/${task.id}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'tasks', task.id), {
      status: nextStatus,
      completedAt: nextStatus === 'done' ? new Date().toISOString() : '',
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
  const verb = nextStatus === 'done' ? 'Completed' : 'Moved';
  void logActivity(uid, `${verb} task "${clampText(task.title, 60)}"`, 'tasks');
}

export async function deleteTask(uid: string, taskId: string, title: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  await commitOfflineAwareWrite(
    deleteDoc(doc(db, 'users', uid, 'tasks', taskId)),
    OperationType.DELETE,
    path
  );
  void logActivity(uid, `Removed task "${clampText(title, 60)}"`, 'tasks');
}

export async function createGoal(
  uid: string,
  input: {
    title: string;
    category: GoalCategory;
    targetValue: number;
    currentValue: number;
    unit: string;
    deadline: string;
  }
): Promise<string> {
  const path = `users/${uid}/goals`;
  const target = clampNumber(input.targetValue, 1, 1000000);
  const current = clampNumber(input.currentValue, 0, 1000000);
  const status: GoalStatus = current >= target ? 'achieved' : 'active';
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      title: clampText(input.title, FIELD_LIMITS.goalTitleMax),
      category: input.category,
      targetValue: target,
      currentValue: current,
      unit: clampText(input.unit, FIELD_LIMITS.goalUnitMax) || 'units',
      deadline: clampText(input.deadline, 32),
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, `Created goal "${clampText(input.title, 60)}"`, 'goals');
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGoalProgress(
  uid: string,
  goalId: string,
  title: string,
  nextValue: number,
  targetValue: number
): Promise<void> {
  const path = `users/${uid}/goals/${goalId}`;
  const current = clampNumber(nextValue, 0, 1000000);
  const status: GoalStatus = current >= targetValue ? 'achieved' : 'active';
  try {
    await updateDoc(doc(db, 'users', uid, 'goals', goalId), {
      currentValue: current,
      status,
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, `Updated progress on "${clampText(title, 60)}"`, 'goals');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGoal(uid: string, goalId: string, title: string): Promise<void> {
  const path = `users/${uid}/goals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'goals', goalId));
    await logActivity(uid, `Deleted goal "${clampText(title, 60)}"`, 'goals');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function calculateHabitStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const set = new Set(dates);
  let streak = 0;
  const cursor = new Date();
  const todayKey = getLocalDateKey(cursor);
  if (!set.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (set.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3650) break;
  }
  return streak;
}

export async function createHabit(
  uid: string,
  input: {
    title: string;
    cadence: HabitCadence;
    targetPerWeek: number;
  }
): Promise<string> {
  const path = `users/${uid}/habits`;
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      title: clampText(input.title, FIELD_LIMITS.habitTitleMax),
      cadence: input.cadence,
      targetPerWeek: clampNumber(input.targetPerWeek, 1, 7),
      completedDates: [],
      streak: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, `Added habit "${clampText(input.title, 60)}"`, 'habits');
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleHabitDate(
  uid: string,
  habitId: string,
  title: string,
  completedDates: string[],
  dateKey: string
): Promise<void> {
  const path = `users/${uid}/habits/${habitId}`;
  const exists = completedDates.includes(dateKey);
  const nextDates = exists
    ? completedDates.filter((d) => d !== dateKey)
    : [...completedDates, dateKey].sort().slice(-180);
  const streak = calculateHabitStreak(nextDates);

  try {
    await updateDoc(doc(db, 'users', uid, 'habits', habitId), {
      completedDates: nextDates,
      streak,
      updatedAt: serverTimestamp(),
    });
    await logActivity(
      uid,
      `${exists ? 'Unchecked' : 'Completed'} habit "${clampText(title, 60)}"`,
      'habits'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHabit(uid: string, habitId: string, title: string): Promise<void> {
  const path = `users/${uid}/habits/${habitId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'habits', habitId));
    await logActivity(uid, `Deleted habit "${clampText(title, 60)}"`, 'habits');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function logFocusSession(
  uid: string,
  input: {
    label: string;
    taskId: string;
    durationMinutes: number;
    mode: FocusModeType;
  }
): Promise<string> {
  const path = `users/${uid}/focusSessions`;
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      label: clampText(input.label, FIELD_LIMITS.focusLabelMax) || 'Deep Focus Block',
      taskId: clampText(input.taskId, 128),
      durationMinutes: clampNumber(input.durationMinutes, 1, 240),
      mode: input.mode,
      dateKey: getLocalDateKey(),
      completedAt: serverTimestamp(),
    });
    await logActivity(
      uid,
      `Logged ${clampNumber(input.durationMinutes, 1, 240)}m focus session`,
      'focus'
    );
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createNotification(
  uid: string,
  input: {
    title: string;
    message: string;
    category: NotificationCategory;
    remindAt: string;
  }
): Promise<string> {
  const path = `users/${uid}/notifications`;
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      title: clampText(input.title, FIELD_LIMITS.notificationTitleMax),
      message: clampText(input.message, FIELD_LIMITS.notificationMsgMax),
      category: input.category,
      remindAt: clampText(input.remindAt, 40),
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleNotificationRead(
  uid: string,
  notificationId: string,
  isRead: boolean
): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), {
      isRead,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNotification(uid: string, notificationId: string): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAiMessage(
  uid: string,
  role: 'user' | 'assistant',
  content: string
): Promise<string> {
  const path = `users/${uid}/aiMessages`;
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      role,
      content: clampText(content, FIELD_LIMITS.aiMessageMax),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearAiHistory(uid: string, messageIds: string[]): Promise<void> {
  const path = `users/${uid}/aiMessages`;
  try {
    const batch = writeBatch(db);
    for (const id of messageIds.slice(0, 50)) {
      batch.delete(doc(db, 'users', uid, 'aiMessages', id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertDailyMood(
  uid: string,
  dateKey: string,
  input: {
    mood: MoodState;
    note: string;
  },
  existsAlready: boolean
): Promise<void> {
  const path = `users/${uid}/moodLogs/${dateKey}`;
  const option = MOOD_OPTIONS.find((o) => o.id === input.mood) || MOOD_OPTIONS[1];
  const cleanNote = clampText(input.note, FIELD_LIMITS.moodNoteMax);
  const ref = doc(db, 'users', uid, 'moodLogs', dateKey);

  if (existsAlready) {
    await commitOfflineAwareWrite(
      updateDoc(ref, {
        mood: option.id,
        score: option.score,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      path
    );
  } else {
    await commitOfflineAwareWrite(
      setDoc(ref, {
        ownerId: uid,
        dateKey,
        mood: option.id,
        score: option.score,
        note: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path
    );
  }

  void logActivity(uid, `Logged mental state: ${option.label}`, 'mood');
}

export async function createSecurityEvent(
  uid: string,
  input: {
    title: string;
    category: SecurityCategory;
    severity: SecuritySeverity;
    status: SecurityEventStatus;
    detail: string;
    deviceFingerprint: string;
  }
): Promise<string> {
  const path = `users/${uid}/securityEvents`;
  const ref = doc(collection(db, path));
  await commitOfflineAwareWrite(
    setDoc(ref, {
      ownerId: uid,
      title: clampText(input.title, FIELD_LIMITS.securityTitleMax) || 'Security Check Event',
      category: input.category,
      severity: input.severity,
      status: input.status,
      detail: clampText(input.detail, FIELD_LIMITS.securityDetailMax) || 'Runtime check recorded.',
      deviceFingerprint: clampText(input.deviceFingerprint, 64) || 'unknown',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  void logActivity(uid, `Security event: ${clampText(input.title, 60)}`, 'security');
  return ref.id;
}

export async function updateSecurityEventStatus(
  uid: string,
  eventId: string,
  status: SecurityEventStatus
): Promise<void> {
  const path = `users/${uid}/securityEvents/${eventId}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'securityEvents', eventId), {
      status,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function deleteSecurityEvent(uid: string, eventId: string): Promise<void> {
  const path = `users/${uid}/securityEvents/${eventId}`;
  await commitOfflineAwareWrite(
    deleteDoc(doc(db, 'users', uid, 'securityEvents', eventId)),
    OperationType.DELETE,
    path
  );
}

export async function upsertSecuritySession(
  uid: string,
  sessionId: string,
  input: {
    deviceFingerprint: string;
    platformLabel: string;
    appVersion: string;
    trustStatus: SessionTrustStatus;
    riskScore: number;
  },
  existsAlready: boolean
): Promise<void> {
  const path = `users/${uid}/securitySessions/${sessionId}`;
  const ref = doc(db, 'users', uid, 'securitySessions', sessionId);
  const safeRisk = clampNumber(input.riskScore, 0, 100);

  if (existsAlready) {
    await commitOfflineAwareWrite(
      updateDoc(ref, {
        platformLabel: clampText(input.platformLabel, 80) || 'Web Browser',
        appVersion: clampText(input.appVersion, 24) || '2.4.0',
        trustStatus: input.trustStatus,
        riskScore: safeRisk,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      path
    );
  } else {
    await commitOfflineAwareWrite(
      setDoc(ref, {
        ownerId: uid,
        deviceFingerprint: clampText(input.deviceFingerprint, 64) || sessionId,
        platformLabel: clampText(input.platformLabel, 80) || 'Web Browser',
        appVersion: clampText(input.appVersion, 24) || '2.4.0',
        trustStatus: input.trustStatus,
        riskScore: safeRisk,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path
    );
  }
}

export async function updateSecuritySessionTrust(
  uid: string,
  sessionId: string,
  trustStatus: SessionTrustStatus
): Promise<void> {
  const path = `users/${uid}/securitySessions/${sessionId}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'securitySessions', sessionId), {
      trustStatus,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
  void logActivity(uid, `Updated device session posture to ${trustStatus}`, 'security');
}

export async function createOtaRule(
  uid: string,
  input: {
    name: string;
    targetPlatform: OtaPlatformTarget;
    ruleType: OtaRuleType;
    minVersion: string;
    action: OtaRuleAction;
    enabled: boolean;
    description: string;
  }
): Promise<string> {
  const path = `users/${uid}/otaRules`;
  const ref = doc(collection(db, path));
  await commitOfflineAwareWrite(
    setDoc(ref, {
      ownerId: uid,
      name: clampText(input.name, FIELD_LIMITS.otaRuleNameMax) || 'OTA Policy Rule',
      targetPlatform: input.targetPlatform,
      ruleType: input.ruleType,
      minVersion: clampText(input.minVersion, 24),
      action: input.action,
      enabled: Boolean(input.enabled),
      description: clampText(input.description, FIELD_LIMITS.otaRuleDescMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  void logActivity(uid, `Created OTA rule "${clampText(input.name, 60)}"`, 'security');
  return ref.id;
}

export async function toggleOtaRuleEnabled(
  uid: string,
  ruleId: string,
  enabled: boolean
): Promise<void> {
  const path = `users/${uid}/otaRules/${ruleId}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'otaRules', ruleId), {
      enabled: Boolean(enabled),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function updateOtaRule(
  uid: string,
  ruleId: string,
  input: {
    name: string;
    targetPlatform: OtaPlatformTarget;
    ruleType: OtaRuleType;
    minVersion: string;
    action: OtaRuleAction;
    enabled: boolean;
    description: string;
  }
): Promise<void> {
  const path = `users/${uid}/otaRules/${ruleId}`;
  await commitOfflineAwareWrite(
    updateDoc(doc(db, 'users', uid, 'otaRules', ruleId), {
      name: clampText(input.name, FIELD_LIMITS.otaRuleNameMax) || 'OTA Policy Rule',
      targetPlatform: input.targetPlatform,
      ruleType: input.ruleType,
      minVersion: clampText(input.minVersion, 24),
      action: input.action,
      enabled: Boolean(input.enabled),
      description: clampText(input.description, FIELD_LIMITS.otaRuleDescMax),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
  void logActivity(uid, `Updated OTA rule "${clampText(input.name, 60)}"`, 'security');
}

export async function deleteOtaRule(uid: string, ruleId: string, name: string): Promise<void> {
  const path = `users/${uid}/otaRules/${ruleId}`;
  await commitOfflineAwareWrite(
    deleteDoc(doc(db, 'users', uid, 'otaRules', ruleId)),
    OperationType.DELETE,
    path
  );
  void logActivity(uid, `Deleted OTA rule "${clampText(name, 60)}"`, 'security');
}

export async function seedBaselineOtaRules(uid: string): Promise<void> {
  const baseline: Array<{
    name: string;
    targetPlatform: OtaPlatformTarget;
    ruleType: OtaRuleType;
    minVersion: string;
    action: OtaRuleAction;
    description: string;
  }> = [
    {
      name: 'Enforce Minimum Client Build 2.4.0',
      targetPlatform: 'all',
      ruleType: 'min_version',
      minVersion: '2.4.0',
      action: 'block',
      description: 'Reject outdated client bundles that predate current attestation and security rules.',
    },
    {
      name: 'Verify Native Fetch & WebCrypto Prototypes',
      targetPlatform: 'web',
      ruleType: 'anti_hooking',
      minVersion: '',
      action: 'challenge',
      description: 'Detect monkey-patched fetch, crypto, or clock prototypes indicating runtime hooking.',
    },
    {
      name: 'Require Verified HTTPS Transport Context',
      targetPlatform: 'all',
      ruleType: 'integrity',
      minVersion: '',
      action: 'block',
      description: 'Require secure TLS context and reject untrusted WebDriver automation sessions.',
    },
    {
      name: 'Active Session Device Binding',
      targetPlatform: 'all',
      ruleType: 'session_fraud',
      minVersion: '',
      action: 'challenge',
      description: 'Flag mid-session device fingerprint or user-agent drift to prevent token hijacking.',
    },
  ];

  const batch = writeBatch(db);
  for (const item of baseline) {
    const ref = doc(collection(db, `users/${uid}/otaRules`));
    batch.set(ref, {
      ownerId: uid,
      name: item.name,
      targetPlatform: item.targetPlatform,
      ruleType: item.ruleType,
      minVersion: item.minVersion,
      action: item.action,
      enabled: true,
      description: item.description,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await commitOfflineAwareWrite(batch.commit(), OperationType.WRITE, `users/${uid}/otaRules`);
  void logActivity(uid, 'Loaded baseline OTA security rules', 'security');
}

export async function upsertAiGuardrailPolicy(
  uid: string,
  input: {
    blockPromptInjection: boolean;
    redactPiiAndSecrets: boolean;
    enforceWorkspaceGrounding: boolean;
    maxPromptChars: number;
    rateLimitPerMinute: number;
    complianceFramework: ComplianceFramework;
  },
  existsAlready: boolean
): Promise<void> {
  const path = `users/${uid}/aiPolicies/default`;
  const ref = doc(db, 'users', uid, 'aiPolicies', 'default');
  const maxPromptChars = clampNumber(input.maxPromptChars, 500, 4000);
  const rateLimitPerMinute = clampNumber(input.rateLimitPerMinute, 3, 60);

  if (existsAlready) {
    await commitOfflineAwareWrite(
      updateDoc(ref, {
        blockPromptInjection: Boolean(input.blockPromptInjection),
        redactPiiAndSecrets: Boolean(input.redactPiiAndSecrets),
        enforceWorkspaceGrounding: Boolean(input.enforceWorkspaceGrounding),
        maxPromptChars,
        rateLimitPerMinute,
        complianceFramework: input.complianceFramework,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      path
    );
  } else {
    await commitOfflineAwareWrite(
      setDoc(ref, {
        ownerId: uid,
        blockPromptInjection: Boolean(input.blockPromptInjection),
        redactPiiAndSecrets: Boolean(input.redactPiiAndSecrets),
        enforceWorkspaceGrounding: Boolean(input.enforceWorkspaceGrounding),
        maxPromptChars,
        rateLimitPerMinute,
        complianceFramework: input.complianceFramework,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path
    );
  }
  void logActivity(
    uid,
    `Updated AI guardrail policy (${input.complianceFramework})`,
    'ai'
  );
}

export async function recordAiWorkloadTrace(
  uid: string,
  input: {
    model: string;
    status: AiWorkloadStatus;
    latencyMs: number;
    estimatedTokens: number;
    piiRedactedCount: number;
    injectionRisk: InjectionRiskLevel;
    complianceFramework: ComplianceFramework;
    promptPreview: string;
    policyFindings: string[];
    executionHash: string;
  }
): Promise<string> {
  const path = `users/${uid}/aiWorkloads`;
  const ref = doc(collection(db, path));
  const safeFindings = (Array.isArray(input.policyFindings) ? input.policyFindings : [])
    .map((item) => clampText(String(item), 64))
    .filter(Boolean)
    .slice(0, 8);

  await commitOfflineAwareWrite(
    setDoc(ref, {
      ownerId: uid,
      model: clampText(input.model, 64) || 'gemini-4-hydrogen',
      status: input.status,
      latencyMs: clampNumber(input.latencyMs, 0, 120000),
      estimatedTokens: clampNumber(input.estimatedTokens, 0, 50000),
      piiRedactedCount: clampNumber(input.piiRedactedCount, 0, 500),
      injectionRisk: input.injectionRisk,
      complianceFramework: input.complianceFramework,
      promptPreview:
        clampText(input.promptPreview, FIELD_LIMITS.aiPromptPreviewMax) ||
        'AI execution trace',
      policyFindings: safeFindings,
      executionHash: clampText(input.executionHash, 64) || '00000000',
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  return ref.id;
}

export async function deleteAiWorkloadTrace(uid: string, traceId: string): Promise<void> {
  const path = `users/${uid}/aiWorkloads/${traceId}`;
  await commitOfflineAwareWrite(
    deleteDoc(doc(db, 'users', uid, 'aiWorkloads', traceId)),
    OperationType.DELETE,
    path
  );
}

export async function seedStarterWorkspace(uid: string): Promise<void> {
  const today = getLocalDateKey();
  const nextWeekDate = new Date();
  nextWeekDate.setDate(nextWeekDate.getDate() + 7);
  const nextWeek = getLocalDateKey(nextWeekDate);

  try {
    const projectRef = doc(collection(db, `users/${uid}/projects`));
    const batch = writeBatch(db);

    batch.set(projectRef, {
      ownerId: uid,
      title: 'Q4 Core Product Launch',
      description: 'Coordinate final architecture review, performance audit, and release checklist.',
      status: 'active',
      priority: 'high',
      accent: 'cyan',
      dueDate: nextWeek,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const task1Ref = doc(collection(db, `users/${uid}/tasks`));
    batch.set(task1Ref, {
      ownerId: uid,
      projectId: projectRef.id,
      title: 'Finalize sprint architecture brief',
      notes: 'Review system constraints and prioritize open deliverables.',
      status: 'in_progress',
      priority: 'high',
      dueDate: today,
      estimatedMinutes: 45,
      completedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const task2Ref = doc(collection(db, `users/${uid}/tasks`));
    batch.set(task2Ref, {
      ownerId: uid,
      projectId: projectRef.id,
      title: 'Audit weekly focus allocation',
      notes: 'Compare planned vs completed deep-work blocks.',
      status: 'todo',
      priority: 'medium',
      dueDate: nextWeek,
      estimatedMinutes: 25,
      completedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const goalRef = doc(collection(db, `users/${uid}/goals`));
    batch.set(goalRef, {
      ownerId: uid,
      title: 'Deep Work Mastery',
      category: 'career',
      targetValue: 20,
      currentValue: 4,
      unit: 'hours',
      deadline: nextWeek,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const habitRef = doc(collection(db, `users/${uid}/habits`));
    batch.set(habitRef, {
      ownerId: uid,
      title: 'Morning Command Review',
      cadence: 'daily',
      targetPerWeek: 7,
      completedDates: [],
      streak: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifRef = doc(collection(db, `users/${uid}/notifications`));
    batch.set(notifRef, {
      ownerId: uid,
      title: 'NEXORA Workspace Initialized',
      message: 'Your starter project, tasks, goal, and daily habit are synced to your account.',
      category: 'reminder',
      remindAt: today,
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const actRef = doc(collection(db, `users/${uid}/activity`));
    batch.set(actRef, {
      ownerId: uid,
      action: 'Initialized starter command workspace',
      module: 'projects',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/starterSeed`);
  }
}
