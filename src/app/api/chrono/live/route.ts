import { NextResponse } from 'next/server';
import { readChronoLive } from '@/lib/chrono-server';

export const dynamic = 'force-dynamic';

/** Public read of current chrono session (also available via Firestore chronoLive). */
export async function GET() {
  try {
    const live = await readChronoLive();
    return NextResponse.json({ ok: true, live });
  } catch (e) {
    console.error('chrono/live', e);
    return NextResponse.json(
      { ok: false, error: 'Lecture chrono impossible.' },
      { status: 500 }
    );
  }
}
