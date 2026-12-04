import { NextResponse } from 'next/server';
import {
  mintChronoSessionToken,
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

    const sessionToken = mintChronoSessionToken();
    const startedAtMs = Date.now();
    const lanes = { ...prev.lanes };
    for (const [key, lane] of Object.entries(lanes)) {
      if (!lane.swimmerId) continue;
      lanes[key] = {
        ...lane,
        status: lane.claimerId ? 'running' : lane.status === 'empty' ? 'empty' : 'open',
        time: null,
        timeMs: null,
        stoppedAt: null,
      };
    }

    const live = {
      ...prev,
      phase: 'running' as const,
      sessionToken,
      startedAtMs,
      lanes,
    };
    await writeChronoLive(live);
    return NextResponse.json({ ok: true, live });
  } catch (e) {
    console.error('chrono/start', e);
    return NextResponse.json(
      { ok: false, error: 'Départ impossible.' },
      { status: 500 }
    );
  }
}
