import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  OFFICIAL_COOKIE,
  parseOfficialSessionCookie,
} from '@/lib/official-session';
import { getFirebaseAdminApp, isUidOfficial } from '@/lib/firebase-admin';
import { withTimeout } from '@/lib/with-timeout';

/**
 * Official session status.
 * Valid HMAC cookie unlocks the UI. Live roles_officials is checked when Admin
 * responds quickly; a slow/broken Admin must not wipe an unlocked session.
 */
export async function GET() {
  const jar = await cookies();
  const value = jar.get(OFFICIAL_COOKIE)?.value;
  const session = await parseOfficialSessionCookie(value);
  if (!session) {
    return NextResponse.json({ official: false });
  }

  if (!getFirebaseAdminApp()) {
    // Cookie is still the unlock gate when Admin is absent (local / degraded).
    return NextResponse.json({
      official: true,
      uid: session.uid,
      role: 'cookie_only',
    });
  }

  try {
    const roleOk = await withTimeout(
      isUidOfficial(session.uid),
      4000,
      'status_role_check'
    );
    return NextResponse.json({
      official: true,
      uid: session.uid,
      role: roleOk ? 'elevated' : 'cookie_pending_role',
    });
  } catch {
    return NextResponse.json({
      official: true,
      uid: session.uid,
      role: 'cookie_degraded',
    });
  }
}
