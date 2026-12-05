import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import { ensureUserProfile } from '../lib/nexoraDb';
import {
  ActivityLogItem,
  AiGuardrailPolicyItem,
  AiMessageItem,
  AiWorkloadTraceItem,
  DEFAULT_ENABLED_WIDGETS,
  FocusSessionItem,
  GoalItem,
  HabitItem,
  MoodEntry,
  NotificationItem,
  OtaSecurityRuleItem,
  PageId,
  ProjectItem,
  SecurityEventItem,
  SecuritySessionItem,
  TaskItem,
  TwoFactorConfig,
  UserProfile,
  WidgetId,
} from '../types/nexora';

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication > Sign-in method, or use Google below.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Check your credentials or reset your password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Login to sign in.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Wait a minute before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google authentication window was closed before completing sign-in.';
    default:
      return err instanceof Error ? err.message : 'Authentication could not be completed.';
  }
}

function toDateSafe(val: unknown): Date | undefined {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return undefined;
}

export type SettingSectionId = 'identity' | 'theme' | 'focus_target' | 'sound' | 'account';

export interface QueuedAiPrompt {
  id: number;
  text: string;
  autoSend: boolean;
}

export interface NavigationIntent {
  id: number;
  projectId?: string;
  taskQuery?: string;
  settingSection?: SettingSectionId;
}

interface NexoraContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isEmailVerified: boolean;
  authBusy: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshEmailVerification: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOutUser: () => Promise<void>;
  twoFactorConfig: TwoFactorConfig | null;
  twoFactorLoaded: boolean;
  isTwoFactorVerified: boolean;
  twoFactorPromptDismissed: boolean;
  canEnterWorkspace: boolean;
  completeTwoFactorVerification: (sessionToken: string) => void;
  clearTwoFactorSession: () => void;
  dismissTwoFactorEnrollment: () => void;
  profile: UserProfile | null;
  accountEmail: string;
  dataLoading: boolean;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  queuedAiPrompt: QueuedAiPrompt | null;
  triggerAiAction: (prompt: string, autoSend?: boolean) => void;
  clearQueuedAiPrompt: () => void;
  navigationIntent: NavigationIntent | null;
  navigateWithIntent: (
    page: PageId,
    intent?: Omit<NavigationIntent, 'id'>
  ) => void;
  clearNavigationIntent: () => void;
  projects: ProjectItem[];
  tasks: TaskItem[];
  goals: GoalItem[];
  habits: HabitItem[];
  focusSessions: FocusSessionItem[];
  notifications: NotificationItem[];
  aiMessages: AiMessageItem[];
  activities: ActivityLogItem[];
  moodLogs: MoodEntry[];
  securityEvents: SecurityEventItem[];
  securitySessions: SecuritySessionItem[];
  otaRules: OtaSecurityRuleItem[];
  aiPolicy: AiGuardrailPolicyItem | null;
  aiWorkloads: AiWorkloadTraceItem[];
  unreadCount: number;
  isOffline: boolean;
  hasPendingWrites: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const NexoraContext = createContext<NexoraContextValue | undefined>(undefined);

export function NexoraProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [twoFactorConfig, setTwoFactorConfig] = useState<TwoFactorConfig | null>(null);
  const [twoFactorLoaded, setTwoFactorLoaded] = useState(false);
  const [twoFactorSessionToken, setTwoFactorSessionToken] = useState<string | null>(null);
  const [twoFactorPromptDismissed, setTwoFactorPromptDismissed] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accountEmail, setAccountEmail] = useState('');
  const [dataLoading, setDataLoading] = useState(false);
  const [activePage, setActivePage] = useState<PageId>('dashboard');

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSessionItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [aiMessages, setAiMessages] = useState<AiMessageItem[]>([]);
  const [activities, setActivities] = useState<ActivityLogItem[]>([]);
  const [moodLogs, setMoodLogs] = useState<MoodEntry[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);
  const [securitySessions, setSecuritySessions] = useState<SecuritySessionItem[]>([]);
  const [otaRules, setOtaRules] = useState<OtaSecurityRuleItem[]>([]);
  const [aiPolicy, setAiPolicy] = useState<AiGuardrailPolicyItem | null>(null);
  const [aiWorkloads, setAiWorkloads] = useState<AiWorkloadTraceItem[]>([]);

  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [projectsPending, setProjectsPending] = useState(false);
  const [tasksPending, setTasksPending] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [queuedAiPrompt, setQueuedAiPrompt] = useState<QueuedAiPrompt | null>(null);
  const [navigationIntent, setNavigationIntent] = useState<NavigationIntent | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const triggerAiAction = useCallback((prompt: string, autoSend = true) => {
    const clean = prompt.trim();
    if (!clean) return;
    setQueuedAiPrompt({ id: Date.now(), text: clean, autoSend });
    setActivePage('assistant');
    setCommandPaletteOpen(false);
  }, []);

  const clearQueuedAiPrompt = useCallback(() => {
    setQueuedAiPrompt(null);
  }, []);

  const navigateWithIntent = useCallback(
    (page: PageId, intent?: Omit<NavigationIntent, 'id'>) => {
      if (intent && (intent.projectId || intent.taskQuery || intent.settingSection)) {
        setNavigationIntent({ id: Date.now(), ...intent });
      } else {
        setNavigationIntent(null);
      }
      setActivePage(page);
      setCommandPaletteOpen(false);
    },
    []
  );

  const clearNavigationIntent = useCallback(() => {
    setNavigationIntent(null);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      showToast('Back online — syncing workspace changes.');
    };
    const handleOffline = () => {
      setIsOffline(true);
      showToast('Offline mode active — viewing cached workspace.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setIsEmailVerified(Boolean(user?.emailVerified));
      setTwoFactorSessionToken(null);
      setTwoFactorPromptDismissed(false);

      if (user && user.emailVerified) {
        setTwoFactorLoaded(false);
        try {
          await ensureUserProfile(
            user.uid,
            user.email || '',
            user.displayName || user.email?.split('@')[0] || 'Operator'
          );
        } catch (err) {
          console.error('Profile initialization error:', err);
        }
      } else {
        setTwoFactorConfig(null);
        setTwoFactorLoaded(true);
        setProfile(null);
        setAccountEmail('');
        setProjects([]);
        setTasks([]);
        setGoals([]);
        setHabits([]);
        setFocusSessions([]);
        setNotifications([]);
        setAiMessages([]);
        setActivities([]);
        setMoodLogs([]);
        setSecurityEvents([]);
        setSecuritySessions([]);
        setOtaRules([]);
        setAiPolicy(null);
        setAiWorkloads([]);
        setDataLoading(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const uid = firebaseUser && isEmailVerified ? firebaseUser.uid : null;

  useEffect(() => {
    if (!authReady || !uid) {
      return;
    }

    setTwoFactorLoaded(false);
    const unsubTwoFactor = onSnapshot(
      doc(db, 'users', uid, 'private', 'twoFactor'),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          const d = snap.data({ serverTimestamps: 'estimate' });
          const hashes = Array.isArray(d.recoveryCodeHashes)
            ? d.recoveryCodeHashes.map(String)
            : [];
          setTwoFactorConfig({
            id: snap.id,
            ownerId: String(d.ownerId || uid),
            enabled: Boolean(d.enabled),
            method: 'totp',
            sealedSecret: String(d.sealedSecret || ''),
            recoveryCodeHashes: hashes,
            remainingRecoveryCount: Number(d.remainingRecoveryCount ?? hashes.length),
            enrolledAt: String(d.enrolledAt || ''),
            lastVerifiedAt: String(d.lastVerifiedAt || ''),
            createdAt: toDateSafe(d.createdAt),
            updatedAt: toDateSafe(d.updatedAt),
          });
        } else {
          setTwoFactorConfig(null);
        }
        setTwoFactorLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${uid}/private/twoFactor`);
      }
    );

    return () => {
      unsubTwoFactor();
    };
  }, [authReady, uid]);

  const isTwoFactorVerified = Boolean(twoFactorSessionToken);
  const canEnterWorkspace = Boolean(
    uid &&
      twoFactorLoaded &&
      (twoFactorConfig?.enabled
        ? isTwoFactorVerified
        : isTwoFactorVerified || twoFactorPromptDismissed)
  );

  useEffect(() => {
    if (!authReady || !uid || !canEnterWorkspace) {
      if (!uid || !canEnterWorkspace) {
        setDataLoading(false);
      }
      return;
    }

    setDataLoading(true);
    let profileLoaded = false;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          const d = snap.data({ serverTimestamps: 'estimate' });
          const enabled = Array.isArray(d.enabledWidgets)
            ? (d.enabledWidgets as WidgetId[])
            : DEFAULT_ENABLED_WIDGETS;
          const order = Array.isArray(d.widgetOrder)
            ? (d.widgetOrder as WidgetId[])
            : DEFAULT_ENABLED_WIDGETS;
          setProfile({
            id: snap.id,
            ownerId: String(d.ownerId || uid),
            displayName: String(d.displayName || 'Operator'),
            roleTitle: String(d.roleTitle || ''),
            accentTheme: (d.accentTheme as UserProfile['accentTheme']) || 'cyan',
            dailyFocusTargetMinutes: Number(d.dailyFocusTargetMinutes || 120),
            onboardingCompleted: Boolean(d.onboardingCompleted),
            enabledWidgets: enabled,
            widgetOrder: order,
            soundEnabled: Boolean(d.soundEnabled ?? true),
            createdAt: toDateSafe(d.createdAt),
            updatedAt: toDateSafe(d.updatedAt),
          });
        }
        profileLoaded = true;
        setDataLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'users', uid, 'private', 'account'),
      (snap) => {
        if (snap.exists()) {
          setAccountEmail(String(snap.data({ serverTimestamps: 'estimate' }).email || ''));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${uid}/private/account`);
      }
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'users', uid, 'projects'), orderBy('createdAt', 'desc'), limit(50)),
      { includeMetadataChanges: true },
      (snap) => {
        setProjectsPending(snap.metadata.hasPendingWrites);
        setProjects(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              title: String(d.title || ''),
              description: String(d.description || ''),
              status: (d.status as ProjectItem['status']) || 'active',
              priority: (d.priority as ProjectItem['priority']) || 'medium',
              accent: (d.accent as ProjectItem['accent']) || 'cyan',
              dueDate: String(d.dueDate || ''),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/projects`);
      }
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'users', uid, 'tasks'), orderBy('createdAt', 'desc'), limit(80)),
      { includeMetadataChanges: true },
      (snap) => {
        setTasksPending(snap.metadata.hasPendingWrites);
        setTasks(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              projectId: String(d.projectId || ''),
              title: String(d.title || ''),
              notes: String(d.notes || ''),
              status: (d.status as TaskItem['status']) || 'todo',
              priority: (d.priority as TaskItem['priority']) || 'medium',
              dueDate: String(d.dueDate || ''),
              estimatedMinutes: Number(d.estimatedMinutes || 25),
              completedAt: String(d.completedAt || ''),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/tasks`);
      }
    );

    const unsubGoals = onSnapshot(
      query(collection(db, 'users', uid, 'goals'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => {
        setGoals(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              title: String(d.title || ''),
              category: (d.category as GoalItem['category']) || 'career',
              targetValue: Number(d.targetValue || 1),
              currentValue: Number(d.currentValue || 0),
              unit: String(d.unit || 'units'),
              deadline: String(d.deadline || ''),
              status: (d.status as GoalItem['status']) || 'active',
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/goals`);
      }
    );

    const unsubHabits = onSnapshot(
      query(collection(db, 'users', uid, 'habits'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setHabits(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              title: String(d.title || ''),
              cadence: (d.cadence as HabitItem['cadence']) || 'daily',
              targetPerWeek: Number(d.targetPerWeek || 7),
              completedDates: Array.isArray(d.completedDates) ? d.completedDates.map(String) : [],
              streak: Number(d.streak || 0),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/habits`);
      }
    );

    const unsubFocus = onSnapshot(
      query(collection(db, 'users', uid, 'focusSessions'), orderBy('completedAt', 'desc'), limit(60)),
      (snap) => {
        setFocusSessions(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              label: String(d.label || 'Focus Block'),
              taskId: String(d.taskId || ''),
              durationMinutes: Number(d.durationMinutes || 25),
              mode: (d.mode as FocusSessionItem['mode']) || 'deep_work',
              dateKey: String(d.dateKey || ''),
              completedAt: toDateSafe(d.completedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/focusSessions`);
      }
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => {
        setNotifications(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              title: String(d.title || ''),
              message: String(d.message || ''),
              category: (d.category as NotificationItem['category']) || 'reminder',
              remindAt: String(d.remindAt || ''),
              isRead: Boolean(d.isRead),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/notifications`);
      }
    );

    const unsubAi = onSnapshot(
      query(collection(db, 'users', uid, 'aiMessages'), orderBy('createdAt', 'asc'), limit(50)),
      (snap) => {
        setAiMessages(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              role: d.role === 'assistant' ? 'assistant' : 'user',
              content: String(d.content || ''),
              createdAt: toDateSafe(d.createdAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/aiMessages`);
      }
    );

    const unsubActivity = onSnapshot(
      query(collection(db, 'users', uid, 'activity'), orderBy('createdAt', 'desc'), limit(25)),
      (snap) => {
        setActivities(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              action: String(d.action || ''),
              module: (d.module as ActivityLogItem['module']) || 'tasks',
              createdAt: toDateSafe(d.createdAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/activity`);
      }
    );

    const unsubMoods = onSnapshot(
      query(collection(db, 'users', uid, 'moodLogs'), orderBy('dateKey', 'desc'), limit(45)),
      { includeMetadataChanges: true },
      (snap) => {
        setMoodLogs(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              dateKey: String(d.dateKey || docSnap.id),
              mood: (d.mood as MoodEntry['mood']) || 'focused',
              score: Number(d.score || 4),
              note: String(d.note || ''),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/moodLogs`);
      }
    );

    const unsubSecurityEvents = onSnapshot(
      query(collection(db, 'users', uid, 'securityEvents'), orderBy('createdAt', 'desc'), limit(40)),
      { includeMetadataChanges: true },
      (snap) => {
        setSecurityEvents(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              title: String(d.title || ''),
              category: (d.category as SecurityEventItem['category']) || 'integrity',
              severity: (d.severity as SecurityEventItem['severity']) || 'medium',
              status: (d.status as SecurityEventItem['status']) || 'open',
              detail: String(d.detail || ''),
              deviceFingerprint: String(d.deviceFingerprint || ''),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/securityEvents`);
      }
    );

    const unsubSecuritySessions = onSnapshot(
      query(collection(db, 'users', uid, 'securitySessions'), orderBy('lastSeenAt', 'desc'), limit(20)),
      { includeMetadataChanges: true },
      (snap) => {
        setSecuritySessions(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              deviceFingerprint: String(d.deviceFingerprint || docSnap.id),
              platformLabel: String(d.platformLabel || 'Web Browser'),
              appVersion: String(d.appVersion || '2.4.0'),
              trustStatus: (d.trustStatus as SecuritySessionItem['trustStatus']) || 'verified',
              riskScore: Number(d.riskScore || 0),
              lastSeenAt: toDateSafe(d.lastSeenAt),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/securitySessions`);
      }
    );

    const unsubOtaRules = onSnapshot(
      query(collection(db, 'users', uid, 'otaRules'), orderBy('createdAt', 'desc'), limit(30)),
      { includeMetadataChanges: true },
      (snap) => {
        setOtaRules(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              name: String(d.name || ''),
              targetPlatform: (d.targetPlatform as OtaSecurityRuleItem['targetPlatform']) || 'all',
              ruleType: (d.ruleType as OtaSecurityRuleItem['ruleType']) || 'integrity',
              minVersion: String(d.minVersion || ''),
              action: (d.action as OtaSecurityRuleItem['action']) || 'monitor',
              enabled: Boolean(d.enabled),
              description: String(d.description || ''),
              createdAt: toDateSafe(d.createdAt),
              updatedAt: toDateSafe(d.updatedAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/otaRules`);
      }
    );

    const unsubAiPolicy = onSnapshot(
      doc(db, 'users', uid, 'aiPolicies', 'default'),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          const d = snap.data({ serverTimestamps: 'estimate' });
          setAiPolicy({
            id: snap.id,
            ownerId: String(d.ownerId || uid),
            blockPromptInjection: d.blockPromptInjection !== false,
            redactPiiAndSecrets: d.redactPiiAndSecrets !== false,
            enforceWorkspaceGrounding: d.enforceWorkspaceGrounding !== false,
            maxPromptChars: Number(d.maxPromptChars || 4000),
            rateLimitPerMinute: Number(d.rateLimitPerMinute || 20),
            complianceFramework:
              (d.complianceFramework as AiGuardrailPolicyItem['complianceFramework']) || 'SOC2',
            createdAt: toDateSafe(d.createdAt),
            updatedAt: toDateSafe(d.updatedAt),
          });
        } else {
          setAiPolicy(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${uid}/aiPolicies/default`);
      }
    );

    const unsubAiWorkloads = onSnapshot(
      query(collection(db, 'users', uid, 'aiWorkloads'), orderBy('createdAt', 'desc'), limit(60)),
      { includeMetadataChanges: true },
      (snap) => {
        setAiWorkloads(
          snap.docs.map((docSnap) => {
            const d = docSnap.data({ serverTimestamps: 'estimate' });
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId || uid),
              model: String(d.model || 'gemini-4-hydrogen'),
              status: (d.status as AiWorkloadTraceItem['status']) || 'completed',
              latencyMs: Number(d.latencyMs || 0),
              estimatedTokens: Number(d.estimatedTokens || 0),
              piiRedactedCount: Number(d.piiRedactedCount || 0),
              injectionRisk: (d.injectionRisk as AiWorkloadTraceItem['injectionRisk']) || 'none',
              complianceFramework:
                (d.complianceFramework as AiWorkloadTraceItem['complianceFramework']) || 'SOC2',
              promptPreview: String(d.promptPreview || ''),
              policyFindings: Array.isArray(d.policyFindings)
                ? d.policyFindings.map(String)
                : [],
              executionHash: String(d.executionHash || ''),
              createdAt: toDateSafe(d.createdAt),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/aiWorkloads`);
      }
    );

    const fallbackTimer = window.setTimeout(() => {
      if (!profileLoaded) setDataLoading(false);
    }, 3500);

    return () => {
      window.clearTimeout(fallbackTimer);
      unsubProfile();
      unsubPrivate();
      unsubProjects();
      unsubTasks();
      unsubGoals();
      unsubHabits();
      unsubFocus();
      unsubNotifs();
      unsubAi();
      unsubActivity();
      unsubMoods();
      unsubSecurityEvents();
      unsubSecuritySessions();
      unsubOtaRules();
      unsubAiPolicy();
      unsubAiWorkloads();
    };
  }, [authReady, uid, canEnterWorkspace]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName: string): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = displayName.trim();
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        await sendEmailVerification(cred.user);
        setFirebaseUser(cred.user);
        setIsEmailVerified(Boolean(cred.user.emailVerified));
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        setFirebaseUser(cred.user);
        setIsEmailVerified(Boolean(cred.user.emailVerified));
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email resent. Check your inbox and spam folder.');
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await reload(auth.currentUser);
      await auth.currentUser.getIdToken(true);
      const verified = Boolean(auth.currentUser.emailVerified);
      setFirebaseUser(auth.currentUser);
      setIsEmailVerified(verified);
      if (verified) {
        await ensureUserProfile(
          auth.currentUser.uid,
          auth.currentUser.email || '',
          auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Operator'
        );
        showToast('Email verified. Continue to 2-Step Verification.');
      } else {
        setAuthError('Email is not verified yet. Open the verification link in your inbox, then click refresh.');
      }
      return verified;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const sendPasswordReset = useCallback(
    async (email: string): Promise<boolean> => {
      const clean = email.trim();
      if (!clean) {
        setAuthError('Enter your account email first to send a password reset link.');
        return false;
      }
      setAuthBusy(true);
      setAuthError(null);
      try {
        await sendPasswordResetEmail(auth, clean);
        showToast('Password reset link sent to your inbox.');
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const completeTwoFactorVerification = useCallback((sessionToken: string) => {
    setTwoFactorSessionToken(sessionToken);
    setTwoFactorPromptDismissed(false);
  }, []);

  const clearTwoFactorSession = useCallback(() => {
    setTwoFactorSessionToken(null);
  }, []);

  const dismissTwoFactorEnrollment = useCallback(() => {
    if (!twoFactorConfig?.enabled) {
      setTwoFactorPromptDismissed(true);
    }
  }, [twoFactorConfig?.enabled]);

  const signOutUser = useCallback(async () => {
    setTwoFactorSessionToken(null);
    setTwoFactorPromptDismissed(false);
    setTwoFactorConfig(null);
    setTwoFactorLoaded(false);
    setIsEmailVerified(false);
    await signOut(auth);
    setActivePage('dashboard');
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const hasPendingWrites = projectsPending || tasksPending;

  const value: NexoraContextValue = {
    authReady,
    firebaseUser,
    isEmailVerified,
    authBusy,
    authError,
    clearAuthError,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    resendVerificationEmail,
    refreshEmailVerification,
    sendPasswordReset,
    signOutUser,
    twoFactorConfig,
    twoFactorLoaded,
    isTwoFactorVerified,
    twoFactorPromptDismissed,
    canEnterWorkspace,
    completeTwoFactorVerification,
    clearTwoFactorSession,
    dismissTwoFactorEnrollment,
    profile,
    accountEmail: accountEmail || firebaseUser?.email || '',
    dataLoading,
    activePage,
    setActivePage,
    commandPaletteOpen,
    setCommandPaletteOpen,
    queuedAiPrompt,
    triggerAiAction,
    clearQueuedAiPrompt,
    navigationIntent,
    navigateWithIntent,
    clearNavigationIntent,
    projects,
    tasks,
    goals,
    habits,
    focusSessions,
    notifications,
    aiMessages,
    activities,
    moodLogs,
    securityEvents,
    securitySessions,
    otaRules,
    aiPolicy,
    aiWorkloads,
    unreadCount,
    isOffline,
    hasPendingWrites,
    toastMessage,
    showToast,
  };

  return <NexoraContext.Provider value={value}>{children}</NexoraContext.Provider>;
}

export function useNexora(): NexoraContextValue {
  const ctx = useContext(NexoraContext);
  if (!ctx) {
    throw new Error('useNexora must be used inside NexoraProvider');
  }
  return ctx;
}
