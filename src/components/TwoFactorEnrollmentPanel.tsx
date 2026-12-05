import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { saveTwoFactorConfig } from '../lib/nexoraDb';
import { OtpCodeInput } from './OtpCodeInput';

interface TwoFactorSetupResponse {
  setupToken: string;
  manualKey: string;
  qrDataUrl: string;
  issuer: string;
  accountLabel: string;
  persistentKeyConfigured: boolean;
}

interface TwoFactorEnableResponse {
  enabled: boolean;
  method: 'totp';
  sealedSecret: string;
  recoveryCodes: string[];
  recoveryCodeHashes: string[];
  enrolledAt: string;
  lastVerifiedAt: string;
  twoFactorSessionToken: string;
}

interface TwoFactorEnrollmentPanelProps {
  uid: string;
  configExistsAlready: boolean;
  onCompleted: (sessionToken: string) => void;
  onCancel?: () => void;
  cancelLabel?: string;
}

export function TwoFactorEnrollmentPanel({
  uid,
  configExistsAlready,
  onCompleted,
  onCancel,
  cancelLabel = 'Skip for now',
}: TwoFactorEnrollmentPanelProps) {
  const [loadingSetup, setLoadingSetup] = useState(true);
  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [pendingSessionToken, setPendingSessionToken] = useState<string>('');
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const initSetup = useCallback(async () => {
    setLoadingSetup(true);
    setSetupError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setSetupError('Please sign in again before configuring 2-Step Verification.');
        return;
      }
      const token = await currentUser.getIdToken();
      const resp = await fetch('/api/auth/2fa/setup', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      const payload = (await resp.json()) as Partial<TwoFactorSetupResponse> & { error?: string };
      if (!resp.ok || !payload.setupToken || !payload.manualKey || !payload.qrDataUrl) {
        setSetupError(payload.error || 'Could not initialize 2-Step Verification setup.');
        return;
      }
      setSetupData(payload as TwoFactorSetupResponse);
      setCode('');
    } catch {
      setSetupError('Network error while generating authenticator setup key.');
    } finally {
      setLoadingSetup(false);
    }
  }, []);

  useEffect(() => {
    void initSetup();
  }, [initSetup]);

  const handleCopyManualKey = async () => {
    if (!setupData?.manualKey) return;
    try {
      await navigator.clipboard.writeText(setupData.manualKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      setSetupError('Clipboard access failed. Copy the setup key manually.');
    }
  };

  const handleVerifyAndEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData || code.length !== 6) return;
    setSubmitting(true);
    setSetupError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setSetupError('Authentication session expired. Sign in again.');
        return;
      }
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/auth/2fa/enable', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          setupToken: setupData.setupToken,
          code,
        }),
      });
      const payload = (await resp.json()) as Partial<TwoFactorEnableResponse> & { error?: string };
      if (!resp.ok || !payload.sealedSecret || !payload.twoFactorSessionToken) {
        setSetupError(payload.error || 'Verification failed. Check your 6-digit code.');
        return;
      }

      await saveTwoFactorConfig(
        uid,
        {
          enabled: true,
          method: 'totp',
          sealedSecret: payload.sealedSecret,
          recoveryCodeHashes: payload.recoveryCodeHashes || [],
          enrolledAt: payload.enrolledAt || new Date().toISOString(),
          lastVerifiedAt: payload.lastVerifiedAt || new Date().toISOString(),
        },
        configExistsAlready,
        'Enabled 2-Step Verification (Authenticator App)'
      );

      setRecoveryCodes(payload.recoveryCodes || []);
      setPendingSessionToken(payload.twoFactorSessionToken);
    } catch {
      setSetupError('Unable to enable 2-Step Verification right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      setCopiedRecovery(true);
      window.setTimeout(() => setCopiedRecovery(false), 2000);
    } catch {
      setSetupError('Clipboard access unavailable. Download the backup file instead.');
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!recoveryCodes) return;
    const text = [
      'NEXORA Command Center — 2-Step Verification Recovery Codes',
      `Account: ${setupData?.accountLabel || uid}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Store these single-use backup codes safely offline.',
      'Each code can be used once if you lose access to your authenticator app:',
      '',
      ...recoveryCodes,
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

  if (recoveryCodes) {
    return (
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-white">Save Your Recovery Backup Codes</h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-1">
              2-Step Verification is active. Store these 8 single-use codes somewhere safe in case you ever lose your authenticator device. They will not be shown again.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 p-4 rounded-2xl bg-slate-950/75 border border-slate-800 font-mono tabular-nums text-sm text-cyan-200">
          {recoveryCodes.map((rc) => (
            <div
              key={rc}
              className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800/90 text-center tracking-wider"
            >
              {rc}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleCopyRecoveryCodes()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 hover:border-cyan-400/50 text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {copiedRecovery ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copiedRecovery ? 'Copied' : 'Copy Codes'}
          </button>

          <button
            type="button"
            onClick={handleDownloadRecoveryCodes}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 hover:border-cyan-400/50 text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download .txt
          </button>

          <button
            type="button"
            onClick={() => onCompleted(pendingSessionToken)}
            className="ml-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 transition-all whitespace-nowrap shrink-0"
          >
            I Saved My Codes · Continue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-white">
              Link an Authenticator App
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 leading-relaxed">
              Scan the QR code with Google Authenticator, Authy, 1Password, or Apple Passwords, then enter the 6-digit code below.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loadingSetup}
          onClick={() => void initSetup()}
          title="Generate a fresh QR code"
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-800 text-xs text-slate-400 hover:text-white hover:border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingSetup ? 'animate-spin' : ''}`} />
          New Key
        </button>
      </div>

      {setupError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-200">
          {setupError}
        </div>
      )}

      {loadingSetup ? (
        <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-400 text-sm">
          <div className="w-8 h-8 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin" />
          Generating encrypted authenticator secret...
        </div>
      ) : setupData ? (
        <form onSubmit={handleVerifyAndEnable} className="space-y-5">
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-950/70 border border-slate-800/90">
            <div className="w-40 h-40 rounded-xl bg-white p-2 flex items-center justify-center shrink-0">
              {setupData.qrDataUrl ? (
                <img
                  src={setupData.qrDataUrl}
                  alt="NEXORA 2-Step Verification QR code"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <KeyRound className="w-10 h-10 text-slate-700" />
              )}
            </div>

            <div className="flex-1 w-full min-w-0 space-y-3">
              <div>
                <p className="text-xs font-medium text-slate-400">Account</p>
                <p className="text-sm font-medium text-white truncate">{setupData.accountLabel}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-400 mb-1">Manual Setup Key (Base32)</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs text-cyan-200 break-all select-all">
                    {setupData.manualKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyManualKey()}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs text-slate-200 hover:border-cyan-400/50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              {!setupData.persistentKeyConfigured && (
                <p className="text-xs text-amber-300/90 leading-relaxed">
                  Tip: Set <code className="font-mono">TWO_FACTOR_ENCRYPTION_KEY</code> in Settings &gt; Secrets so TOTP secrets persist across server restarts. Keep your recovery codes saved.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs sm:text-sm font-medium text-slate-200">
              Enter 6-digit code from your authenticator app
            </label>
            <OtpCodeInput
              value={code}
              onChange={setCode}
              disabled={submitting}
              ariaLabel="6-digit authenticator confirmation code"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {cancelLabel}
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={submitting || code.length !== 6}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
            >
              {submitting ? 'Activating 2-Step Verification...' : 'Verify & Enable 2-Step Verification'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
