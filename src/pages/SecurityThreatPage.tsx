import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Edit3,
  Fingerprint,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import {
  createOtaRule,
  createSecurityEvent,
  deleteOtaRule,
  deleteSecurityEvent,
  seedBaselineOtaRules,
  toggleOtaRuleEnabled,
  updateOtaRule,
  updateSecurityEventStatus,
  updateSecuritySessionTrust,
  upsertSecuritySession,
} from '../lib/nexoraDb';
import {
  ClientRuntimeSnapshot,
  runClientIntegrityChecks,
  ServerAttestationResponse,
  verifySessionWithServer,
} from '../lib/securityChecks';
import {
  APP_BUILD_VERSION,
  FIELD_LIMITS,
  OtaPlatformTarget,
  OtaRuleAction,
  OtaRuleType,
  OtaSecurityRuleItem,
  SecurityCategory,
  SecurityEventStatus,
  SecuritySeverity,
  SessionTrustStatus,
} from '../types/nexora';

type SecurityTab = 'overview' | 'threats' | 'sessions' | 'ota';

const CATEGORY_LABELS: Record<SecurityCategory, string> = {
  integrity: 'Integrity',
  tampering: 'Anti-Tampering',
  hooking: 'Anti-Hooking',
  session_fraud: 'Session Fraud',
  ota_policy: 'OTA Policy',
};

const SEVERITY_META: Record<
  SecuritySeverity,
  { label: string; textClass: string; borderClass: string }
> = {
  low: {
    label: 'Low',
    textClass: 'text-cyan-300',
    borderClass: 'border-cyan-400/30',
  },
  medium: {
    label: 'Medium',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/35',
  },
  high: {
    label: 'High',
    textClass: 'text-orange-300',
    borderClass: 'border-orange-400/40',
  },
  critical: {
    label: 'Critical',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-400/45',
  },
};

const TRUST_META: Record<
  SessionTrustStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  verified: {
    label: 'Verified',
    textClass: 'text-emerald-300',
    bgClass: 'border-emerald-400/35 bg-emerald-500/10',
  },
  flagged: {
    label: 'Flagged',
    textClass: 'text-amber-300',
    bgClass: 'border-amber-400/35 bg-amber-500/10',
  },
  revoked: {
    label: 'Revoked',
    textClass: 'text-rose-300',
    bgClass: 'border-rose-400/40 bg-rose-500/10',
  },
};

const RULE_TYPE_LABELS: Record<OtaRuleType, string> = {
  min_version: 'Minimum Build Version',
  integrity: 'Device & Transport Integrity',
  anti_tamper: 'Anti-Tampering Guard',
  anti_hooking: 'Anti-Hooking Guard',
  session_fraud: 'Session Fraud Protection',
};

const PLATFORM_LABELS: Record<OtaPlatformTarget, string> = {
  all: 'All Platforms',
  web: 'Web',
  android: 'Android',
  ios: 'iOS',
};

function compareSemver(current: string, minimum: string): number {
  const parse = (v: string) =>
    v
      .split('.')
      .slice(0, 3)
      .map((part) => {
        const n = Number.parseInt(part, 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      });
  const a = parse(current);
  const b = parse(minimum);
  for (let i = 0; i < 3; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function formatDateTime(date?: Date): string {
  if (!date) return 'Pending sync';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SecurityThreatPage() {
  const {
    firebaseUser,
    securityEvents,
    securitySessions,
    otaRules,
    isOffline,
    showToast,
    triggerAiAction,
  } = useNexora();

  const [activeTab, setActiveTab] = useState<SecurityTab>('overview');
  const [snapshot, setSnapshot] = useState<ClientRuntimeSnapshot | null>(null);
  const [attestation, setAttestation] = useState<ServerAttestationResponse | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<'all' | SecurityEventStatus>('all');
  const [seedingRules, setSeedingRules] = useState(false);

  // Manual Incident Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<SecurityCategory>('session_fraud');
  const [evSeverity, setEvSeverity] = useState<SecuritySeverity>('medium');
  const [evDetail, setEvDetail] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  // OTA Rule Modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<OtaSecurityRuleItem | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [rulePlatform, setRulePlatform] = useState<OtaPlatformTarget>('all');
  const [ruleType, setRuleType] = useState<OtaRuleType>('min_version');
  const [ruleMinVersion, setRuleMinVersion] = useState(APP_BUILD_VERSION);
  const [ruleAction, setRuleAction] = useState<OtaRuleAction>('challenge');
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [ruleDesc, setRuleDesc] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  // Run read-only local runtime probes on mount (zero Firestore writes on mount)
  useEffect(() => {
    let active = true;
    void runClientIntegrityChecks().then((res) => {
      if (active) setSnapshot(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRunIntegrityScan = useCallback(async () => {
    if (!firebaseUser) return;
    setScanning(true);
    setScanError(null);
    try {
      const clientSnap = await runClientIntegrityChecks();
      setSnapshot(clientSnap);

      if (isOffline) {
        setScanError(
          'Offline mode active: local device integrity probes refreshed, but server HMAC session attestation requires connectivity.'
        );
        showToast('Local integrity probes refreshed (offline).');
        return;
      }

      const idToken = await firebaseUser.getIdToken();
      const serverResult = await verifySessionWithServer(idToken, clientSnap, otaRules);
      setAttestation(serverResult);

      const trustStatus: SessionTrustStatus =
        serverResult.verdict === 'blocked'
          ? 'revoked'
          : serverResult.verdict === 'review'
            ? 'flagged'
            : 'verified';

      const existsAlready = securitySessions.some(
        (s) => s.id === clientSnap.deviceFingerprint
      );

      await upsertSecuritySession(
        firebaseUser.uid,
        clientSnap.deviceFingerprint,
        {
          deviceFingerprint: clientSnap.deviceFingerprint,
          platformLabel: clientSnap.platformLabel,
          appVersion: clientSnap.appVersion,
          trustStatus,
          riskScore: serverResult.riskScore,
        },
        existsAlready
      );

      // Persist detected findings cleanly
      const anomalousProbes = clientSnap.probes.filter((p) => p.status !== 'pass');
      for (const probe of anomalousProbes.slice(0, 2)) {
        await createSecurityEvent(firebaseUser.uid, {
          title: `${probe.label} anomaly`,
          category: probe.category,
          severity: probe.status === 'fail' ? 'high' : 'medium',
          status: serverResult.verdict === 'blocked' ? 'blocked' : 'open',
          detail: probe.detail,
          deviceFingerprint: clientSnap.deviceFingerprint,
        });
      }

      if (serverResult.sessionDriftDetected) {
        await createSecurityEvent(firebaseUser.uid, {
          title: 'Active session device drift flagged',
          category: 'session_fraud',
          severity: 'high',
          status: 'open',
          detail: 'Client fingerprint or user-agent shifted during the active verification window.',
          deviceFingerprint: clientSnap.deviceFingerprint,
        });
      }

      for (const violation of serverResult.violatedRules.slice(0, 2)) {
        await createSecurityEvent(firebaseUser.uid, {
          title: `OTA rule triggered: ${violation.name}`,
          category: 'ota_policy',
          severity:
            violation.action === 'block'
              ? 'critical'
              : violation.action === 'challenge'
                ? 'high'
                : 'medium',
          status: violation.action === 'block' ? 'blocked' : 'open',
          detail: violation.reason,
          deviceFingerprint: clientSnap.deviceFingerprint,
        });
      }

      if (
        anomalousProbes.length === 0 &&
        !serverResult.sessionDriftDetected &&
        serverResult.violatedRules.length === 0
      ) {
        await createSecurityEvent(firebaseUser.uid, {
          title: 'Clean integrity & session attestation scan',
          category: 'integrity',
          severity: 'low',
          status: 'resolved',
          detail: `Verified all ${clientSnap.probes.length} runtime probes on ${clientSnap.platformLabel} (v${clientSnap.appVersion}) with HMAC receipt ${serverResult.receipt.signaturePrefix.slice(0, 12)}.`,
          deviceFingerprint: clientSnap.deviceFingerprint,
        });
      }

      showToast(
        serverResult.verdict === 'trusted'
          ? 'Device integrity & session attestation verified.'
          : `Scan complete: posture verdict is ${serverResult.verdict.toUpperCase()}.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to complete session attestation scan.';
      setScanError(msg);
      showToast(msg);
    } finally {
      setScanning(false);
    }
  }, [firebaseUser, isOffline, otaRules, securitySessions, showToast]);

  const probeStats = useMemo(() => {
    const probes = snapshot?.probes || [];
    const total = probes.length;
    const passed = probes.filter((p) => p.status === 'pass').length;
    const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
    return { total, passed, pct };
  }, [snapshot]);

  const openEventsCount = useMemo(
    () => securityEvents.filter((e) => e.status === 'open').length,
    [securityEvents]
  );

  const blockedEventsCount = useMemo(
    () => securityEvents.filter((e) => e.status === 'blocked').length,
    [securityEvents]
  );

  const verifiedSessionsCount = useMemo(
    () => securitySessions.filter((s) => s.trustStatus === 'verified').length,
    [securitySessions]
  );

  const enabledOtaCount = useMemo(
    () => otaRules.filter((r) => r.enabled).length,
    [otaRules]
  );

  const currentDeviceSession = useMemo(() => {
    if (!snapshot) return undefined;
    return securitySessions.find((s) => s.id === snapshot.deviceFingerprint);
  }, [securitySessions, snapshot]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return securityEvents;
    return securityEvents.filter((e) => e.status === eventFilter);
  }, [eventFilter, securityEvents]);

  const evaluateRuleLocally = useCallback(
    (rule: OtaSecurityRuleItem): { compliant: boolean; note: string } => {
      if (!rule.enabled) {
        return { compliant: true, note: 'Paused' };
      }
      if (!snapshot) {
        return { compliant: true, note: 'Evaluating...' };
      }
      if (rule.targetPlatform !== 'all' && rule.targetPlatform !== snapshot.platform) {
        return {
          compliant: true,
          note: `Applies to ${PLATFORM_LABELS[rule.targetPlatform]}`,
        };
      }
      if (rule.ruleType === 'min_version' && rule.minVersion) {
        const ok = compareSemver(snapshot.appVersion, rule.minVersion) >= 0;
        return {
          compliant: ok,
          note: ok
            ? `Build v${snapshot.appVersion} meets v${rule.minVersion}`
            : `Requires v${rule.minVersion} (running v${snapshot.appVersion})`,
        };
      }
      if (rule.ruleType === 'integrity') {
        const ok = snapshot.secureContext && !snapshot.webdriverDetected;
        return {
          compliant: ok,
          note: ok ? 'HTTPS & navigator verified' : 'Transport or WebDriver warning',
        };
      }
      if (rule.ruleType === 'anti_hooking') {
        const ok =
          snapshot.nativeFetchIntact &&
          snapshot.nativeCryptoIntact &&
          snapshot.nativeDateIntact;
        return {
          compliant: ok,
          note: ok ? 'Native prototypes intact' : 'Prototype hook detected',
        };
      }
      if (rule.ruleType === 'anti_tamper') {
        const ok = snapshot.nativeCryptoIntact && snapshot.secureContext;
        return {
          compliant: ok,
          note: ok ? 'Crypto & origin sealed' : 'Tamper signal raised',
        };
      }
      if (rule.ruleType === 'session_fraud') {
        const drift = attestation?.sessionDriftDetected ?? false;
        const ok = !drift && !snapshot.webdriverDetected;
        return {
          compliant: ok,
          note: ok ? 'Device binding steady' : 'Session anomaly flagged',
        };
      }
      return { compliant: true, note: 'Compliant' };
    },
    [attestation?.sessionDriftDetected, snapshot]
  );

  const openNewEventModal = () => {
    setEvTitle('');
    setEvCategory('session_fraud');
    setEvSeverity('medium');
    setEvDetail('');
    setEventModalOpen(true);
  };

  const handleSaveManualEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !evTitle.trim()) return;
    setSavingEvent(true);
    try {
      await createSecurityEvent(firebaseUser.uid, {
        title: evTitle,
        category: evCategory,
        severity: evSeverity,
        status: 'open',
        detail: evDetail || 'Operator-reported integrity or session anomaly.',
        deviceFingerprint: snapshot?.deviceFingerprint || 'operator-manual',
      });
      setEventModalOpen(false);
      showToast('Security incident recorded.');
    } finally {
      setSavingEvent(false);
    }
  };

  const openNewRuleModal = () => {
    setEditingRule(null);
    setRuleName('');
    setRulePlatform('all');
    setRuleType('min_version');
    setRuleMinVersion(APP_BUILD_VERSION);
    setRuleAction('challenge');
    setRuleEnabled(true);
    setRuleDesc('');
    setRuleModalOpen(true);
  };

  const openEditRuleModal = (rule: OtaSecurityRuleItem) => {
    setEditingRule(rule);
    setRuleName(rule.name);
    setRulePlatform(rule.targetPlatform);
    setRuleType(rule.ruleType);
    setRuleMinVersion(rule.minVersion || APP_BUILD_VERSION);
    setRuleAction(rule.action);
    setRuleEnabled(rule.enabled);
    setRuleDesc(rule.description);
    setRuleModalOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !ruleName.trim()) return;
    setSavingRule(true);
    try {
      const payload = {
        name: ruleName,
        targetPlatform: rulePlatform,
        ruleType,
        minVersion: ruleType === 'min_version' ? ruleMinVersion.trim() : '',
        action: ruleAction,
        enabled: ruleEnabled,
        description: ruleDesc,
      };
      if (editingRule) {
        await updateOtaRule(firebaseUser.uid, editingRule.id, payload);
        showToast('OTA security rule updated.');
      } else {
        await createOtaRule(firebaseUser.uid, payload);
        showToast('OTA security rule deployed.');
      }
      setRuleModalOpen(false);
    } finally {
      setSavingRule(false);
    }
  };

  const handleSeedBaselineRules = async () => {
    if (!firebaseUser || seedingRules) return;
    setSeedingRules(true);
    try {
      await seedBaselineOtaRules(firebaseUser.uid);
      showToast('Baseline OTA security rules loaded.');
    } finally {
      setSeedingRules(false);
    }
  };

  const handleAiSecurityReview = () => {
    const summaryPrompt = [
      `Analyze my current NEXORA device integrity, anti-hooking posture, session fraud events, and OTA security rules:`,
      `- Runtime probes passing: ${probeStats.passed}/${probeStats.total} (${probeStats.pct}%)`,
      `- Latest server verdict: ${
        attestation
          ? `${attestation.verdict} (risk score ${attestation.riskScore}/100)`
          : currentDeviceSession
            ? `${currentDeviceSession.trustStatus} (risk score ${currentDeviceSession.riskScore}/100)`
            : 'Not yet attested in this session'
      }`,
      `- Open threat events: ${openEventsCount}, Blocked events: ${blockedEventsCount}, Total events: ${securityEvents.length}`,
      `- Tracked device sessions: ${securitySessions.length} (${verifiedSessionsCount} verified)`,
      `- Active OTA rules: ${enabledOtaCount} of ${otaRules.length}`,
      `Recommend concrete hardening priorities for OTA enforcement and session fraud mitigation.`,
    ].join('\n');
    triggerAiAction(summaryPrompt, true);
  };

  const postureLabel = attestation
    ? attestation.verdict === 'trusted'
      ? 'Trusted'
      : attestation.verdict === 'review'
        ? 'Review'
        : 'Blocked'
    : currentDeviceSession
      ? TRUST_META[currentDeviceSession.trustStatus].label
      : 'Ready to Verify';

  const postureScore = attestation
    ? attestation.riskScore
    : currentDeviceSession
      ? currentDeviceSession.riskScore
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="nexora-glass rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-cyan-300 shrink-0" />
            <h2 className="text-xl sm:text-2xl font-bold text-white font-display tracking-tight">
              Device Integrity & Threat Center
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            Runtime anti-tampering & anti-hooking probes · Server-signed session attestation · Live OTA security policies
          </p>
          <p className="text-xs font-mono text-slate-500 tabular-nums truncate">
            Build v{APP_BUILD_VERSION} · {snapshot?.platformLabel || 'Inspecting runtime...'} · FP{' '}
            {snapshot ? snapshot.deviceFingerprint.slice(0, 12) : '••••••••••••'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleAiSecurityReview}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-900/70 hover:border-purple-400/50 text-xs sm:text-sm font-medium text-slate-200 inline-flex items-center gap-2 transition-colors"
          >
            <Bot className="w-4 h-4 text-purple-300" />
            AI Security Review
          </button>

          <button
            type="button"
            disabled={scanning}
            onClick={handleRunIntegrityScan}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Attesting Session...' : 'Run Integrity Scan'}
          </button>
        </div>
      </section>

      {scanError && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-amber-100">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <p>{scanError}</p>
        </div>
      )}

      {/* 4-Card Posture KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="nexora-glass rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Runtime Integrity</span>
            <Cpu className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-display tabular-nums">
              {snapshot ? `${probeStats.pct}%` : '—'}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {snapshot ? `${probeStats.passed}/${probeStats.total} probes intact` : 'Probing'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {snapshot && probeStats.passed === probeStats.total
              ? 'No prototype hooks or transport issues'
              : 'Review flagged runtime probes below'}
          </p>
        </div>

        <div className="nexora-glass rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Session Attestation</span>
            <Fingerprint className="w-4 h-4 text-emerald-300" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-display">{postureLabel}</span>
            {postureScore !== null && (
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                Risk {postureScore}/100
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate">
            {attestation
              ? `HMAC receipt ${attestation.receipt.signaturePrefix.slice(0, 12)}...`
              : 'Run scan to issue signed receipt'}
          </p>
        </div>

        <div className="nexora-glass rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Device-Bound Sessions</span>
            <Smartphone className="w-4 h-4 text-blue-300" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-display tabular-nums">
              {verifiedSessionsCount}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              verified of {securitySessions.length} tracked
            </span>
          </div>
          <p className="text-xs text-slate-400 tabular-nums">
            {openEventsCount} open threat alert{openEventsCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="nexora-glass rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active OTA Rules</span>
            <Lock className="w-4 h-4 text-purple-300" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-display tabular-nums">
              {enabledOtaCount}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              enforced of {otaRules.length} configured
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {attestation && attestation.violatedRules.length > 0
              ? `${attestation.violatedRules.length} policy violation(s) on last scan`
              : 'Hot-updated policy evaluation active'}
          </p>
        </div>
      </section>

      {/* Segmented Navigation Switch */}
      <nav
        aria-label="Security Center sections"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {(
          [
            { id: 'overview', label: 'Integrity & Attestation' },
            { id: 'threats', label: `Threat Feed (${securityEvents.length})` },
            { id: 'sessions', label: `Device Sessions (${securitySessions.length})` },
            { id: 'ota', label: `OTA Rules (${otaRules.length})` },
          ] as Array<{ id: SecurityTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: Overview & Probes */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Runtime Probes */}
          <section className="lg:col-span-7 nexora-glass rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Anti-Tampering & Anti-Hooking Runtime Probes
                </h3>
                <p className="text-xs text-slate-400">
                  Live inspection of browser prototypes, WebCrypto integrity, script origins, and emulation flags.
                </p>
              </div>
              <span className="text-xs font-mono text-cyan-300 tabular-nums shrink-0">
                {probeStats.passed}/{probeStats.total} Pass
              </span>
            </div>

            <div className="space-y-2.5">
              {(snapshot?.probes || []).map((probe) => {
                const statusIcon =
                  probe.status === 'pass' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : probe.status === 'warn' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  );
                const statusLabel =
                  probe.status === 'pass'
                    ? 'Intact'
                    : probe.status === 'warn'
                      ? 'Warning'
                      : 'Failed';
                const statusColor =
                  probe.status === 'pass'
                    ? 'text-emerald-300'
                    : probe.status === 'warn'
                      ? 'text-amber-300'
                      : 'text-rose-300';

                return (
                  <div
                    key={probe.id}
                    className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5">{statusIcon}</div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-white">{probe.label}</span>
                          <span className="text-xs text-slate-500">
                            · {CATEGORY_LABELS[probe.category]}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{probe.detail}</p>
                      </div>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${statusColor}`}>
                      {statusLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Server Attestation Receipt & Recent Alerts */}
          <div className="lg:col-span-5 space-y-5">
            <section className="nexora-glass rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">
                  Server Session Attestation
                </h3>
                <Activity className="w-4 h-4 text-cyan-300" />
              </div>

              {attestation ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Verdict</span>
                      <span
                        className={`font-semibold uppercase ${
                          attestation.verdict === 'trusted'
                            ? 'text-emerald-300'
                            : attestation.verdict === 'review'
                              ? 'text-amber-300'
                              : 'text-rose-300'
                        }`}
                      >
                        {attestation.verdict}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Computed Risk Score</span>
                      <span className="font-mono text-white tabular-nums">
                        {attestation.riskScore} / 100
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Mid-Session Drift Guard</span>
                      <span
                        className={
                          attestation.sessionDriftDetected ? 'text-rose-300' : 'text-emerald-300'
                        }
                      >
                        {attestation.sessionDriftDetected ? 'Drift Flagged' : 'Clear'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">HMAC Signature Prefix</span>
                      <span className="font-mono text-cyan-300">
                        {attestation.receipt.signaturePrefix}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Attestation Nonce</span>
                      <span className="font-mono text-slate-300">{attestation.receipt.nonce}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Issued At</span>
                      <span className="font-mono text-slate-400">
                        {new Date(attestation.receipt.issuedAt).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>

                  {attestation.violatedRules.length > 0 && (
                    <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-3.5 space-y-2">
                      <p className="text-xs font-semibold text-rose-200">
                        Triggered OTA Security Policies
                      </p>
                      <ul className="space-y-1.5 text-xs text-rose-100">
                        {attestation.violatedRules.map((v) => (
                          <li key={v.id} className="leading-snug">
                            <span className="font-medium">{v.name}</span> ({v.action}): {v.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-5 text-center space-y-3">
                  <p className="text-xs sm:text-sm text-slate-300">
                    Run a live integrity scan to obtain a server-signed HMAC-SHA256 session receipt and evaluate active OTA rules.
                  </p>
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={handleRunIntegrityScan}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25 text-xs font-medium inline-flex items-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Verify & Bind This Device
                  </button>
                </div>
              )}
            </section>

            {/* Quick Threat Preview */}
            <section className="nexora-glass rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">Recent Threat Ledger</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('threats')}
                  className="text-xs text-cyan-300 hover:text-cyan-200"
                >
                  View all
                </button>
              </div>
              {securityEvents.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  No security events recorded yet. Run an integrity scan to establish a verified baseline.
                </p>
              ) : (
                <div className="space-y-2">
                  {securityEvents.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-white truncate">
                          {ev.title}
                        </p>
                        <p className="text-xs text-slate-400 truncate">
                          {CATEGORY_LABELS[ev.category]} · {formatDateTime(ev.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          SEVERITY_META[ev.severity].textClass
                        }`}
                      >
                        {SEVERITY_META[ev.severity].label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Threat & Session Fraud Feed */}
      {activeTab === 'threats' && (
        <section className="nexora-glass rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'open', 'blocked', 'resolved'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setEventFilter(status)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium capitalize transition-colors ${
                    eventFilter === status
                      ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openNewEventModal}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-medium inline-flex items-center gap-2 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Log Incident
            </button>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700/80 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-200">No matching threat events</p>
              <p className="text-xs text-slate-400">
                Run an integrity scan or switch status filters to inspect workspace security history.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((ev) => {
                const sev = SEVERITY_META[ev.severity];
                return (
                  <div
                    key={ev.id}
                    className={`rounded-xl border ${sev.borderClass} bg-slate-900/65 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${sev.textClass}`}>{sev.label}</span>
                        <span className="text-slate-500">· {CATEGORY_LABELS[ev.category]}</span>
                        <span className="text-slate-500">· Status: {ev.status}</span>
                        <span className="text-slate-500 font-mono">
                          · FP {ev.deviceFingerprint.slice(0, 10)}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-white">{ev.title}</h4>
                      <p className="text-xs text-slate-300 leading-relaxed">{ev.detail}</p>
                      <p className="text-[11px] text-slate-500">{formatDateTime(ev.createdAt)}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {ev.status !== 'resolved' ? (
                        <button
                          type="button"
                          onClick={() =>
                            firebaseUser &&
                            updateSecurityEventStatus(firebaseUser.uid, ev.id, 'resolved')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-medium text-emerald-200"
                        >
                          Resolve
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            firebaseUser &&
                            updateSecurityEventStatus(firebaseUser.uid, ev.id, 'open')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-amber-400/40 text-xs font-medium text-slate-300"
                        >
                          Reopen
                        </button>
                      )}
                      {ev.status !== 'blocked' && (
                        <button
                          type="button"
                          onClick={() =>
                            firebaseUser &&
                            updateSecurityEventStatus(firebaseUser.uid, ev.id, 'blocked')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-rose-400/40 text-xs font-medium text-slate-300 hover:text-rose-200"
                        >
                          Block
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete event ${ev.title}`}
                        onClick={() =>
                          firebaseUser && deleteSecurityEvent(firebaseUser.uid, ev.id)
                        }
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-800 hover:border-rose-400/40 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Device-Bound Sessions */}
      {activeTab === 'sessions' && (
        <section className="nexora-glass rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-white">
                Device-Bound Session Registry
              </h3>
              <p className="text-xs text-slate-400">
                Verify trusted runtimes or immediately flag and revoke anomalous device fingerprints.
              </p>
            </div>
            <button
              type="button"
              disabled={scanning}
              onClick={handleRunIntegrityScan}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-medium inline-flex items-center gap-2 self-start sm:self-auto"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
              Bind Current Device
            </button>
          </div>

          {securitySessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700/80 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-200">No bound device sessions yet</p>
              <p className="text-xs text-slate-400">
                Click "Bind Current Device" or "Run Integrity Scan" to attest and register this runtime.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {securitySessions.map((sess) => {
                const isCurrent = snapshot?.deviceFingerprint === sess.id;
                const trust = TRUST_META[sess.trustStatus];
                return (
                  <div
                    key={sess.id}
                    className={`rounded-xl border ${trust.bgClass} p-4 space-y-3`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {sess.platformLabel}
                          </span>
                          {isCurrent && (
                            <span className="text-[11px] font-mono text-cyan-300">
                              · Current
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-400 truncate">
                          FP {sess.deviceFingerprint}
                        </p>
                      </div>
                      <span className={`text-xs font-semibold shrink-0 ${trust.textClass}`}>
                        {trust.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 tabular-nums">
                      <span>Build v{sess.appVersion}</span>
                      <span>Risk {sess.riskScore}/100</span>
                      <span>Seen {formatDateTime(sess.lastSeenAt)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {sess.trustStatus !== 'verified' && (
                        <button
                          type="button"
                          onClick={() =>
                            firebaseUser &&
                            updateSecuritySessionTrust(firebaseUser.uid, sess.id, 'verified')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verify
                        </button>
                      )}
                      {sess.trustStatus !== 'flagged' && (
                        <button
                          type="button"
                          onClick={() =>
                            firebaseUser &&
                            updateSecuritySessionTrust(firebaseUser.uid, sess.id, 'flagged')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-amber-400/40 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                          Flag
                        </button>
                      )}
                      {sess.trustStatus !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() =>
                            firebaseUser &&
                            updateSecuritySessionTrust(firebaseUser.uid, sess.id, 'revoked')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-rose-400/45 text-slate-200 hover:text-rose-200 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <ShieldBan className="w-3.5 h-3.5 text-rose-300" />
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: OTA Security Rules */}
      {activeTab === 'ota' && (
        <section className="nexora-glass rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-white">
                Over-the-Air (OTA) Security Policy Rules
              </h3>
              <p className="text-xs text-slate-400">
                Hot-enforced runtime rules evaluated by the attestation server without redeploying client builds.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {otaRules.length === 0 && (
                <button
                  type="button"
                  disabled={seedingRules}
                  onClick={handleSeedBaselineRules}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-purple-400/40 bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 text-xs font-medium"
                >
                  {seedingRules ? 'Loading Rules...' : 'Load Baseline OTA Rules'}
                </button>
              )}
              <button
                type="button"
                onClick={openNewRuleModal}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                New OTA Rule
              </button>
            </div>
          </div>

          {otaRules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700/80 p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-200">
                No OTA security rules configured
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Load the recommended 4-rule baseline (minimum client version, anti-hooking prototype guard, HTTPS integrity, and session binding) or author a custom policy.
              </p>
              <button
                type="button"
                disabled={seedingRules}
                onClick={handleSeedBaselineRules}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-medium"
              >
                {seedingRules ? 'Loading Rules...' : 'Load Baseline OTA Rules'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {otaRules.map((rule) => {
                const evaluation = evaluateRuleLocally(rule);
                return (
                  <div
                    key={rule.id}
                    className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 transition-colors ${
                      rule.enabled
                        ? 'border-slate-800 bg-slate-900/70'
                        : 'border-slate-800/60 bg-slate-900/30 opacity-75'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-white text-sm">{rule.name}</span>
                        <span className="text-slate-500">· {PLATFORM_LABELS[rule.targetPlatform]}</span>
                        <span className="text-slate-500">· {RULE_TYPE_LABELS[rule.ruleType]}</span>
                        <span
                          className={`font-medium uppercase ${
                            rule.action === 'block'
                              ? 'text-rose-300'
                              : rule.action === 'challenge'
                                ? 'text-amber-300'
                                : 'text-cyan-300'
                          }`}
                        >
                          · Action: {rule.action}
                        </span>
                      </div>

                      {rule.description && (
                        <p className="text-xs text-slate-400 leading-relaxed">{rule.description}</p>
                      )}

                      <p
                        className={`text-xs font-medium ${
                          !rule.enabled
                            ? 'text-slate-500'
                            : evaluation.compliant
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                        }`}
                      >
                        Runtime check: {evaluation.note}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          firebaseUser &&
                          toggleOtaRuleEnabled(firebaseUser.uid, rule.id, !rule.enabled)
                        }
                        className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          rule.enabled
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {rule.enabled ? 'Enabled' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit rule ${rule.name}`}
                        onClick={() => openEditRuleModal(rule)}
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-800 hover:border-cyan-400/40 text-slate-300 flex items-center justify-center"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete rule ${rule.name}`}
                        onClick={() =>
                          firebaseUser && deleteOtaRule(firebaseUser.uid, rule.id, rule.name)
                        }
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-800 hover:border-rose-400/40 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Manual Security Incident Modal */}
      {eventModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEventModalOpen(false)}
        >
          <form
            onSubmit={handleSaveManualEvent}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl nexora-glass-elevated border border-slate-700 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Log Security Event</h3>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Incident Title</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.securityTitleMax}
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="e.g. Unexpected extension hook on network layer"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Category</label>
                <select
                  value={evCategory}
                  onChange={(e) => setEvCategory(e.target.value as SecurityCategory)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="integrity">Integrity</option>
                  <option value="tampering">Anti-Tampering</option>
                  <option value="hooking">Anti-Hooking</option>
                  <option value="session_fraud">Session Fraud</option>
                  <option value="ota_policy">OTA Policy</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Severity</label>
                <select
                  value={evSeverity}
                  onChange={(e) => setEvSeverity(e.target.value as SecuritySeverity)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Diagnostic Detail</label>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.securityDetailMax}
                value={evDetail}
                onChange={(e) => setEvDetail(e.target.value)}
                placeholder="Describe observed runtime behavior or session anomaly..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-700 text-xs font-medium text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEvent}
                className="min-h-[40px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                {savingEvent ? 'Saving...' : 'Record Event'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* OTA Rule Create / Edit Modal */}
      {ruleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRuleModalOpen(false)}
        >
          <form
            onSubmit={handleSaveRule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl nexora-glass-elevated border border-slate-700 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                {editingRule ? 'Edit OTA Security Rule' : 'New OTA Security Rule'}
              </h3>
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Rule Name</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.otaRuleNameMax}
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="e.g. Enforce Minimum Runtime Build 2.4.0"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Rule Type</label>
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as OtaRuleType)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="min_version">Minimum Build Version</option>
                  <option value="integrity">Device & Transport Integrity</option>
                  <option value="anti_tamper">Anti-Tampering Guard</option>
                  <option value="anti_hooking">Anti-Hooking Guard</option>
                  <option value="session_fraud">Session Fraud Protection</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Target Platform</label>
                <select
                  value={rulePlatform}
                  onChange={(e) => setRulePlatform(e.target.value as OtaPlatformTarget)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="all">All Platforms</option>
                  <option value="web">Web</option>
                  <option value="android">Android</option>
                  <option value="ios">iOS</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Enforcement Action</label>
                <select
                  value={ruleAction}
                  onChange={(e) => setRuleAction(e.target.value as OtaRuleAction)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="monitor">Monitor</option>
                  <option value="challenge">Challenge</option>
                  <option value="block">Block</option>
                </select>
              </div>

              {ruleType === 'min_version' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">Min Semver</label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    pattern="[0-9]+\.[0-9]+\.[0-9]+"
                    value={ruleMinVersion}
                    onChange={(e) => setRuleMinVersion(e.target.value)}
                    placeholder="2.4.0"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Policy Description</label>
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.otaRuleDescMax}
                value={ruleDesc}
                onChange={(e) => setRuleDesc(e.target.value)}
                placeholder="Explain what this OTA rule protects against..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleEnabled}
                onChange={(e) => setRuleEnabled(e.target.checked)}
                className="w-4 h-4 accent-cyan-400 rounded"
              />
              Activate rule immediately for incoming session attestation checks
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-700 text-xs font-medium text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRule}
                className="min-h-[40px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                {savingRule ? 'Saving...' : editingRule ? 'Update Rule' : 'Deploy OTA Rule'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
