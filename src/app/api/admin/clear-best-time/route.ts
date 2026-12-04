import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { clearBestTimeAdmin } from '@/lib/clear-best-time-server';
import { getFirebaseAdminApp, isUidOfficial } from '@/lib/firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import {
  OFFICIAL_COOKIE,
  parseOfficialSessionCookie,
} from '@/lib/official-session';

export const runtime = 'nodejs';

/**
 * Official-only: remove an orphan/stale Meilleurs temps entry.
 * Uses Admin SDK so client Firestore profile get/update rules cannot block it.
 */
export async function POST(req: Request) {
  const jar = await cookies();
  const session = await parseOfficialSessionCookie(
    jar.get(OFFICIAL_COOKIE)?.value
  );
  if (!session?.uid) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return NextResponse.json(
      { error: 'Admin Firebase indisponible.' },
      { status: 503 }
    );
  }

  if (!(await isUidOfficial(session.uid))) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 403 });
  }

  let body: {
    profileId?: string;
    eventLabel?: string;
    time?: string;
    swimmerName?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON invalide.' }, { status: 400 });
  }

  const profileId = String(body.profileId || '').trim();
  const eventLabel = String(body.eventLabel || '').trim();
  const time = body.time ? String(body.time).trim() : undefined;
  const swimmerName = body.swimmerName
    ? String(body.swimmerName).trim()
    : undefined;

  if (!profileId || !eventLabel) {
    return NextResponse.json(
      { error: 'profileId et eventLabel requis.' },
      { status: 400 }
    );
  }

  try {
    const res = await clearBestTimeAdmin(getFirestore(adminApp), {
      profileId,
      eventLabel,
      time,
      swimmerName,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      profileId: res.profileId,
      clearedKey: res.clearedKey,
      deletedPerformances: res.deletedPerformances,
      restoredBest: res.restoredBest,
      excluded: res.excluded,
    });
  } catch (e) {
    console.error('clear-best-time failed', e);
    return NextResponse.json(
      { error: 'Suppression impossible.' },
      { status: 500 }
    );
  }
}
