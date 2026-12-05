export type AccentTheme = 'cyan' | 'purple' | 'blue';
export type ProjectStatus = 'active' | 'paused' | 'completed';
export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';
export type ProjectAccent = 'cyan' | 'purple' | 'blue' | 'emerald' | 'amber';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type GoalCategory = 'career' | 'health' | 'learning' | 'creative' | 'finance';
export type GoalStatus = 'active' | 'achieved';
export type HabitCadence = 'daily' | 'weekdays' | 'weekends';
export type FocusModeType = 'deep_work' | 'sprint' | 'recovery';
export type NotificationCategory = 'reminder' | 'deadline' | 'focus' | 'goal';
export type ActivityModule = 'tasks' | 'projects' | 'goals' | 'habits' | 'focus' | 'ai' | 'widgets' | 'mood' | 'security';
export type MoodState = 'energized' | 'focused' | 'calm' | 'tired' | 'stressed';
export type SecurityCategory = 'integrity' | 'tampering' | 'hooking' | 'session_fraud' | 'ota_policy';
export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';
export type SecurityEventStatus = 'open' | 'resolved' | 'blocked';
export type SessionTrustStatus = 'verified' | 'flagged' | 'revoked';
export type OtaPlatformTarget = 'all' | 'android' | 'ios' | 'web';
export type OtaRuleType = 'integrity' | 'anti_tamper' | 'anti_hooking' | 'session_fraud' | 'min_version';
export type OtaRuleAction = 'monitor' | 'challenge' | 'block';

export type ComplianceFramework = 'SOC2' | 'ISO27001' | 'GDPR' | 'HIPAA' | 'EU_AI_ACT';
export type AiWorkloadStatus = 'completed' | 'redacted' | 'blocked' | 'rate_limited' | 'error';
export type InjectionRiskLevel = 'none' | 'low' | 'medium' | 'high';

export const APP_BUILD_VERSION = '2.4.0';

export type PageId =
  | 'dashboard'
  | 'assistant'
  | 'tasks'
  | 'goals'
  | 'analytics'
  | 'focus'
  | 'widgets'
  | 'notifications'
  | 'security'
  | 'ai_governance'
  | 'settings';

export type WidgetId =
  | 'clock_command'
  | 'priority_tasks'
  | 'focus_pulse'
  | 'mood_pulse'
  | 'habits_streak'
  | 'goals_progress'
  | 'project_radar'
  | 'ai_briefing'
  | 'activity_stream';

export interface WidgetCatalogItem {
  id: WidgetId;
  name: string;
  description: string;
  category: 'Productivity' | 'Analytics' | 'Intelligence' | 'System';
  accent: AccentTheme;
}

export const WIDGET_CATALOG: WidgetCatalogItem[] = [
  {
    id: 'clock_command',
    name: 'Chrono Command Header',
    description: 'Live precision date, time, and daily focus progress ring synced to your target.',
    category: 'System',
    accent: 'cyan',
  },
  {
    id: 'priority_tasks',
    name: 'Priority Queue',
    description: 'Immediate next actions sorted by urgency with one-tap completion.',
    category: 'Productivity',
    accent: 'blue',
  },
  {
    id: 'focus_pulse',
    name: 'Focus Velocity',
    description: 'Real-time summary of today’s logged deep-work minutes and quick session launcher.',
    category: 'Analytics',
    accent: 'purple',
  },
  {
    id: 'mood_pulse',
    name: 'Daily Mood Pulse',
    description: 'One-tap mental state check-in correlated with focus and task output in Analytics.',
    category: 'Analytics',
    accent: 'cyan',
  },
  {
    id: 'habits_streak',
    name: 'Habit Matrix',
    description: 'Daily habit check-ins with active streaks and weekly consistency.',
    category: 'Productivity',
    accent: 'cyan',
  },
  {
    id: 'goals_progress',
    name: 'Milestone Tracker',
    description: 'Visual progress bars for your active personal and career goals.',
    category: 'Analytics',
    accent: 'blue',
  },
  {
    id: 'project_radar',
    name: 'Active Projects',
    description: 'Snapshot of active projects with task completion ratios and due dates.',
    category: 'Productivity',
    accent: 'purple',
  },
  {
    id: 'ai_briefing',
    name: 'NEXORA AI Quick Prompt',
    description: 'Direct jump-in prompt launcher connected to your live workspace assistant.',
    category: 'Intelligence',
    accent: 'cyan',
  },
  {
    id: 'activity_stream',
    name: 'Command Stream',
    description: 'Chronological ledger of recent tasks, focus sessions, and goal updates.',
    category: 'System',
    accent: 'blue',
  },
];

export const DEFAULT_ENABLED_WIDGETS: WidgetId[] = [
  'clock_command',
  'priority_tasks',
  'focus_pulse',
  'mood_pulse',
  'habits_streak',
  'goals_progress',
  'activity_stream',
];

export interface UserProfile {
  id: string;
  ownerId: string;
  displayName: string;
  roleTitle: string;
  accentTheme: AccentTheme;
  dailyFocusTargetMinutes: number;
  onboardingCompleted: boolean;
  enabledWidgets: WidgetId[];
  widgetOrder: WidgetId[];
  soundEnabled: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TwoFactorConfig {
  id: string;
  ownerId: string;
  enabled: boolean;
  method: 'totp';
  sealedSecret: string;
  recoveryCodeHashes: string[];
  remainingRecoveryCount: number;
  enrolledAt: string;
  lastVerifiedAt: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProjectItem {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  status: ProjectStatus;
  priority: PriorityLevel;
  accent: ProjectAccent;
  dueDate: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TaskItem {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: PriorityLevel;
  dueDate: string;
  estimatedMinutes: number;
  completedAt: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface GoalItem {
  id: string;
  ownerId: string;
  title: string;
  category: GoalCategory;
  targetValue: number;
  currentValue: number;
  unit: string;
  deadline: string;
  status: GoalStatus;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface HabitItem {
  id: string;
  ownerId: string;
  title: string;
  cadence: HabitCadence;
  targetPerWeek: number;
  completedDates: string[];
  streak: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface FocusSessionItem {
  id: string;
  ownerId: string;
  label: string;
  taskId: string;
  durationMinutes: number;
  mode: FocusModeType;
  dateKey: string;
  completedAt?: Date;
}

export interface NotificationItem {
  id: string;
  ownerId: string;
  title: string;
  message: string;
  category: NotificationCategory;
  remindAt: string;
  isRead: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AiMessageItem {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: Date;
}

export interface ActivityLogItem {
  id: string;
  ownerId: string;
  action: string;
  module: ActivityModule;
  createdAt?: Date;
}

export interface MoodEntry {
  id: string;
  ownerId: string;
  dateKey: string;
  mood: MoodState;
  score: number;
  note: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export const MOOD_OPTIONS: ReadonlyArray<{
  id: MoodState;
  label: string;
  score: number;
}> = [
  { id: 'energized', label: 'Energized', score: 5 },
  { id: 'focused', label: 'Focused', score: 4 },
  { id: 'calm', label: 'Calm', score: 3 },
  { id: 'tired', label: 'Tired', score: 2 },
  { id: 'stressed', label: 'Stressed', score: 1 },
];

export interface SecurityEventItem {
  id: string;
  ownerId: string;
  title: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  status: SecurityEventStatus;
  detail: string;
  deviceFingerprint: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface SecuritySessionItem {
  id: string;
  ownerId: string;
  deviceFingerprint: string;
  platformLabel: string;
  appVersion: string;
  trustStatus: SessionTrustStatus;
  riskScore: number;
  lastSeenAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface OtaSecurityRuleItem {
  id: string;
  ownerId: string;
  name: string;
  targetPlatform: OtaPlatformTarget;
  ruleType: OtaRuleType;
  minVersion: string;
  action: OtaRuleAction;
  enabled: boolean;
  description: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AiGuardrailPolicyItem {
  id: string;
  ownerId: string;
  blockPromptInjection: boolean;
  redactPiiAndSecrets: boolean;
  enforceWorkspaceGrounding: boolean;
  maxPromptChars: number;
  rateLimitPerMinute: number;
  complianceFramework: ComplianceFramework;
  createdAt?: Date;
  updatedAt?: Date;
}

export const DEFAULT_AI_GUARDRAIL_POLICY: Omit<
  AiGuardrailPolicyItem,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
> = {
  blockPromptInjection: true,
  redactPiiAndSecrets: true,
  enforceWorkspaceGrounding: true,
  maxPromptChars: 4000,
  rateLimitPerMinute: 20,
  complianceFramework: 'SOC2',
};

export interface AiWorkloadTraceItem {
  id: string;
  ownerId: string;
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
  createdAt?: Date;
}

export const FIELD_LIMITS = {
  displayNameMax: 80,
  roleTitleMax: 80,
  projectTitleMax: 120,
  projectDescMax: 600,
  taskTitleMax: 160,
  taskNotesMax: 800,
  goalTitleMax: 120,
  goalUnitMax: 24,
  habitTitleMax: 100,
  focusLabelMax: 120,
  notificationTitleMax: 120,
  notificationMsgMax: 400,
  aiMessageMax: 8000,
  activityActionMax: 160,
  moodNoteMax: 160,
  securityTitleMax: 140,
  securityDetailMax: 400,
  otaRuleNameMax: 120,
  otaRuleDescMax: 300,
  aiPromptPreviewMax: 120,
} as const;

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
