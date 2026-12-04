import { NextResponse } from 'next/server';
import {
  CHRONO_LANE_MAX,
  CHRONO_LANE_MIN,
  emptyChronoLive,
} from '@/lib/chrono';
import {
  clearHeatChronoResults,
  readChronoLive,
  requireChronoOfficial,
  writeChronoLive,
} from '@/lib/chrono-server';

/**
 * Faux départ: wipe recorded times for the armed heat and reset lane chronos
 * to zero while keeping claimers and the heat selection.
 */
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

    await clearHeatChronoResults(prev.heatId);

    const baseLanes = emptyChronoLive().lanes;
    const lanes = { ...baseLanes };
    for (let n = CHRONO_LANE_MIN; n <= CHRONO_LANE_MAX; n++) {
      const key = String(n);
      const lane = prev.lanes[key] || baseLanes[key];
      lanes[key] = {
        ...lane,
        lane: n,
        status: lane.claimerId
          ? 'claimed'
          : lane.swimmerId
            ? 'open'
            : 'empty',
        time: null,
        timeMs: null,
        stoppedAt: null,
      };
    }

    const rearmed = {
      ...prev,
      phase: 'armed' as const,
      sessionToken: null,
      startedAtMs: null,
      lanes,
    };
    await writeChronoLive(rearmed);
    return NextResponse.json({ ok: true, live: rearmed });
  } catch (e) {
    console.error('chrono/abort', e);
    return NextResponse.json(
      { ok: false, error: 'Annulation impossible.' },
      { status: 500 }
    );
  }
}
