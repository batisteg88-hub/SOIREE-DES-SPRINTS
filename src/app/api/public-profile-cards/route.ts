import { NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';

const APP_ID = 'swim-meet-app';

export type PublicProfileCard = {
  id: string;
  name: string;
  team: string;
  gender: 'M' | 'F' | '';
  category: string;
  photoUrl: string | null;
};

/**
 * Public non-PII profile cards for the records vitrine / nageur pages.
 * Exposes name, team, gender, category, photoUrl — never email/phone.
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
    const snap = await db.collection(`artifacts/${APP_ID}/profiles`).limit(2000).get();

    const profiles: PublicProfileCard[] = snap.docs.map((d) => {
      const data = d.data() as {
        name?: string;
        firstName?: string;
        lastName?: string;
        team?: string;
        gender?: string;
        category?: string;
        photoUrl?: string;
      };
      const firstName = (data.firstName || '').trim();
      const lastName = (data.lastName || '').trim();
      const name =
        (data.name || `${lastName} ${firstName}`.trim()).trim() || d.id;
      const genderRaw = (data.gender || '').trim().toUpperCase();
      const gender = genderRaw === 'M' || genderRaw === 'F' ? genderRaw : '';
      const photoUrl =
        typeof data.photoUrl === 'string' && data.photoUrl.trim()
          ? data.photoUrl.trim()
          : null;

      return {
        id: d.id,
        name,
        team: (data.team || '').trim() || 'Indépendant',
        gender,
        category: (data.category || '').trim(),
        photoUrl,
      };
    });

    return NextResponse.json(
      { ok: true, profiles },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
        },
      }
    );
  } catch (e) {
    console.error('public-profile-cards failed', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible de charger les profils publics.' },
      { status: 500 }
    );
  }
}
