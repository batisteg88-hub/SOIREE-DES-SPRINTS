import { NextResponse } from 'next/server';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import {
  getFirebaseAdminApp,
  requireVerifiedEmailForClaim,
  verifyPasswordUserIdToken,
} from '@/lib/firebase-admin';
import {
  clientKeyFromRequest,
  takeProfileClaimAttemptAsync,
} from '@/lib/official-rate-limit';
import { verifyProfileClaimTicket } from '@/lib/profile-claim-ticket';
import { normalizeName } from '@/lib/utils';

const APP_ID = 'swim-meet-app';

type Seed = {
  firstName?: string;
  lastName?: string;
  name?: string;
  team?: string;
  gender?: 'M' | 'F' | 'X';
  category?: string;
  bestTimes?: Record<string, string>;
};

type Body = {
  idToken?: string;
  profileId?: string;
  firstName?: string;
  lastName?: string;
  seed?: Seed;
  /**
   * Short-lived ticket from /api/profile-claim-status (authenticated lookup).
   * Required to attach an e-mail to an existing profile that has none yet.
   */
  claimTicket?: string;
};

function namesAlign(
  stored: { firstName?: string; lastName?: string; name?: string } | undefined,
  seed: Seed,
  profileId: string
): boolean {
  const seedFirst = (seed.firstName || '').trim();
  const seedLast = (seed.lastName || '').trim().toUpperCase();
  if (!seedFirst || !seedLast) return false;
  const seedNorm = normalizeName(`${seedLast} ${seedFirst}`);
  if (seedNorm !== profileId) return false;
  if (!stored) return true;
  const storedFirst = (stored.firstName || '').trim();
  const storedLast = (stored.lastName || '').trim();
  if (storedFirst && storedFirst.toLowerCase() !== seedFirst.toLowerCase()) return false;
  if (storedLast && storedLast.toUpperCase() !== seedLast) return false;
  if (stored.name && normalizeName(stored.name) !== profileId) return false;
  return true;
}

/**
 * Authenticated claim: attach password account to a profile.
 * Uses Admin SDK so clients never need arbitrary profile gets (PII).
 *
 * Product: a swimmer may claim an unclaimed profile that has no e-mail yet,
 * attaching their account e-mail. Authorization for that path requires a
 * short-lived claim ticket minted after an authenticated name lookup, plus
 * identity fields that match the stored profile — not a bare profileId POST.
 */
export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: 'Requête invalide.' }, { status: 400 });
  }

  const idToken = (body.idToken || '').trim();
  if (!idToken) {
    return NextResponse.json({ ok: false, error: 'Connectez-vous d’abord.' }, { status: 401 });
  }

  const verified = await verifyPasswordUserIdToken(idToken);
  if (!verified.ok || !verified.uid || !verified.email) {
    return NextResponse.json(
      { ok: false, error: verified.error || 'Session invalide.' },
      { status: 401 }
    );
  }
  const emailGate = requireVerifiedEmailForClaim(verified);
  if (!emailGate.ok) {
    return NextResponse.json({ ok: false, error: emailGate.error }, { status: 403 });
  }

  const authUid = verified.uid;
  const accountEmail = verified.email.trim().toLowerCase();

  const ipKey = clientKeyFromRequest(request);
  const limited = await takeProfileClaimAttemptAsync(ipKey, authUid);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: 'Trop de tentatives. Réessayez plus tard.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limited.retryAfterSec) },
      }
    );
  }

  const profileId =
    (body.profileId || '').trim() ||
    normalizeName(
      `${(body.lastName || body.seed?.lastName || '').trim().toUpperCase()} ${(
        body.firstName ||
        body.seed?.firstName ||
        ''
      ).trim()}`.trim()
    );

  if (!profileId) {
    return NextResponse.json({ ok: false, error: 'Profil introuvable.' }, { status: 400 });
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return NextResponse.json(
      { ok: false, error: 'Service indisponible. Réessayez plus tard.' },
      { status: 503 }
    );
  }

  const db = getFirestore(adminApp);
  const ref = db.doc(`artifacts/${APP_ID}/profiles/${profileId}`);
  const seed = body.seed || {};
  const claimTicket = (body.claimTicket || '').trim();

  try {
    const existingOwned = await db
      .collection(`artifacts/${APP_ID}/profiles`)
      .where('authUid', '==', authUid)
      .limit(2)
      .get();
    const other = existingOwned.docs.find((d) => d.id !== profileId);
    if (other) {
      return NextResponse.json(
        { ok: false, error: 'Ce compte est déjà lié à un autre profil.' },
        { status: 409 }
      );
    }

    // Atomic claim — first writer wins.
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);

      if (snap.exists) {
        const data = snap.data() as {
          authUid?: string;
          email?: string;
          gender?: string;
          firstName?: string;
          lastName?: string;
          name?: string;
        };

        if (data.authUid && data.authUid !== authUid) {
          return {
            ok: false as const,
            status: 409,
            error: 'Ce profil est déjà rattaché à un autre compte.',
          };
        }

        // Already owned by this uid — idempotent success (refresh email).
        if (data.authUid === authUid) {
          tx.set(
            ref,
            {
              email: accountEmail,
              authVerified: true,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          return { ok: true as const, profileId };
        }

        const profileEmail = (data.email || '').trim().toLowerCase();
        if (profileEmail && profileEmail !== accountEmail) {
          return {
            ok: false as const,
            status: 403,
            error:
              'L’e-mail du compte doit correspondre à celui de l’inscription pour rattacher ce profil.',
          };
        }

        // No-email (or empty) profile: attach caller e-mail — product intent.
        // Requires claim ticket + identity match so random POSTs cannot grab it.
        if (!profileEmail) {
          if (!verifyProfileClaimTicket(claimTicket, authUid, profileId)) {
            return {
              ok: false as const,
              status: 403,
              error:
                'Recherchez d’abord votre profil (prénom / nom) puis rattachez-le depuis l’écran affiché.',
            };
          }
          if (!namesAlign(data, seed, profileId)) {
            return {
              ok: false as const,
              status: 403,
              error: 'L’identité indiquée ne correspond pas à ce profil.',
            };
          }
        }

        tx.set(
          ref,
          {
            authUid,
            authProvider: 'email',
            authVerified: true,
            authLinkedAt: FieldValue.serverTimestamp(),
            email: accountEmail,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        return { ok: true as const, profileId };
      }

      // Create brand-new profile (first-time swimmer).
      if (!seed.firstName && !seed.lastName && !seed.name) {
        return { ok: false as const, status: 404, error: 'Profil introuvable.' };
      }

      const gender =
        seed.gender === 'M' || seed.gender === 'F' ? seed.gender : undefined;
      if (gender !== 'M' && gender !== 'F') {
        return {
          ok: false as const,
          status: 400,
          error: 'Indiquez le genre (M/F) pour créer votre profil.',
        };
      }

      if (!namesAlign(undefined, seed, profileId)) {
        return {
          ok: false as const,
          status: 400,
          error: 'Prénom / nom incohérents avec l’identifiant du profil.',
        };
      }

      tx.set(
        ref,
        {
          firstName: seed.firstName || '',
          lastName: seed.lastName || '',
          name:
            seed.name ||
            `${(seed.lastName || '').toUpperCase()} ${seed.firstName || ''}`.trim(),
          team: (seed.team || '').trim() || 'Indépendant',
          gender,
          category: (seed.category || '').trim() || 'Étudiant',
          ...(seed.bestTimes ? { bestTimes: seed.bestTimes } : {}),
          authUid,
          authProvider: 'email',
          authVerified: true,
          authLinkedAt: FieldValue.serverTimestamp(),
          email: accountEmail,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return { ok: true as const, profileId };
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({ ok: true, id: result.profileId, profileId: result.profileId });
  } catch (e) {
    console.error('profile-claim failed', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible de rattacher ce profil.' },
      { status: 500 }
    );
  }
}
