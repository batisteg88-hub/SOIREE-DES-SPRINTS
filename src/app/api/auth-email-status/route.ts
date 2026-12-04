import { NextResponse } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';
import {
  clientKeyFromRequest,
  takeAuthEmailStatusAttemptAsync,
} from '@/lib/official-rate-limit';

type Body = { email?: string };

/**
 * Rate-limited email existence check for login UX.
 * Distinguishes unknown email vs wrong password when Firebase returns
 * auth/invalid-credential for both (enumeration protection).
 * Does not return profile PII — only exists + password-provider flag.
 */
export async function POST(request: Request) {
  const ipKey = clientKeyFromRequest(request);
  const limited = await takeAuthEmailStatusAttemptAsync(ipKey);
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
    return NextResponse.json({ ok: false, error: 'Requête invalide.' }, { status: 400 });
  }

  const email = (body.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return NextResponse.json({ ok: false, error: 'E-mail invalide.' }, { status: 400 });
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return NextResponse.json(
      { ok: false, error: 'Service indisponible.' },
      { status: 503 }
    );
  }

  try {
    const user = await getAuth(adminApp).getUserByEmail(email);
    const providers = (user.providerData || []).map((p) => p.providerId);
    const hasPassword = providers.includes('password');
    return NextResponse.json({
      ok: true,
      exists: true,
      hasPassword,
    });
  } catch (e) {
    const code =
      typeof e === 'object' && e && 'code' in e
        ? String((e as { code?: string }).code || '')
        : '';
    if (code === 'auth/user-not-found') {
      return NextResponse.json({ ok: true, exists: false, hasPassword: false });
    }
    console.error('auth-email-status failed', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible de vérifier cet e-mail.' },
      { status: 500 }
    );
  }
}
