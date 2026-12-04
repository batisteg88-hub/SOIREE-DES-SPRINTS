import { NextResponse } from 'next/server';
import { listHeatsBrief, requireChronoOfficial } from '@/lib/chrono-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireChronoOfficial();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }
  try {
    const heats = await listHeatsBrief();
    return NextResponse.json({ ok: true, heats });
  } catch (e) {
    console.error('chrono/heats', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible de lister les séries.' },
      { status: 500 }
    );
  }
}
