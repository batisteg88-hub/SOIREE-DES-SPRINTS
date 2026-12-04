import { NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp, verifyPasswordUserIdToken } from '@/lib/firebase-admin';
import {
  clientKeyFromRequest,
  takeProfileClaimStatusAttemptAsync,
} from '@/lib/official-rate-limit';
import { mintProfileClaimTicket } from '@/lib/profile-claim-ticket';
import { normalizeName } from '@/lib/utils';

const APP_ID = 'swim-meet-app';

type Body = {
  firstName?: string;
  lastName?: string;
  profileId?: string;
  /** Optional — when present, mint a short-lived claim ticket for this uid. */
  idToken?: string;
};

type SafeIdentity = {
  firstName?: string;
  lastName?: string;
  name?: string;
  team?: string;
  gender?: 'M' | 'F' | 'X';
  category?: string;
};

/**
 * Public claim-status lookup for inscription sync gate.
 * Returns claimed + safe identity fields only — never email, phone, or authUid.
 * Rate-limited to reduce name enumeration / Admin read abuse.
 * Authenticated callers receive a claimTicket for unclaimed profiles.
 */
export async function POST(request: Request) {
  const ipKey = clientKeyFromRequest(request);
  const limited = await takeProfileClaimStatusAttemptAsync(ipKey);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited', retryAfterSec: limited.retryAfterSec },
      {
        status: 429,
        headers: { 'Retry-After': String(limited.retryAfterSec) },
      }
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
  }

  const profileId =
    (body.profileId || '').trim() ||
    normalizeName(
      `${(body.lastName || '').trim().toUpperCase()} ${(body.firstName || '').trim()}`.trim()
    );

  if (!profileId) {
    return NextResponse.json({ ok: false, error: 'missing_name' }, { status: 400 });
  }

  let callerUid: string | null = null;
  let verifiedEmail = false;
  const idToken = (body.idToken || '').trim();
  if (idToken) {
    const verified = await verifyPasswordUserIdToken(idToken);
    if (verified.ok && verified.uid) {
      callerUid = verified.uid;
      verifiedEmail = verified.emailVerified === true;
    }
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    // Fail soft: client falls back to signup gate without leaking anything.
    return NextResponse.json({ ok: true, found: false, claimed: false, unavailable: true });
  }

  try {
    const snap = await getFirestore(adminApp)
      .doc(`artifacts/${APP_ID}/profiles/${profileId}`)
      .get();

    if (!snap.exists) {
      return NextResponse.json({ ok: true, found: false, claimed: false });
    }

    const data = snap.data() as
      | ({
          authUid?: string;
          authVerified?: boolean;
          email?: string;
          phone?: string;
        } & SafeIdentity)
      | undefined;

    const claimed = !!(data?.authUid || data?.authVerified);
    const gender = data?.gender === 'M' || data?.gender === 'F' ? data.gender : undefined;

    const identity: SafeIdentity = {
      firstName: data?.firstName,
      lastName: data?.lastName,
      name: data?.name,
      team: data?.team,
      ...(gender ? { gender } : {}),
      category: data?.category,
    };

    let claimTicket: string | undefined;
    // Tickets only for verified emails — same gate as POST /api/profile-claim.
    if (!claimed && callerUid && verifiedEmail) {
      claimTicket = mintProfileClaimTicket(callerUid, profileId) || undefined;
    }

    return NextResponse.json({
      ok: true,
      found: true,
      claimed,
      identity,
      ...(claimTicket ? { claimTicket } : {}),
    });
  } catch (e) {
    console.error('profile-claim-status failed', e);
    return NextResponse.json({ ok: true, found: false, claimed: false, unavailable: true });
  }
}
