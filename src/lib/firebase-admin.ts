import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  isAllowlistedOfficialEmail,
  officialAdminEmails,
} from '@/lib/official-admins';

let app: App | null = null;

export function getFirebaseAdminApp(): App | null {
  if (app) return app;
  if (getApps().length) {
    app = getApps()[0]!;
    return app;
  }

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as {
      project_id?: string;
      client_email?: string;
      private_key?: string;
    };
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      return null;
    }
    app = initializeApp({
      credential: cert({
        projectId: parsed.project_id,
        clientEmail: parsed.client_email,
        privateKey: parsed.private_key.replace(/\\n/g, '\n'),
      }),
    });
    return app;
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT_JSON invalid', e);
    return null;
  }
}

async function stampOfficialRole(
  db: Firestore,
  authUid: string,
  extra: Record<string, unknown>
): Promise<void> {
  await db.doc(`roles_officials/${authUid}`).set(
    {
      uid: authUid,
      elevatedAt: new Date().toISOString(),
      ...extra,
    },
    { merge: true }
  );
  await db.doc(`roles_members/${authUid}`).set(
    {
      uid: authUid,
      elevatedAt: new Date().toISOString(),
      ...extra,
    },
    { merge: true }
  );
}

export async function isUidOfficial(uid: string): Promise<boolean> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp || !uid) return false;
  try {
    const snap = await getFirestore(adminApp).doc(`roles_officials/${uid}`).get();
    return snap.exists;
  } catch {
    return false;
  }
}

/**
 * Cryptographically verify Firebase ID token (Admin SDK).
 * Never trust a base64-decoded JWT payload alone.
 */
export async function verifyPasswordUserIdToken(idToken: string): Promise<{
  ok: boolean;
  uid?: string;
  email?: string;
  /** Firebase Auth `email_verified` claim (false when missing). */
  emailVerified?: boolean;
  error?: string;
}> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return {
      ok: false,
      error: 'Service account Firebase manquant (FIREBASE_SERVICE_ACCOUNT_JSON).',
    };
  }
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    if (decoded.firebase?.sign_in_provider === 'anonymous') {
      return { ok: false, error: 'Compte e-mail requis (pas anonyme).' };
    }
    if (!decoded.uid) {
      return { ok: false, error: 'Jeton Firebase invalide.' };
    }
    return {
      ok: true,
      uid: decoded.uid,
      email: decoded.email || undefined,
      emailVerified: decoded.email_verified === true,
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: 'Jeton Firebase invalide.' };
  }
}

/** Profile claim / attach only — officials unlock stays unchanged. */
export function requireVerifiedEmailForClaim(verified: {
  ok: boolean;
  emailVerified?: boolean;
  error?: string;
}): { ok: true } | { ok: false; error: string } {
  if (!verified.ok) {
    return { ok: false, error: verified.error || 'Session invalide.' };
  }
  if (verified.emailVerified !== true) {
    return {
      ok: false,
      error:
        'Vérifiez votre e-mail (lien reçu à l’inscription) avant de rattacher un profil nageur.',
    };
  }
  return { ok: true };
}

/**
 * Stamp roles_officials for a verified uid.
 * OFFICIAL_ADMIN_EMAILS must be non-empty; only those emails may elevate or unlock.
 */
export async function elevateOfficialUid(
  idToken: string,
  meta?: { source?: string }
): Promise<{
  ok: boolean;
  uid?: string;
  error?: string;
  already?: boolean;
}> {
  const verified = await verifyPasswordUserIdToken(idToken);
  if (!verified.ok || !verified.uid) {
    return { ok: false, error: verified.error || 'Jeton Firebase invalide.' };
  }

  const allowlist = officialAdminEmails();
  if (!allowlist.length) {
    return {
      ok: false,
      error:
        'Liste des e-mails officiels vide (secret OFFICIAL_ADMIN_EMAILS).',
    };
  }
  if (!isAllowlistedOfficialEmail(verified.email)) {
    return {
      ok: false,
      error:
        'Ce compte n’est pas autorisé comme officiel. Ajoutez l’e-mail dans OFFICIAL_ADMIN_EMAILS.',
    };
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return {
      ok: false,
      error: 'Elevation Firebase indisponible (service account manquant).',
    };
  }

  try {
    const uid = verified.uid;
    const email = verified.email;
    const db = getFirestore(adminApp);

    if (await isUidOfficial(uid)) {
      return { ok: true, uid, already: true };
    }

    await stampOfficialRole(db, uid, {
      source: meta?.source || 'official_unlock',
      email: email || null,
    });
    if (email) {
      const membersRef = db.doc('artifacts/swim-meet-app/config/members');
      await membersRef.set(
        {
          emails: { [email.trim().toLowerCase()]: true },
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
    return { ok: true, uid };
  } catch (e) {
    console.error(e);
    // Token + allowlist already verified — caller may still mint the session cookie.
    return {
      ok: false,
      error: 'Impossible d’attribuer le rôle officiel (Firestore).',
      uid: verified.uid,
    };
  }
}
