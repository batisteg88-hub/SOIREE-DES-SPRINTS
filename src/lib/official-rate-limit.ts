import { getFirebaseAdminApp } from '@/lib/firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import { withTimeout } from '@/lib/with-timeout';

/** Firestore rate-limit txs have been hanging on hosted runtimes — keep them short. */
const FIRESTORE_RATE_LIMIT_MS = 1500;

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

const WINDOW_MS = 30 * 60 * 1000;
const MAX_ATTEMPTS_PER_IP = 5;
const MAX_ATTEMPTS_GLOBAL = 40;
const GLOBAL_KEY = '__global_official_unlock__';

export function clientKeyFromRequest(request: Request): string {
  const xf = request.headers.get('x-forwarded-for');
  if (xf) return xf.split(',')[0]?.trim() || 'unknown';
  return request.headers.get('x-real-ip') || 'unknown';
}

function takeMemory(key: string, max: number): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const cur = buckets.get(key);
  if (!cur || now >= cur.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true };
  }
  if (cur.count >= max) {
    return { ok: false, retryAfterSec: Math.ceil((cur.resetAt - now) / 1000) };
  }
  cur.count += 1;
  buckets.set(key, cur);
  return { ok: true };
}

/** In-memory fallback (stricter). Prefer takeOfficialUnlockAttemptAsync. */
export function takeOfficialUnlockAttempt(
  key: string
): { ok: true } | { ok: false; retryAfterSec: number } {
  const global = takeMemory(GLOBAL_KEY, MAX_ATTEMPTS_GLOBAL);
  if (!global.ok) return global;
  return takeMemory(key, MAX_ATTEMPTS_PER_IP);
}

export function clearOfficialUnlockAttempts(key: string) {
  buckets.delete(key);
}

async function takeFirestoreBucket(
  docId: string,
  max: number
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) return takeMemory(docId, max);

  const ref = getFirestore(adminApp).doc(`rate_limits/${docId}`);
  const now = Date.now();

  try {
    return await withTimeout(
      getFirestore(adminApp).runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists
          ? (snap.data() as { count?: number; resetAt?: number })
          : null;
        const resetAt = data?.resetAt || 0;
        const count = data?.count || 0;

        if (!data || now >= resetAt) {
          tx.set(ref, { count: 1, resetAt: now + WINDOW_MS, updatedAt: now });
          return { ok: true as const };
        }
        if (count >= max) {
          return {
            ok: false as const,
            retryAfterSec: Math.ceil((resetAt - now) / 1000),
          };
        }
        tx.set(
          ref,
          { count: count + 1, resetAt, updatedAt: now },
          { merge: true }
        );
        return { ok: true as const };
      }),
      FIRESTORE_RATE_LIMIT_MS,
      'rate_limit_tx'
    );
  } catch (e) {
    console.error('rate_limits transaction failed', e);
    return takeMemory(docId, max);
  }
}

/**
 * Unlock rate limit: memory first so OFFICIAL_CODE unlock never 502s when
 * Firestore transactions hang. Best-effort mirror to Firestore with a short timeout.
 */
export async function takeOfficialUnlockAttemptAsync(
  key: string
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const memory = takeOfficialUnlockAttempt(key);
  if (!memory.ok) return memory;

  // Fire-and-forget distributed mirror — never block unlock on Firestore.
  void withTimeout(
    (async () => {
      await takeFirestoreBucket(`unlock_${GLOBAL_KEY}`, MAX_ATTEMPTS_GLOBAL);
      await takeFirestoreBucket(
        `unlock_ip_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        MAX_ATTEMPTS_PER_IP
      );
    })(),
    FIRESTORE_RATE_LIMIT_MS,
    'unlock_rate_limit_mirror'
  ).catch(() => undefined);

  return { ok: true };
}

const CLAIM_STATUS_WINDOW_MS = 15 * 60 * 1000;
const CLAIM_STATUS_MAX_PER_IP = 40;
const CLAIM_STATUS_MAX_GLOBAL = 400;
const CLAIM_STATUS_GLOBAL_KEY = '__global_profile_claim_status__';

function takeMemoryWindow(
  key: string,
  max: number,
  windowMs: number
): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const cur = buckets.get(key);
  if (!cur || now >= cur.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (cur.count >= max) {
    return { ok: false, retryAfterSec: Math.ceil((cur.resetAt - now) / 1000) };
  }
  cur.count += 1;
  buckets.set(key, cur);
  return { ok: true };
}

async function takeFirestoreBucketWindow(
  docId: string,
  max: number,
  windowMs: number
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) return takeMemoryWindow(docId, max, windowMs);

  const ref = getFirestore(adminApp).doc(`rate_limits/${docId}`);
  const now = Date.now();

  try {
    return await withTimeout(
      getFirestore(adminApp).runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists
          ? (snap.data() as { count?: number; resetAt?: number })
          : null;
        const resetAt = data?.resetAt || 0;
        const count = data?.count || 0;

        if (!data || now >= resetAt) {
          tx.set(ref, { count: 1, resetAt: now + windowMs, updatedAt: now });
          return { ok: true as const };
        }
        if (count >= max) {
          return {
            ok: false as const,
            retryAfterSec: Math.ceil((resetAt - now) / 1000),
          };
        }
        tx.set(
          ref,
          { count: count + 1, resetAt, updatedAt: now },
          { merge: true }
        );
        return { ok: true as const };
      }),
      FIRESTORE_RATE_LIMIT_MS,
      'rate_limit_window_tx'
    );
  } catch (e) {
    console.error('rate_limits claim-status transaction failed', e);
    return takeMemoryWindow(docId, max, windowMs);
  }
}

/** Rate limit for public profile claim-status lookups (enumeration guard). */
export async function takeProfileClaimStatusAttemptAsync(
  key: string
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const global = await takeFirestoreBucketWindow(
    `claimstatus_${CLAIM_STATUS_GLOBAL_KEY}`,
    CLAIM_STATUS_MAX_GLOBAL,
    CLAIM_STATUS_WINDOW_MS
  );
  if (!global.ok) return global;
  return takeFirestoreBucketWindow(
    `claimstatus_ip_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    CLAIM_STATUS_MAX_PER_IP,
    CLAIM_STATUS_WINDOW_MS
  );
}

const PROFILE_CLAIM_WINDOW_MS = 30 * 60 * 1000;
const PROFILE_CLAIM_MAX_PER_IP = 12;
const PROFILE_CLAIM_MAX_PER_UID = 8;
const PROFILE_CLAIM_MAX_GLOBAL = 80;
const PROFILE_CLAIM_GLOBAL_KEY = '__global_profile_claim__';

/** Rate limit for authenticated profile-claim writes. */
export async function takeProfileClaimAttemptAsync(
  ipKey: string,
  uid: string
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const global = await takeFirestoreBucketWindow(
    `claim_${PROFILE_CLAIM_GLOBAL_KEY}`,
    PROFILE_CLAIM_MAX_GLOBAL,
    PROFILE_CLAIM_WINDOW_MS
  );
  if (!global.ok) return global;
  const ip = await takeFirestoreBucketWindow(
    `claim_ip_${ipKey.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    PROFILE_CLAIM_MAX_PER_IP,
    PROFILE_CLAIM_WINDOW_MS
  );
  if (!ip.ok) return ip;
  return takeFirestoreBucketWindow(
    `claim_uid_${uid.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    PROFILE_CLAIM_MAX_PER_UID,
    PROFILE_CLAIM_WINDOW_MS
  );
}

const AUTH_EMAIL_STATUS_WINDOW_MS = 30 * 60 * 1000;
const AUTH_EMAIL_STATUS_MAX_PER_IP = 20;
const AUTH_EMAIL_STATUS_MAX_GLOBAL = 120;
const AUTH_EMAIL_STATUS_GLOBAL_KEY = '__global_auth_email_status__';

/** Rate limit for login UX email-existence checks (enumeration guard). */
export async function takeAuthEmailStatusAttemptAsync(
  key: string
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const global = await takeFirestoreBucketWindow(
    `authemail_${AUTH_EMAIL_STATUS_GLOBAL_KEY}`,
    AUTH_EMAIL_STATUS_MAX_GLOBAL,
    AUTH_EMAIL_STATUS_WINDOW_MS
  );
  if (!global.ok) return global;
  return takeFirestoreBucketWindow(
    `authemail_ip_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    AUTH_EMAIL_STATUS_MAX_PER_IP,
    AUTH_EMAIL_STATUS_WINDOW_MS
  );
}

const SITE_FEEDBACK_WINDOW_MS = 60 * 60 * 1000;
const SITE_FEEDBACK_MAX_PER_IP = 8;
const SITE_FEEDBACK_MAX_GLOBAL = 200;
const SITE_FEEDBACK_GLOBAL_KEY = '__global_site_feedback__';

/** Rate limit for public site-feedback submissions. */
export async function takeSiteFeedbackAttemptAsync(
  key: string
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const global = await takeFirestoreBucketWindow(
    `sitefb_${SITE_FEEDBACK_GLOBAL_KEY}`,
    SITE_FEEDBACK_MAX_GLOBAL,
    SITE_FEEDBACK_WINDOW_MS
  );
  if (!global.ok) return global;
  return takeFirestoreBucketWindow(
    `sitefb_ip_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    SITE_FEEDBACK_MAX_PER_IP,
    SITE_FEEDBACK_WINDOW_MS
  );
}

const CHRONO_WINDOW_MS = 30 * 60 * 1000;
const CHRONO_MAX_PER_IP = 40;
const CHRONO_MAX_GLOBAL = 400;
const CHRONO_GLOBAL_KEY = '__global_chrono__';

/** Rate limit for chrono claim/stop (lane QR flows). */
export async function takeChronoAttemptAsync(
  key: string
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const global = await takeFirestoreBucketWindow(
    `chrono_${CHRONO_GLOBAL_KEY}`,
    CHRONO_MAX_GLOBAL,
    CHRONO_WINDOW_MS
  );
  if (!global.ok) return global;
  return takeFirestoreBucketWindow(
    `chrono_ip_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    CHRONO_MAX_PER_IP,
    CHRONO_WINDOW_MS
  );
}

export async function clearOfficialUnlockAttemptsAsync(key: string) {
  clearOfficialUnlockAttempts(key);
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) return;
  const safe = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  // Best-effort — must not hang unlock success path.
  void withTimeout(
    getFirestore(adminApp)
      .doc(`rate_limits/unlock_ip_${safe}`)
      .delete()
      .then(() => undefined),
    FIRESTORE_RATE_LIMIT_MS,
    'clear_unlock_rate_limit'
  ).catch(() => undefined);
}
