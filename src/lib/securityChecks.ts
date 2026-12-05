import {
  APP_BUILD_VERSION,
  OtaSecurityRuleItem,
  SecurityCategory,
} from '../types/nexora';

export interface RuntimeProbeResult {
  id: string;
  label: string;
  category: SecurityCategory;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface ClientRuntimeSnapshot {
  deviceFingerprint: string;
  platform: 'web' | 'android' | 'ios';
  platformLabel: string;
  appVersion: string;
  secureContext: boolean;
  nativeFetchIntact: boolean;
  nativeCryptoIntact: boolean;
  nativeDateIntact: boolean;
  webdriverDetected: boolean;
  probes: RuntimeProbeResult[];
}

export interface ServerAttestationResponse {
  verdict: 'trusted' | 'review' | 'blocked';
  riskScore: number;
  sessionDriftDetected: boolean;
  violatedRules: Array<{
    id: string;
    name: string;
    ruleType: string;
    action: 'monitor' | 'challenge' | 'block';
    reason: string;
  }>;
  receipt: {
    nonce: string;
    issuedAt: string;
    deviceFingerprint: string;
    appVersion: string;
    signaturePrefix: string;
  };
}

function isNativeFunction(fn: unknown): boolean {
  if (typeof fn !== 'function') return false;
  try {
    const src = Function.prototype.toString.call(fn);
    return src.includes('[native code]');
  } catch {
    return false;
  }
}

export function detectRuntimePlatform(): {
  platform: 'web' | 'android' | 'ios';
  label: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/android/i.test(ua)) {
    return { platform: 'android', label: 'Android Web Runtime' };
  }
  if (/iphone|ipad|ipod/i.test(ua)) {
    return { platform: 'ios', label: 'iOS Safari Runtime' };
  }
  const desktopHint =
    /mac/i.test(ua)
      ? 'macOS Browser'
      : /win/i.test(ua)
        ? 'Windows Browser'
        : /linux/i.test(ua)
          ? 'Linux Browser'
          : 'Web Browser';
  return { platform: 'web', label: desktopHint };
}

export async function computeDeviceFingerprint(): Promise<string> {
  const traits = [
    typeof navigator !== 'undefined' ? navigator.userAgent : '',
    typeof navigator !== 'undefined' ? navigator.language : '',
    typeof navigator !== 'undefined' ? String(navigator.hardwareConcurrency || 0) : '0',
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || '' : '',
    typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height}` : '',
  ].join('|');

  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(traits);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32);
    } catch {
      // Fallback below when subtle crypto is unavailable in restricted contexts
    }
  }

  let hash = 2166136261;
  for (let i = 0; i < traits.length; i += 1) {
    hash ^= traits.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fb${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function runClientIntegrityChecks(): Promise<ClientRuntimeSnapshot> {
  const deviceFingerprint = await computeDeviceFingerprint();
  const { platform, label: platformLabel } = detectRuntimePlatform();

  const secureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
  const nativeFetchIntact =
    typeof window !== 'undefined' ? isNativeFunction(window.fetch) : false;
  const nativeCryptoIntact =
    typeof window !== 'undefined' &&
    Boolean(window.crypto?.subtle) &&
    isNativeFunction(window.crypto.subtle.digest);
  const nativeDateIntact = isNativeFunction(Date.now);
  const webdriverDetected =
    typeof navigator !== 'undefined'
      ? Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver)
      : false;

  const unexpectedScripts =
    typeof document !== 'undefined'
      ? Array.from(document.scripts).filter((s) => {
          if (!s.src) return false;
          try {
            const url = new URL(s.src, window.location.origin);
            return (
              url.origin !== window.location.origin &&
              !url.hostname.endsWith('.googleapis.com') &&
              !url.hostname.endsWith('.gstatic.com')
            );
          } catch {
            return true;
          }
        }).length
      : 0;

  const probes: RuntimeProbeResult[] = [
    {
      id: 'probe-secure-context',
      label: 'Transport & Secure Context',
      category: 'integrity',
      status: secureContext ? 'pass' : 'fail',
      detail: secureContext
        ? `Verified HTTPS / secure execution context (${window.location.origin}).`
        : 'Running outside a secure HTTPS origin; WebCrypto guarantees are degraded.',
    },
    {
      id: 'probe-fetch-hook',
      label: 'Network Fetch Prototype Guard',
      category: 'hooking',
      status: nativeFetchIntact ? 'pass' : 'warn',
      detail: nativeFetchIntact
        ? 'window.fetch matches native browser implementation (no JS proxy hook detected).'
        : 'window.fetch prototype appears wrapped or intercepted by a non-native script.',
    },
    {
      id: 'probe-crypto-tamper',
      label: 'WebCrypto Digest Integrity',
      category: 'tampering',
      status: nativeCryptoIntact ? 'pass' : 'fail',
      detail: nativeCryptoIntact
        ? 'crypto.subtle.digest verified intact for device attestation hashing.'
        : 'crypto.subtle.digest unavailable or modified from native code.',
    },
    {
      id: 'probe-clock-hook',
      label: 'Monotonic Clock Guard',
      category: 'hooking',
      status: nativeDateIntact ? 'pass' : 'warn',
      detail: nativeDateIntact
        ? 'Date.now matches native implementation for token expiry enforcement.'
        : 'Date.now prototype appears modified; clock-skew tampering possible.',
    },
    {
      id: 'probe-webdriver',
      label: 'Automation & Emulation Check',
      category: 'session_fraud',
      status: webdriverDetected ? 'warn' : 'pass',
      detail: webdriverDetected
        ? 'navigator.webdriver flag is active (automated/headless session detected).'
        : 'No headless automation or WebDriver harness detected on client navigator.',
    },
    {
      id: 'probe-dom-scripts',
      label: 'Runtime Script Origin Integrity',
      category: 'tampering',
      status: unexpectedScripts === 0 ? 'pass' : 'warn',
      detail:
        unexpectedScripts === 0
          ? 'All loaded script bundles originate from trusted application or Google hosts.'
          : `${unexpectedScripts} script tag(s) loaded from unverified external origins.`,
    },
  ];

  return {
    deviceFingerprint,
    platform,
    platformLabel,
    appVersion: APP_BUILD_VERSION,
    secureContext,
    nativeFetchIntact,
    nativeCryptoIntact,
    nativeDateIntact,
    webdriverDetected,
    probes,
  };
}

export async function verifySessionWithServer(
  idToken: string,
  snapshot: ClientRuntimeSnapshot,
  activeOtaRules: OtaSecurityRuleItem[]
): Promise<ServerAttestationResponse> {
  const response = await fetch('/api/security/verify-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      deviceFingerprint: snapshot.deviceFingerprint,
      platform: snapshot.platform,
      appVersion: snapshot.appVersion,
      secureContext: snapshot.secureContext,
      nativeFetchIntact: snapshot.nativeFetchIntact,
      nativeCryptoIntact: snapshot.nativeCryptoIntact,
      nativeDateIntact: snapshot.nativeDateIntact,
      webdriverDetected: snapshot.webdriverDetected,
      activeOtaRules: activeOtaRules.slice(0, 25).map((r) => ({
        id: r.id,
        name: r.name,
        targetPlatform: r.targetPlatform,
        ruleType: r.ruleType,
        minVersion: r.minVersion,
        action: r.action,
        enabled: r.enabled,
      })),
    }),
  });

  if (!response.ok) {
    const errJson = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `Attestation check failed (${response.status})`);
  }

  return (await response.json()) as ServerAttestationResponse;
}
