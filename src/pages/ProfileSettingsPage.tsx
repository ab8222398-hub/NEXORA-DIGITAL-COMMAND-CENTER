import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { OtpCodeInput } from '../components/OtpCodeInput';
import { TwoFactorEnrollmentPanel } from '../components/TwoFactorEnrollmentPanel';
import { SettingSectionId, useNexora } from '../context/NexoraContext';
import { auth } from '../lib/firebase';
import { saveTwoFactorConfig, updateUserProfileSettings } from '../lib/nexoraDb';
import { AccentTheme, FIELD_LIMITS } from '../types/nexora';

export function ProfileSettingsPage() {
  const {
    firebaseUser,
    profile,
    accountEmail,
    twoFactorConfig,
    completeTwoFactorVerification,
    clearTwoFactorSession,
    signOutUser,
    showToast,
    navigationIntent,
    clearNavigationIntent,
  } = useNexora();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || '');
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(profile?.accentTheme || 'cyan');
  const [dailyFocusTarget, setDailyFocusTarget] = useState<number>(
    profile?.dailyFocusTargetMinutes || 120
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(profile?.soundEnabled ?? true);
  const [saving, setSaving] = useState(false);
  const [highlightedSection, setHighlightedSection] = useState<SettingSectionId | null>(null);
  const displayNameInputRef = useRef<HTMLInputElement | null>(null);
  const focusTargetInputRef = useRef<HTMLInputElement | null>(null);

  // 2SV management state
  const [twoFactorPanelMode, setTwoFactorPanelMode] = useState<
    'idle' | 'enroll' | 'regenerate' | 'disable'
  >('idle');
  const [verifyCode, setVerifyCode] = useState('');
  const [disableRecoveryCode, setDisableRecoveryCode] = useState('');
  const [disableUseRecovery, setDisableUseRecovery] = useState(false);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [freshBackupCodes, setFreshBackupCodes] = useState<string[] | null>(null);
  const [copiedFreshCodes, setCopiedFreshCodes] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setRoleTitle(profile.roleTitle);
    setAccentTheme(profile.accentTheme);
    setDailyFocusTarget(profile.dailyFocusTargetMinutes);
    setSoundEnabled(profile.soundEnabled);
  }, [profile]);

  useEffect(() => {
    if (!navigationIntent?.settingSection) return;
    const section = navigationIntent.settingSection;
    setHighlightedSection(section);
    clearNavigationIntent();

    if (section === 'identity') {
      displayNameInputRef.current?.focus();
    } else if (section === 'focus_target') {
      focusTargetInputRef.current?.focus();
    }

    const timer = window.setTimeout(() => setHighlightedSection(null), 2200);
    return () => window.clearTimeout(timer);
  }, [navigationIntent, clearNavigationIntent]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !displayName.trim()) return;
    setSaving(true);
    try {
      await updateUserProfileSettings(firebaseUser.uid, {
        displayName: displayName.trim(),
        roleTitle: roleTitle.trim(),
        accentTheme,
        dailyFocusTargetMinutes: dailyFocusTarget,
        onboardingCompleted: true,
        soundEnabled,
      });
      showToast('Preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateBackupCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !twoFactorConfig || verifyCode.length !== 6) return;
    setTwoFactorBusy(true);
    setTwoFactorError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setTwoFactorError('Session expired. Sign in again.');
        return;
      }
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/auth/2fa/regenerate-codes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: verifyCode,
          sealedSecret: twoFactorConfig.sealedSecret,
        }),
      });
      const payload = (await resp.json()) as {
        recoveryCodes?: string[];
        recoveryCodeHashes?: string[];
        error?: string;
      };
      if (!resp.ok || !payload.recoveryCodes || !payload.recoveryCodeHashes) {
        setTwoFactorError(payload.error || 'Could not regenerate backup codes.');
        return;
      }

      await saveTwoFactorConfig(
        firebaseUser.uid,
        {
          enabled: true,
          method: 'totp',
          sealedSecret: twoFactorConfig.sealedSecret,
          recoveryCodeHashes: payload.recoveryCodeHashes,
          enrolledAt: twoFactorConfig.enrolledAt,
          lastVerifiedAt: new Date().toISOString(),
        },
        true,
        'Regenerated 2-Step Verification recovery codes'
      );

      setFreshBackupCodes(payload.recoveryCodes);
      setVerifyCode('');
      setTwoFactorPanelMode('idle');
      showToast('New recovery backup codes generated.');
    } catch {
      setTwoFactorError('Network error while regenerating backup codes.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleDisableTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !twoFactorConfig) return;
    const candidate = disableUseRecovery ? disableRecoveryCode.trim() : verifyCode.trim();
    if (!disableUseRecovery && candidate.length !== 6) {
      setTwoFactorError('Enter the current 6-digit authenticator code.');
      return;
    }
    if (disableUseRecovery && candidate.replace(/[^A-Za-z0-9]/g, '').length !== 8) {
      setTwoFactorError('Enter an 8-character recovery code.');
      return;
    }

    setTwoFactorBusy(true);
    setTwoFactorError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setTwoFactorError('Session expired. Sign in again.');
        return;
      }
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: candidate,
          isRecoveryCode: disableUseRecovery,
          sealedSecret: twoFactorConfig.sealedSecret,
          recoveryCodeHashes: twoFactorConfig.recoveryCodeHashes,
        }),
      });
      const payload = (await resp.json()) as { disabled?: boolean; error?: string };
      if (!resp.ok || !payload.disabled) {
        setTwoFactorError(payload.error || 'Verification failed. 2-Step Verification remains active.');
        return;
      }

      await saveTwoFactorConfig(
        firebaseUser.uid,
        {
          enabled: false,
          method: 'totp',
          sealedSecret: '',
          recoveryCodeHashes: [],
          enrolledAt: '',
          lastVerifiedAt: new Date().toISOString(),
        },
        true,
        'Disabled 2-Step Verification'
      );

      clearTwoFactorSession();
      setVerifyCode('');
      setDisableRecoveryCode('');
      setFreshBackupCodes(null);
      setTwoFactorPanelMode('idle');
      showToast('2-Step Verification disabled.');
    } catch {
      setTwoFactorError('Unable to update 2-Step Verification settings.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleDownloadFreshCodes = () => {
    if (!freshBackupCodes) return;
    const text = [
      'NEXORA Command Center — Updated 2-Step Verification Recovery Codes',
      `Account: ${accountEmail}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...freshBackupCodes,
      '',
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexora-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-semibold text-white">Profile & Settings</h2>
        <p className="text-sm text-slate-400">
          Manage your identity, 2-Step Verification security, command theme, and daily focus target.
        </p>
      </div>

      {/* Account Header */}
      <section
        className={`nexora-glass rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
          highlightedSection === 'account' ? 'ring-2 ring-cyan-400/60 border-cyan-400/60' : ''
        }`}
      >
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/nexora_avatar_emblem_1796452712671.jpg"
            alt="NEXORA profile emblem"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-2xl object-cover border border-cyan-400/35 shrink-0"
          />
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-white truncate">
              {profile?.displayName || 'Operator'}
            </h3>
            <p className="text-xs text-slate-400 truncate">{accountEmail}</p>
            <p className="text-xs text-cyan-300 mt-0.5 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" />
              Verified Account ·{' '}
              {twoFactorConfig?.enabled ? '2-Step Verification Enabled' : '1-Step Auth'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void signOutUser()}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 text-xs sm:text-sm font-medium flex items-center gap-2 self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </section>

      {/* 2-Step Verification Management */}
      <section className="nexora-glass rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                twoFactorConfig?.enabled
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
              }`}
            >
              {twoFactorConfig?.enabled ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">2-Step Verification (Authenticator App)</h3>
              {twoFactorConfig?.enabled ? (
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Protected with RFC 6238 TOTP ·{' '}
                  <span className="font-mono tabular-nums text-slate-200">
                    {twoFactorConfig.remainingRecoveryCount}/8
                  </span>{' '}
                  recovery codes available
                </p>
              ) : (
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Require a 6-digit authenticator code alongside your login credentials.
                </p>
              )}
            </div>
          </div>

          {twoFactorPanelMode === 'idle' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {twoFactorConfig?.enabled ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFactorError(null);
                      setVerifyCode('');
                      setFreshBackupCodes(null);
                      setTwoFactorPanelMode('regenerate');
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900/70 text-xs font-medium text-slate-200 hover:border-cyan-400/50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerate Codes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFactorError(null);
                      setVerifyCode('');
                      setDisableRecoveryCode('');
                      setDisableUseRecovery(false);
                      setTwoFactorPanelMode('disable');
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs font-medium text-rose-200 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
                  >
                    Disable 2SV
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorError(null);
                    setTwoFactorPanelMode('enroll');
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs sm:text-sm font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Enable 2-Step Verification
                </button>
              )}
            </div>
          )}
        </div>

        {twoFactorError && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-200">
            {twoFactorError}
          </div>
        )}

        {twoFactorPanelMode === 'enroll' && firebaseUser && (
          <div className="pt-4 border-t border-slate-800/80">
            <TwoFactorEnrollmentPanel
              uid={firebaseUser.uid}
              configExistsAlready={Boolean(twoFactorConfig)}
              onCompleted={(sessionToken) => {
                completeTwoFactorVerification(sessionToken);
                setTwoFactorPanelMode('idle');
                showToast('2-Step Verification enabled.');
              }}
              onCancel={() => setTwoFactorPanelMode('idle')}
              cancelLabel="Cancel"
            />
          </div>
        )}

        {twoFactorPanelMode === 'regenerate' && (
          <form
            onSubmit={handleRegenerateBackupCodes}
            className="pt-4 border-t border-slate-800/80 space-y-4"
          >
            <p className="text-xs sm:text-sm text-slate-300">
              Confirm your current 6-digit authenticator code to invalidate existing backup codes and issue 8 new ones.
            </p>
            <div className="max-w-sm">
              <OtpCodeInput
                value={verifyCode}
                onChange={setVerifyCode}
                disabled={twoFactorBusy}
                autoFocus
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={twoFactorBusy || verifyCode.length !== 6}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs sm:text-sm font-semibold hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {twoFactorBusy ? 'Generating...' : 'Generate New Backup Codes'}
              </button>
              <button
                type="button"
                onClick={() => setTwoFactorPanelMode('idle')}
                className="min-h-[40px] px-3 py-2 text-xs sm:text-sm text-slate-400 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {twoFactorPanelMode === 'disable' && (
          <form
            onSubmit={handleDisableTwoFactor}
            className="pt-4 border-t border-slate-800/80 space-y-4"
          >
            <p className="text-xs sm:text-sm text-slate-300">
              Enter your current {disableUseRecovery ? '8-character recovery code' : '6-digit authenticator code'} to disable 2-Step Verification.
            </p>
            {disableUseRecovery ? (
              <input
                type="text"
                maxLength={12}
                value={disableRecoveryCode}
                onChange={(e) => setDisableRecoveryCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="w-full max-w-xs min-h-[44px] px-4 rounded-xl bg-slate-950/80 border border-slate-700 font-mono tabular-nums text-white focus:outline-none focus:border-cyan-400"
              />
            ) : (
              <div className="max-w-sm">
                <OtpCodeInput
                  value={verifyCode}
                  onChange={setVerifyCode}
                  disabled={twoFactorBusy}
                  autoFocus
                />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={twoFactorBusy}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500 text-white text-xs sm:text-sm font-semibold hover:bg-rose-400 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {twoFactorBusy ? 'Confirming...' : 'Confirm & Disable 2SV'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDisableUseRecovery((prev) => !prev);
                  setTwoFactorError(null);
                }}
                className="min-h-[40px] px-3 py-2 text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {disableUseRecovery ? 'Use authenticator code' : 'Use recovery code'}
              </button>
              <button
                type="button"
                onClick={() => setTwoFactorPanelMode('idle')}
                className="min-h-[40px] px-3 py-2 text-xs sm:text-sm text-slate-400 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {freshBackupCodes && (
          <div className="pt-4 border-t border-slate-800/80 space-y-3">
            <p className="text-xs sm:text-sm font-medium text-emerald-300">
              Fresh Recovery Codes Issued — save these offline now:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-xs sm:text-sm text-cyan-200">
              {freshBackupCodes.map((code) => (
                <div
                  key={code}
                  className="px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-center"
                >
                  {code}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(freshBackupCodes.join('\n'));
                  setCopiedFreshCodes(true);
                  window.setTimeout(() => setCopiedFreshCodes(false), 2000);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-200 hover:border-cyan-400/50 flex items-center gap-1.5"
              >
                {copiedFreshCodes ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedFreshCodes ? 'Copied' : 'Copy All'}
              </button>
              <button
                type="button"
                onClick={handleDownloadFreshCodes}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-200 hover:border-cyan-400/50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download .txt
              </button>
              <button
                type="button"
                onClick={() => setFreshBackupCodes(null)}
                className="ml-auto text-xs text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="nexora-glass rounded-2xl p-5 sm:p-6 space-y-6">
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl transition-all ${
            highlightedSection === 'identity' ? 'ring-2 ring-cyan-400/50 p-2 -m-2' : ''
          }`}
        >
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              ref={displayNameInputRef}
              type="text"
              required
              maxLength={FIELD_LIMITS.displayNameMax}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Role / Workspace Title
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.roleTitleMax}
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <div
          className={`rounded-xl transition-all ${
            highlightedSection === 'theme' ? 'ring-2 ring-cyan-400/50 p-2 -m-2' : ''
          }`}
        >
          <p className="text-xs font-medium text-slate-300 mb-2">Command Accent Theme</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'cyan', label: 'Neon Cyan', swatch: 'bg-cyan-400' },
                { id: 'blue', label: 'Electric Blue', swatch: 'bg-blue-500' },
                { id: 'purple', label: 'Ultraviolet', swatch: 'bg-purple-500' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAccentTheme(opt.id)}
                className={`min-h-[48px] px-4 rounded-xl border flex items-center gap-3 transition-colors ${
                  accentTheme === opt.id
                    ? 'bg-slate-800/80 border-cyan-400 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className={`w-3.5 h-3.5 rounded-full ${opt.swatch}`} />
                <span className="text-sm font-medium">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div
          className={`rounded-xl transition-all ${
            highlightedSection === 'focus_target' ? 'ring-2 ring-cyan-400/50 p-2 -m-2' : ''
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-slate-300">
              Daily Focus Target
            </label>
            <span className="text-xs font-mono tabular-nums text-cyan-300">
              {dailyFocusTarget} minutes
            </span>
          </div>
          <input
            ref={focusTargetInputRef}
            type="range"
            min={15}
            max={480}
            step={15}
            value={dailyFocusTarget}
            onChange={(e) => setDailyFocusTarget(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
        </div>

        <div
          className={`flex items-center justify-between gap-4 pt-2 border-t border-slate-800/70 rounded-xl transition-all ${
            highlightedSection === 'sound' ? 'ring-2 ring-cyan-400/50 p-2 -m-2' : ''
          }`}
        >
          <div>
            <p className="text-sm font-medium text-white">Focus Completion Chime</p>
            <p className="text-xs text-slate-400">
              Play a subtle audio chime when a focus timer finishes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className={`min-h-[42px] px-4 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors ${
              soundEnabled
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                : 'bg-slate-950/70 border-slate-800 text-slate-400'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? 'Enabled' : 'Muted'}
          </button>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 rounded-xl bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 disabled:opacity-60 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
