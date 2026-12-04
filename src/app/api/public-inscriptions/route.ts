import { NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';

const APP_ID = 'swim-meet-app';

type PublicRow = {
  id: string;
  name: string;
  team: string;
  event: string;
  firstName: string;
  lastName: string;
};

/**
 * Public board of current-edition engagements (name / team / event only).
 * Guests cannot list Firestore `swimmers` (password-only); this restores the
 * Inscription tableau without exposing profile PII.
 */
export async function GET() {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return NextResponse.json(
      { ok: false, error: 'Service indisponible.' },
      { status: 503 }
    );
  }

  try {
    const db = getFirestore(adminApp);
    const snap = await db
      .collection(`artifacts/${APP_ID}/swimmers`)
      .orderBy('createdAt', 'desc')
      .limit(800)
      .get();

    const swimmers: PublicRow[] = snap.docs.map((d) => {
      const data = d.data() as {
        name?: string;
        firstName?: string;
        lastName?: string;
        team?: string;
        event?: string;
      };
      let firstName = (data.firstName || '').trim();
      let lastName = (data.lastName || '').trim();
      const name = (data.name || `${lastName} ${firstName}`.trim()).trim();
      if (!firstName && !lastName && name) {
        const parts = name.split(/\s+/);
        lastName = parts[0] || '';
        firstName = parts.slice(1).join(' ') || '';
      }
      return {
        id: d.id,
        name,
        team: (data.team || '').trim() || 'Indépendant',
        event: (data.event || '').trim(),
        firstName,
        lastName,
      };
    });

    return NextResponse.json(
      { ok: true, swimmers },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=20, stale-while-revalidate=60',
        },
      }
    );
  } catch (e) {
    console.error('public-inscriptions failed', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible de charger les inscrits.' },
      { status: 500 }
    );
  }
}
