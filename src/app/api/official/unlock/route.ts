import { NextResponse } from 'next/server';
import {
  isOfficialCodeConfigured,
  isOfficialSessionSecretConfigured,
  mintOfficialSessionCookie,
  OFFICIAL_COOKIE,
  verifyOfficialCodeEdge,
} from '@/lib/official-session';
import {
  clearOfficialUnlockAttemptsAsync,
  clientKeyFromRequest,
  takeOfficialUnlockAttemptAsync,
} from '@/lib/official-rate-limit';
import {
  elevateOfficialUid,
  getFirebaseAdminApp,
  verifyPasswordUserIdToken,
} from '@/lib/firebase-admin';
import { isAllowlistedOfficialEmail, officialAdminEmails } from '@/lib/official-admins';
import { withTimeout } from '@/lib/with-timeout';

const ELEVATE_MS = 8000;
const VERIFY_MS = 6000;

/** Best-effort identity from Firebase ID token payload (no crypto verify). */
function identityFromIdTokenPayload(
  idToken: string
): { uid: string; email?: string } | null {
  try {
    const part = idToken.split('.')[1];
    if (!part) return null;
    const json = Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString(
      'utf8'
    );
    const payload = JSON.parse(json) as {
      user_id?: string;
      sub?: string;
      email?: string;
      firebase?: { sign_in_provider?: string };
    };
    if (payload.firebase?.sign_in_provider === 'anonymous') return null;
    const uid = payload.user_id || payload.sub || null;
    if (!uid) return null;
    return { uid, email: payload.email };
  } catch {
    return null;
  }
}

function cookieSecure(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto') || '';
  if (proto.split(',')[0]?.trim() === 'https') return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

/**
 * Unlock official mode: OFFICIAL_CODE + signed-in account.
 * Elevate roles_officials when Admin/Firestore responds; always mint HMAC cookie
 * after code + allowlisted account so UI unlock does not 502 on slow Firestore.
 */
export async function POST(request: Request) {
  const clientKey = clientKeyFromRequest(request);
  const limit = await takeOfficialUnlockAttemptAsync(clientKey);
  if (!limit.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: `Trop d’essais. Réessayez dans ${limit.retryAfterSec}s.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  if (!isOfficialCodeConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Code officiel non configuré côté serveur (secret OFFICIAL_CODE).',
      },
      { status: 503 }
    );
  }

  if (!isOfficialSessionSecretConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Secret de session manquant (OFFICIAL_SESSION_SECRET) — distinct du code officiel.',
      },
      { status: 503 }
    );
  }

  if (!officialAdminEmails().length) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Liste des e-mails officiels vide (secret OFFICIAL_ADMIN_EMAILS).',
      },
      { status: 503 }
    );
  }

  let body: { code?: string; idToken?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Requête invalide.' }, { status: 400 });
  }

  if (!verifyOfficialCodeEdge(String(body.code || ''))) {
    return NextResponse.json({ ok: false, error: 'Code incorrect.' }, { status: 401 });
  }

  if (!body.idToken) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Connectez-vous d’abord avec un compte e-mail (Profil), puis validez le code.',
      },
      { status: 401 }
    );
  }

  const idToken = String(body.idToken);
  let uid: string | null = null;
  let elevated = false;
  let already = false;
  let warning: string | undefined;

  const adminReady = Boolean(getFirebaseAdminApp());
  if (adminReady) {
    try {
      const elev = await withTimeout(
        elevateOfficialUid(idToken),
        ELEVATE_MS,
        'elevate_official'
      );
      if (
        elev.error?.includes('pas autorisé') ||
        elev.error?.includes('OFFICIAL_ADMIN_EMAILS')
      ) {
        return NextResponse.json(
          { ok: false, error: elev.error || 'Compte non autorisé.' },
          { status: 403 }
        );
      }
      if (elev.uid) {
        uid = elev.uid;
        if (elev.ok) {
          elevated = true;
          already = elev.already || false;
        } else {
          warning =
            elev.error ||
            'Rôle Firestore non écrit — session cookie active (réessayez plus tard).';
        }
      } else {
        warning = elev.error || 'Élévation Firestore lente — session cookie active.';
      }
    } catch {
      warning = 'Élévation Firebase indisponible — session cookie active.';
    }
  }

  if (!uid) {
    // Prefer crypto-verified token; fall back to payload if Auth verify times out.
    try {
      const verified = await withTimeout(
        verifyPasswordUserIdToken(idToken),
        VERIFY_MS,
        'verify_id_token'
      );
      if (verified.ok && verified.uid) {
        if (!isAllowlistedOfficialEmail(verified.email)) {
          return NextResponse.json(
            {
              ok: false,
              error:
                'Ce compte n’est pas autorisé comme officiel. Ajoutez l’e-mail dans OFFICIAL_ADMIN_EMAILS.',
            },
            { status: 403 }
          );
        }
        uid = verified.uid;
      }
    } catch {
      /* fall through */
    }
  }

  if (!uid) {
    const identity = identityFromIdTokenPayload(idToken);
    if (!identity) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Impossible de lire le compte connecté — reconnectez-vous puis réessayez.',
        },
        { status: 401 }
      );
    }
    if (!isAllowlistedOfficialEmail(identity.email)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Ce compte n’est pas autorisé comme officiel. Ajoutez l’e-mail dans OFFICIAL_ADMIN_EMAILS.',
        },
        { status: 403 }
      );
    }
    uid = identity.uid;
    if (!warning) {
      warning =
        'Session officielle (code) — vérification jeton limitée; droits Firestore si le rôle existe déjà.';
    }
  }

  void clearOfficialUnlockAttemptsAsync(clientKey);

  const token = await mintOfficialSessionCookie(uid);
  const res = NextResponse.json({
    ok: true,
    elevated,
    already,
    uid,
    ...(warning ? { warning } : {}),
  });
  res.cookies.set(OFFICIAL_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(request),
    path: '/',
    maxAge: 12 * 60 * 60,
  });
  return res;
}
