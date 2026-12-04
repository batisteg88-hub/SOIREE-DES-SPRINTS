import { NextResponse } from 'next/server';
import {
  CHRONO_LANE_MAX,
  CHRONO_LANE_MIN,
} from '@/lib/chrono';
import {
  isChronoLaneTicketConfigured,
  mintChronoLaneTicket,
} from '@/lib/chrono-lane-ticket';
import { requireChronoOfficial } from '@/lib/chrono-server';

export const dynamic = 'force-dynamic';

/** Official-only: mint HMAC tickets for printable lane QRs. */
export async function GET() {
  const auth = await requireChronoOfficial();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }
  if (!isChronoLaneTicketConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: 'OFFICIAL_SESSION_SECRET manquant — tickets chrono indisponibles.',
      },
      { status: 503 }
    );
  }

  const tickets: Record<string, string> = {};
  for (let lane = CHRONO_LANE_MIN; lane <= CHRONO_LANE_MAX; lane++) {
    const t = mintChronoLaneTicket(lane);
    if (!t) {
      return NextResponse.json(
        { ok: false, error: 'Émission de ticket impossible.' },
        { status: 500 }
      );
    }
    tickets[String(lane)] = t;
  }
  return NextResponse.json({ ok: true, tickets });
}
