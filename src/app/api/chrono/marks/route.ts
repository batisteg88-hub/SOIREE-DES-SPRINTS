import { NextResponse } from 'next/server';
import {
  readChronoLive,
  requireChronoOfficial,
  writeChronoLive,
} from '@/lib/chrono-server';

export async function POST() {
  const auth = await requireChronoOfficial();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  try {
    const prev = await readChronoLive();
    if (!prev.heatId) {
      return NextResponse.json(
        { ok: false, error: 'Aucune série armée.' },
        { status: 400 }
      );
    }
    if (prev.phase === 'running') {
      return NextResponse.json(
        { ok: false, error: 'Course déjà lancée.' },
        { status: 409 }
      );
    }

    const live = { ...prev, phase: 'marks' as const, sessionToken: null, startedAtMs: null };
    await writeChronoLive(live);
    return NextResponse.json({ ok: true, live });
  } catch (e) {
    console.error('chrono/marks', e);
    return NextResponse.json(
      { ok: false, error: 'Impossible de passer en Take your marks.' },
      { status: 500 }
    );
  }
}
