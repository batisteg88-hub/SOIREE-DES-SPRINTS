import { NextResponse } from 'next/server';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';
import {
  clientKeyFromRequest,
  takeSiteFeedbackAttemptAsync,
} from '@/lib/official-rate-limit';

const APP_ID = 'swim-meet-app';

type Body = {
  message?: string;
  kind?: 'problem' | 'idea' | 'other';
  pagePath?: string;
  contactEmail?: string;
  contactName?: string;
  idToken?: string;
  source?: 'widget' | 'post_inscription';
};

/**
 * Public (rate-limited) site feedback for « Signaler un problème ».
 * Stores reporter identity when a password session is provided.
 */
export async function POST(request: Request) {
  const ipKey = clientKeyFromRequest(request);
  const limited = await takeSiteFeedbackAttemptAsync(ipKey);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: 'Trop de messages. Réessayez plus tard.' },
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

  const message = (body.message || '').trim();
  if (message.length < 8) {
    return NextResponse.json(
      { ok: false, error: 'Décrivez un peu plus (8 caractères minimum).' },
      { status: 400 }
    );
  }
  if (message.length > 4000) {
    return NextResponse.json({ ok: false, error: 'Message trop long.' }, { status: 400 });
  }

  const kind =
    body.kind === 'idea' || body.kind === 'problem' || body.kind === 'other'
      ? body.kind
      : 'problem';
  const source = body.source === 'post_inscription' ? 'post_inscription' : 'widget';
  const pagePath = (body.pagePath || '').trim().slice(0, 200);
  const contactEmail = (body.contactEmail || '').trim().toLowerCase().slice(0, 200);
  const contactName = (body.contactName || '').trim().slice(0, 120);

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return NextResponse.json(
      { ok: false, error: 'Service indisponible. Réessayez plus tard.' },
      { status: 503 }
    );
  }

  let reporterUid: string | null = null;
  let reporterEmail: string | null = null;
  const idToken = (body.idToken || '').trim();
  if (idToken) {
    try {
      const decoded = await getAuth(adminApp).verifyIdToken(idToken);
      if (decoded.firebase?.sign_in_provider === 'password') {
        reporterUid = decoded.uid;
        reporterEmail = (decoded.email || '').trim().toLowerCase() || null;
      }
    } catch {
      /* ignore bad token — still accept anonymous feedback */
    }
  }

  try {
    const db = getFirestore(adminApp);
    const ref = await db.collection(`artifacts/${APP_ID}/siteFeedback`).add({
      message,
      kind,
      source,
      pagePath: pagePath || null,
      contactEmail: contactEmail || null,
      contactName: contactName || null,
      reporterUid,
      reporterEmail,
      status: 'new',
      createdAt: FieldValue.serverTimestamp(),
      createdAtIso: new Date().toISOString(),
      clientKey: ipKey.slice(0, 64),
    });
    return NextResponse.json({ ok: true, id: ref.id });
  } catch (e) {
    console.error('site-feedback create failed', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible d’enregistrer le message.' },
      { status: 500 }
    );
  }
}
