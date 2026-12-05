import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { OtpCodeInput } from '../components/OtpCodeInput';
import { TwoFactorEnrollmentPanel } from '../components/TwoFactorEnrollmentPanel';
import { useNexora } from '../context/NexoraContext';
import { auth } from '../lib/firebase';
import {
  saveTwoFactorConfig,
  seedStarterWorkspace,
  updateUserProfileSettings,
} from '../lib/nexoraDb';
import { AccentTheme } from '../types/nexora';

function scorePassword(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: 'Enter a password' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;
  const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Very Strong'];
  return { score, label: labels[score] || 'Weak' };
}

export function WelcomeAuthPage() {
  const {
    firebaseUser,
    isEmailVerified,
    twoFactorConfig,
    twoFactorLoaded,
    isTwoFactorVerified,
    canEnterWorkspace,
    profile,
    accountEmail,
    authBusy,
    authError,
    clearAuthError,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    resendVerificationEmail,
    refreshEmailVerification,
    sendPasswordReset,
    completeTwoFactorVerification,
    dismissTwoFactorEnrollment,
    signOutUser,
    showToast,
  } = useNexora();

  const [authTab, setAuthTab] = useState<'welcome' | 'auth'>('welcome');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  // Step 1 credentials state
  const [signupName, setSignupName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localFormError, setLocalFormError] = useState<string | null>(null);

  // Step 2 challenge state (for accounts with 2SV enabled)
  const [totpInput, setTotpInput] = useState('');
  const [useRecoveryMode, setUseRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [verifying2fa, setVerifying2fa] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);

  // Onboarding state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(
    profile?.displayName || firebaseUser?.displayName || ''
  );
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || 'Product & Systems Lead');
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(profile?.accentTheme || 'cyan');
  const [dailyFocusTarget, setDailyFocusTarget] = useState<number>(
    profile?.dailyFocusTargetMinutes || 120
  );
  const [includeStarterData, setIncludeStarterData] = useState(true);
  const [savingOnboarding, setSavingOnboarding] = useState(false);

  const isEmailPendingVerification = Boolean(firebaseUser && !isEmailVerified);
  const isTwoFactorChallenge = Boolean(
    firebaseUser &&
      isEmailVerified &&
      twoFactorLoaded &&
      twoFactorConfig?.enabled &&
      !isTwoFactorVerified
  );
  const isTwoFactorSetup = Boolean(
    firebaseUser &&
      isEmailVerified &&
      twoFactorLoaded &&
      !twoFactorConfig?.enabled &&
      !canEnterWorkspace
  );
  const isOnboarding = Boolean(
    firebaseUser &&
      isEmailVerified &&
      canEnterWorkspace &&
      profile &&
      !profile.onboardingCompleted
  );

  const openAuthPanel = (mode: 'login' | 'signup') => {
    clearAuthError();
    setLocalFormError(null);
    setAuthMode(mode);
    setAuthTab('auth');
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalFormError(null);

    const cleanEmail = emailInput.trim();
    if (!cleanEmail) {
      setLocalFormError('Enter your email address.');
      return;
    }

    if (authMode === 'signup') {
      if (!signupName.trim()) {
        setLocalFormError('Enter your full name or operator display name.');
        return;
      }
      if (passwordInput.length < 8) {
        setLocalFormError('Password must be at least 8 characters long.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setLocalFormError('Passwords do not match.');
        return;
      }
      await signUpWithEmail(cleanEmail, passwordInput, signupName.trim());
    } else {
      if (!passwordInput) {
        setLocalFormError('Enter your password.');
        return;
      }
      await signInWithEmail(cleanEmail, passwordInput);
    }
  };

  const handleVerifyTwoFactorChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !twoFactorConfig) return;
    const candidate = useRecoveryMode ? recoveryInput.trim() : totpInput.trim();
    if (!useRecoveryMode && candidate.length !== 6) {
      setTwoFactorError('Enter the full 6-digit code from your authenticator app.');
      return;
    }
    if (useRecoveryMode && candidate.replace(/[^A-Za-z0-9]/g, '').length !== 8) {
      setTwoFactorError('Enter a valid 8-character recovery code (XXXX-XXXX).');
      return;
    }

    setVerifying2fa(true);
    setTwoFactorError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setTwoFactorError('Session expired. Sign in again.');
        return;
      }
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/auth/2fa/verify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: candidate,
          isRecoveryCode: useRecoveryMode,
          sealedSecret: twoFactorConfig.sealedSecret,
          recoveryCodeHashes: twoFactorConfig.recoveryCodeHashes,
        }),
      });
      const payload = (await resp.json()) as {
        verified?: boolean;
        usedRecoveryCode?: boolean;
        updatedRecoveryCodeHashes?: string[];
        remainingRecoveryCount?: number;
        verifiedAt?: string;
        twoFactorSessionToken?: string;
        error?: string;
      };

      if (!resp.ok || !payload.verified || !payload.twoFactorSessionToken) {
        setTwoFactorError(payload.error || '2-Step Verification failed. Try again.');
        return;
      }

      const nextHashes =
        payload.usedRecoveryCode && Array.isArray(payload.updatedRecoveryCodeHashes)
          ? payload.updatedRecoveryCodeHashes
          : twoFactorConfig.recoveryCodeHashes;

      await saveTwoFactorConfig(
        firebaseUser.uid,
        {
          enabled: true,
          method: 'totp',
          sealedSecret: twoFactorConfig.sealedSecret,
          recoveryCodeHashes: nextHashes,
          enrolledAt: twoFactorConfig.enrolledAt,
          lastVerifiedAt: payload.verifiedAt || new Date().toISOString(),
        },
        true,
        payload.usedRecoveryCode
          ? 'Verified login with single-use 2SV recovery code'
          : 'Verified login with 2-Step Authenticator code'
      );

      if (payload.usedRecoveryCode) {
        showToast(
          `Recovery code accepted. ${payload.remainingRecoveryCount ?? nextHashes.length} backup codes remaining.`
        );
      } else {
        showToast('2-Step Verification confirmed.');
      }

      completeTwoFactorVerification(payload.twoFactorSessionToken);
    } catch {
      setTwoFactorError('Unable to reach verification server. Please retry.');
    } finally {
      setVerifying2fa(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingOnboarding(true);
    try {
      await updateUserProfileSettings(firebaseUser.uid, {
        displayName: displayName.trim() || firebaseUser.displayName || 'Operator',
        roleTitle: roleTitle.trim() || 'Command Operator',
        accentTheme,
        dailyFocusTargetMinutes: dailyFocusTarget,
        onboardingCompleted: true,
        soundEnabled: true,
      });
      if (includeStarterData) {
        await seedStarterWorkspace(firebaseUser.uid);
      }
      showToast('NEXORA workspace ready.');
    } finally {
      setSavingOnboarding(false);
    }
  };

  // Step 1b: Email verification pending screen
  if (isEmailPendingVerification && firebaseUser) {
    return (
      <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-lg nexora-glass-elevated rounded-3xl p-6 sm:p-9 space-y-6"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-cyan-300">Step 1 of 2 · Verify Email Address</span>
            <span className="font-mono tabular-nums">Account Setup</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="h-1.5 rounded-full bg-cyan-400" />
            <div className="h-1.5 rounded-full bg-slate-800" />
          </div>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <MailCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold text-white">Check Your Inbox</h1>
              <p className="text-sm text-slate-300 mt-1 leading-relaxed">
                We sent a verification link to{' '}
                <span className="text-white font-medium break-all">{firebaseUser.email}</span>.
                Confirm your email first, then complete 2-Step Verification.
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
              {authError}
            </div>
          )}

          <div className="space-y-3 pt-1">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void refreshEmailVerification()}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${authBusy ? 'animate-spin' : ''}`} />
              {authBusy ? 'Checking Status...' : "I've Verified My Email · Continue"}
            </button>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void resendVerificationEmail()}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-900/60 text-xs sm:text-sm text-slate-200 hover:border-cyan-400/50 transition-colors whitespace-nowrap shrink-0"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Switch Account
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  // Step 2A: Mandatory 2-Step Verification Challenge for enrolled accounts
  if (isTwoFactorChallenge && firebaseUser && twoFactorConfig) {
    return (
      <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-lg nexora-glass-elevated rounded-3xl p-6 sm:p-9 space-y-6"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-cyan-300">Step 2 of 2 · 2-Step Verification</span>
            <span className="font-mono tabular-nums truncate max-w-[200px]">{accountEmail}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="h-1.5 rounded-full bg-cyan-400" />
            <div className="h-1.5 rounded-full bg-cyan-400" />
          </div>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold text-white">Verify Your Identity</h1>
              <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                {useRecoveryMode
                  ? `Enter one of your ${twoFactorConfig.remainingRecoveryCount} remaining single-use backup codes.`
                  : 'Enter the 6-digit verification code from your authenticator app.'}
              </p>
            </div>
          </div>

          {twoFactorError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
              {twoFactorError}
            </div>
          )}

          <form onSubmit={handleVerifyTwoFactorChallenge} className="space-y-5">
            {useRecoveryMode ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Recovery Backup Code
                </label>
                <input
                  type="text"
                  autoFocus
                  maxLength={12}
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-950/80 border border-slate-700 text-center font-mono tabular-nums tracking-widest text-lg text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  6-Digit Authenticator Code
                </label>
                <OtpCodeInput
                  value={totpInput}
                  onChange={setTotpInput}
                  disabled={verifying2fa}
                  autoFocus
                />
              </div>
            )}

            <button
              type="submit"
              disabled={
                verifying2fa ||
                (!useRecoveryMode && totpInput.length !== 6) ||
                (useRecoveryMode && recoveryInput.replace(/[^A-Za-z0-9]/g, '').length !== 8)
              }
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {verifying2fa ? 'Verifying Code...' : 'Verify & Unlock Command Center'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80 text-xs">
            <button
              type="button"
              onClick={() => {
                setUseRecoveryMode((prev) => !prev);
                setTwoFactorError(null);
              }}
              className="text-cyan-300 hover:text-cyan-200 flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {useRecoveryMode
                ? 'Use 6-digit authenticator code instead'
                : `Use a recovery backup code (${twoFactorConfig.remainingRecoveryCount} left)`}
            </button>

            <button
              type="button"
              onClick={() => void signOutUser()}
              className="text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  // Step 2B: 2-Step Verification Enrollment (for newly signed up or unenrolled accounts)
  if (isTwoFactorSetup && firebaseUser) {
    return (
      <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-2xl nexora-glass-elevated rounded-3xl p-6 sm:p-9 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span className="font-medium text-cyan-300">Step 2 of 2 · Protect Your Account</span>
            <div className="flex items-center gap-3">
              <span className="truncate max-w-[200px]">{accountEmail}</span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="text-slate-400 hover:text-white underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Switch Account
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="h-1.5 rounded-full bg-cyan-400" />
            <div className="h-1.5 rounded-full bg-cyan-400" />
          </div>

          <TwoFactorEnrollmentPanel
            uid={firebaseUser.uid}
            configExistsAlready={Boolean(twoFactorConfig)}
            onCompleted={(sessionToken) => {
              completeTwoFactorVerification(sessionToken);
              showToast('2-Step Verification activated for your account.');
            }}
            onCancel={dismissTwoFactorEnrollment}
            cancelLabel="Skip setup for now"
          />
        </motion.div>
      </div>
    );
  }

  // Workspace Onboarding (after Step 1 + Step 2)
  if (isOnboarding && firebaseUser) {
    return (
      <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="w-full max-w-2xl nexora-glass-elevated rounded-3xl p-6 sm:p-10 space-y-8"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/nexora_avatar_emblem_1796452712671.jpg"
                alt="NEXORA emblem"
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-cyan-400/30"
              />
              <div>
                <p className="text-xs text-cyan-300 font-medium">Workspace Onboarding</p>
                <h1 className="text-xl sm:text-2xl font-semibold text-white">
                  Configure Your Command OS
                </h1>
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-400">
              Step {step} of 3
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-colors ${
                  idx <= step ? 'bg-cyan-400' : 'bg-slate-800'
                }`}
              />
            ))}
          </div>

          <form onSubmit={handleCompleteOnboarding} className="space-y-6">
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-200 mb-1.5">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-950/70 border border-slate-700/70 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-200 mb-1.5">
                    Primary Role or Focus
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Founder, Engineer, Researcher"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-950/70 border border-slate-700/70 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <p className="text-sm font-medium text-slate-200 mb-2.5">
                    Command Accent Profile
                  </p>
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
                        className={`min-h-[52px] px-4 py-3 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                          accentTheme === opt.id
                            ? 'bg-slate-800/80 border-cyan-400 text-white'
                            : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-full ${opt.swatch}`} />
                        <span className="text-sm font-medium whitespace-nowrap">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-slate-200">
                      Daily Deep Focus Target
                    </label>
                    <span className="text-sm font-mono tabular-nums text-cyan-300">
                      {dailyFocusTarget} min / day
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={360}
                    step={15}
                    value={dailyFocusTarget}
                    onChange={(e) => setDailyFocusTarget(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                  <div className="flex justify-between text-xs text-slate-500 font-mono tabular-nums mt-1">
                    <span>30m</span>
                    <span>180m</span>
                    <span>360m</span>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <p className="text-sm text-slate-300 leading-relaxed">
                  Choose how to initialize your database workspace. You can edit or remove any record at any time.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setIncludeStarterData(true)}
                    className={`p-4 rounded-2xl border text-left space-y-1.5 transition-colors ${
                      includeStarterData
                        ? 'bg-cyan-500/10 border-cyan-400/60 text-white'
                        : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Starter Blueprint</span>
                      {includeStarterData && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Creates 1 sample project, 2 tasks, 1 goal, and 1 daily habit so charts and queues are immediately active.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIncludeStarterData(false)}
                    className={`p-4 rounded-2xl border text-left space-y-1.5 transition-colors ${
                      !includeStarterData
                        ? 'bg-cyan-500/10 border-cyan-400/60 text-white'
                        : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Clean Slate</span>
                      {!includeStarterData && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Start with empty collections and add your own projects, tasks, and goals manually.
                    </p>
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center gap-2">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:text-white text-sm font-medium transition-colors"
                  >
                    Back
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-slate-400 hover:text-slate-200 text-sm transition-colors"
                  >
                    Switch Account
                  </button>
                )}
              </div>

              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => setStep((prev) => (prev === 1 ? 2 : 3))}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-semibold hover:brightness-110 transition-all flex items-center gap-2"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={savingOnboarding}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-semibold hover:brightness-110 disabled:opacity-60 transition-all flex items-center gap-2"
                >
                  {savingOnboarding ? 'Launching Workspace...' : 'Enter Command Center'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>
        </motion.div>
      </div>
    );
  }

  const strength = scorePassword(passwordInput);
  const displayedAuthError = localFormError || authError;

  return (
    <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex flex-col">
      <header className="w-full border-b border-slate-800/70 bg-[#05070E]/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setAuthTab('welcome')}
            className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            NEXORA
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#architecture" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <a href="#modules" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Modules
            </a>
            <a href="#intelligence" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              AI Assistant
            </a>
            <a href="#security" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                if (authTab === 'auth') {
                  setAuthTab('welcome');
                } else {
                  openAuthPanel('login');
                }
              }}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs sm:text-sm font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              {authTab === 'auth' ? 'Overview' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 sm:py-14 space-y-16">
        {authTab === 'auth' ? (
          <section className="max-w-lg mx-auto py-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="nexora-glass-elevated rounded-3xl p-6 sm:p-9 space-y-6"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-cyan-300">Step 1 of 2 · Account Credentials</span>
                <span className="text-slate-400">2-Step Verification Ready</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="h-1.5 rounded-full bg-cyan-400" />
                <div className="h-1.5 rounded-full bg-slate-800" />
              </div>

              <div className="flex items-center gap-4">
                <img
                  src="/src/assets/images/nexora_avatar_emblem_1796452712671.jpg"
                  alt="NEXORA security emblem"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-2xl object-cover border border-cyan-400/30 shrink-0"
                />
                <div>
                  <h1 className="text-2xl font-semibold text-white">
                    {authMode === 'login' ? 'Sign In to NEXORA' : 'Create NEXORA Account'}
                  </h1>
                  <p className="text-sm text-slate-400">
                    {authMode === 'login'
                      ? 'Authenticate with credentials, then complete Step 2 verification.'
                      : 'Register your workspace account and configure 2-Step Verification.'}
                  </p>
                </div>
              </div>

              {/* Segmented Login / Sign Up Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-slate-800">
                <button
                  type="button"
                  onClick={() => openAuthPanel('login')}
                  className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    authMode === 'login'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => openAuthPanel('signup')}
                  className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    authMode === 'signup'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              {displayedAuthError && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-200 leading-relaxed">
                  {displayedAuthError}
                </div>
              )}

              <form onSubmit={handleCredentialsSubmit} className="space-y-4">
                {authMode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Full Name / Operator Handle
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="w-full min-h-[44px] px-4 rounded-xl bg-slate-950/80 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    maxLength={160}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-950/80 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-300">Password</label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void sendPasswordReset(emailInput)}
                        className="text-xs text-cyan-300 hover:text-cyan-200 transition-colors"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      minLength={authMode === 'signup' ? 8 : 1}
                      maxLength={128}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder={authMode === 'signup' ? 'At least 8 characters' : 'Enter password'}
                      className="w-full min-h-[44px] pl-4 pr-11 rounded-xl bg-slate-950/80 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {authMode === 'signup' && passwordInput.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((level) => (
                          <div
                            key={level}
                            className={`h-1 rounded-full transition-colors ${
                              strength.score >= level
                                ? strength.score >= 3
                                  ? 'bg-emerald-400'
                                  : 'bg-amber-400'
                                : 'bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-xs text-slate-400">
                        Strength: <span className="text-slate-200">{strength.label}</span>
                      </p>
                    </div>
                  )}
                </div>

                {authMode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      maxLength={128}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full min-h-[44px] px-4 rounded-xl bg-slate-950/80 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
                >
                  {authBusy
                    ? 'Authenticating...'
                    : authMode === 'signup'
                      ? 'Create Account & Continue'
                      : 'Sign In · Continue to Step 2'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="relative py-1 flex items-center">
                <div className="flex-1 border-t border-slate-800" />
                <span className="px-3 text-xs text-slate-500">or</span>
                <div className="flex-1 border-t border-slate-800" />
              </div>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-700 bg-slate-900/70 text-white font-medium text-sm hover:border-cyan-400/60 disabled:opacity-60 transition-all flex items-center justify-center gap-2.5"
              >
                <ShieldCheck className="w-4 h-4 text-cyan-300" />
                Continue with Google Account
              </button>

              <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 leading-relaxed">
                Every account supports RFC 6238 Authenticator App 2-Step Verification and single-use recovery backup codes.
              </div>
            </motion.div>
          </section>
        ) : (
          <>
            <section
              id="architecture"
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
            >
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6 py-2">
                <p className="text-xs font-medium text-cyan-300 tracking-wide">
                  Personal Operating System · 2-Step Verification Protected
                </p>
                <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
                  Your Digital Command Center for Deep Execution
                </h1>
                <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                  Unify projects, tasks, measurable goals, daily habits, deep focus sessions, and live Gemini AI assistance inside one cohesive glassmorphic workspace protected by 2-Step Verification.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => openAuthPanel('signup')}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 transition-all flex items-center gap-2.5 whitespace-nowrap shrink-0"
                  >
                    Create Account
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthPanel('login')}
                    className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-700 bg-slate-900/60 text-slate-200 hover:border-cyan-400/50 hover:text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void signInWithGoogle()}
                    className="min-h-[48px] px-4 py-3 text-slate-300 hover:text-cyan-300 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    {authBusy ? 'Connecting...' : 'Google Quick Login'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative h-full min-h-[280px] sm:min-h-[360px] rounded-3xl overflow-hidden border border-slate-800/90 bg-slate-950">
                  <img
                    src="/src/assets/images/nexora_hero_backdrop_1796452712406.jpg"
                    alt="NEXORA futuristic command center workspace"
                    referrerPolicy="no-referrer"
                    className="w-full h-full lg:h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#05070E] via-[#05070E]/30 to-transparent" />
                  <div className="absolute bottom-5 left-5 right-5 nexora-glass rounded-2xl p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-cyan-300 font-medium">Real-Time Cloud Sync · 2SV Ready</p>
                      <p className="text-sm font-semibold text-white">
                        Projects, Focus Sessions, Analytics & AI Memory
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                      9 Modules
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section id="modules" className="space-y-6">
              <div className="max-w-2xl space-y-2">
                <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                  Integrated Command Modules
                </h2>
                <p className="text-sm text-slate-400">
                  Every module reads and writes directly to your authenticated database collections.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {[
                  {
                    icon: Layers,
                    title: 'Projects & Tasks',
                    desc: 'Organize multi-step projects, assign priorities, filter queues, and track time estimates.',
                  },
                  {
                    icon: Bot,
                    title: 'Conversational AI Assistant',
                    desc: 'Streaming Gemini assistant grounded in your actual open tasks, projects, goals, and focus progress.',
                  },
                  {
                    icon: BarChart3,
                    title: 'Live Productivity Analytics',
                    desc: 'Interactive charts computed strictly from your completed tasks, habits, and logged focus blocks.',
                  },
                  {
                    icon: Clock,
                    title: 'Focus Mode & Timer',
                    desc: 'Configurable deep-work, sprint, and recovery timer that persists completed sessions to your timeline.',
                  },
                  {
                    icon: Sliders,
                    title: 'Customizable Widget Grid',
                    desc: 'Toggle, reorder, and personalize your command dashboard layout with saved cloud preferences.',
                  },
                  {
                    icon: ShieldCheck,
                    title: '2-Step Verification Security',
                    desc: 'Authenticator TOTP codes, single-use recovery backup codes, and user-scoped Firestore rules.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="nexora-glass rounded-2xl p-6 space-y-3 hover:border-cyan-400/30 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-400/20 flex items-center justify-center text-cyan-300">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="text-base font-semibold text-white">{item.title}</h3>
                      <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            <section
              id="intelligence"
              className="nexora-glass rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            >
              <div className="lg:col-span-7 space-y-4">
                <p className="text-xs font-medium text-purple-300">
                  Server-Side Gemini Streaming
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                  Context-Aware AI Briefings Without Guesswork
                </h2>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  NEXORA passes your real workspace snapshot—open tasks, active projects, habit streaks, and focus minutes—over verified requests to Gemini so your assistant provides concrete prioritization grounded in your stored data.
                </p>
              </div>
              <div id="security" className="lg:col-span-5 nexora-glass rounded-2xl p-5 space-y-3">
                <p className="text-sm font-semibold text-white">Verified Architecture</p>
                <ul className="space-y-2 text-xs text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Email/Password & Google OAuth authentication</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Authenticator TOTP + hashed recovery backup codes</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Per-user isolated Firestore collections</span>
                  </li>
                </ul>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
