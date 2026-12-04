import { NextResponse } from 'next/server';
import { isValidDeviceId, parseLaneParam } from '@/lib/chrono';
import {
  isChronoLaneTicketConfigured,
  verifyChronoLaneTicket,
} from '@/lib/chrono-lane-ticket';
import {
  getChronoDb,
  readChronoLive,
  writeChronoLive,
} from '@/lib/chrono-server';
import {
  clientKeyFromRequest,
  takeChronoAttemptAsync,
} from '@/lib/official-rate-limit';

export async function POST(request: Request) {
  if (!getChronoDb()) {
    return NextResponse.json(
      { ok: false, error: 'Service Firebase Admin indisponible.' },
      { status: 503 }
    );
  }
  if (!isChronoLaneTicketConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Tickets chrono non configurés.' },
      { status: 503 }
    );
  }

  const limited = await takeChronoAttemptAsync(clientKeyFromRequest(request));
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: `Trop d’essais. Réessayez dans ${limited.retryAfterSec}s.` },
      {
        status: 429,
        headers: { 'Retry-After': String(limited.retryAfterSec) },
      }
    );
  }

  let body: { lane?: number | string; deviceId?: string; ticket?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON invalide.' }, { status: 400 });
  }

  const lane = parseLaneParam(body.lane);
  if (!lane) {
    return NextResponse.json(
      { ok: false, error: 'Couloir invalide (1–6).' },
      { status: 400 }
    );
  }
  if (!isValidDeviceId(body.deviceId)) {
    return NextResponse.json(
      { ok: false, error: 'deviceId invalide.' },
      { status: 400 }
    );
  }
  if (
    typeof body.ticket !== 'string' ||
    !verifyChronoLaneTicket(body.ticket, lane)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Ticket couloir invalide ou expiré — scannez le QR du starter.',
      },
      { status: 401 }
    );
  }

  try {
    const prev = await readChronoLive();
    if (prev.phase === 'running') {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Course en cours — scannez avant le départ pour activer le chrono de ce couloir.',
          live: prev,
        },
        { status: 409 }
      );
    }

    const key = String(lane);
    const current = prev.lanes[key] || {
      lane,
      swimmerId: null,
      swimmerName: null,
      team: null,
      claimerId: null,
      claimedAt: null,
      status: 'empty' as const,
      time: null,
      timeMs: null,
      stoppedAt: null,
    };

    const tookOver =
      Boolean(current.claimerId) && current.claimerId !== body.deviceId;

    const lanes = {
      ...prev.lanes,
      [key]: {
        ...current,
        claimerId: body.deviceId,
        claimedAt: new Date().toISOString(),
        status: 'claimed' as const,
        time: null,
        timeMs: null,
        stoppedAt: null,
      },
    };

    const live = { ...prev, lanes };
    if (live.phase === 'idle' || live.phase === 'aborted') {
      live.phase = live.heatId ? 'armed' : 'idle';
    }
    await writeChronoLive(live);

    return NextResponse.json({
      ok: true,
      tookOver,
      live,
      lane: lanes[key],
    });
  } catch (e) {
    console.error('chrono/claim', e);
    return NextResponse.json(
      { ok: false, error: 'Prise en charge du couloir impossible.' },
      { status: 500 }
    );
  }
}
