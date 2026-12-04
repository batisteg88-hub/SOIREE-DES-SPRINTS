import { NextResponse } from 'next/server';
import {
  formatElapsedMs,
  isValidDeviceId,
  parseLaneParam,
} from '@/lib/chrono';
import {
  isChronoLaneTicketConfigured,
  verifyChronoLaneTicket,
} from '@/lib/chrono-lane-ticket';
import {
  getChronoDb,
  readChronoLive,
  recordChronoResult,
  writeChronoLive,
} from '@/lib/chrono-server';
import {
  clientKeyFromRequest,
  takeChronoAttemptAsync,
} from '@/lib/official-rate-limit';

/**
 * STOP for a claimed lane during an active race.
 *
 * Official time is always derived server-side from chronoLive.startedAtMs
 * (gun start). Client elapsedMs is ignored for Firestore writes so a leaked
 * lane QR cannot inject an arbitrary fake mark.
 *
 * Auth: valid lane HMAC ticket + claimer deviceId + race sessionToken.
 * Last STOP still wins (correction), but each write uses server elapsed.
 */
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

  let body: {
    lane?: number | string;
    deviceId?: string;
    sessionToken?: string;
    ticket?: string;
  };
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
      { ok: false, error: 'Ticket couloir invalide ou expiré.' },
      { status: 401 }
    );
  }

  try {
    const prev = await readChronoLive();
    if (prev.phase !== 'running' || !prev.sessionToken || !prev.heatId) {
      return NextResponse.json(
        { ok: false, error: 'Aucune course en cours.' },
        { status: 409 }
      );
    }
    if (
      typeof body.sessionToken !== 'string' ||
      body.sessionToken !== prev.sessionToken
    ) {
      return NextResponse.json(
        { ok: false, error: 'Session de course invalide — réarmez le départ.' },
        { status: 409 }
      );
    }
    if (
      typeof prev.startedAtMs !== 'number' ||
      !Number.isFinite(prev.startedAtMs) ||
      prev.startedAtMs <= 0
    ) {
      return NextResponse.json(
        { ok: false, error: 'Horodatage de départ manquant — relancez le start.' },
        { status: 409 }
      );
    }

    const key = String(lane);
    const current = prev.lanes[key];
    if (!current?.claimerId || current.claimerId !== body.deviceId) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Ce téléphone n’est pas le chrono de ce couloir. Scannez le QR avant la course.',
        },
        { status: 403 }
      );
    }
    if (!current.swimmerId) {
      return NextResponse.json(
        { ok: false, error: 'Aucun nageur dans ce couloir pour la série active.' },
        { status: 400 }
      );
    }

    const stoppedAtMs = Date.now();
    const elapsedMs = stoppedAtMs - prev.startedAtMs;
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > 30 * 60 * 1000) {
      return NextResponse.json(
        { ok: false, error: 'Temps serveur hors plage.' },
        { status: 400 }
      );
    }

    const time = formatElapsedMs(elapsedMs);
    const recorded = await recordChronoResult({
      heatId: prev.heatId,
      swimmerId: current.swimmerId,
      time,
    });
    if (!recorded.ok) {
      return NextResponse.json(
        { ok: false, error: recorded.error },
        { status: 500 }
      );
    }

    const lanes = {
      ...prev.lanes,
      [key]: {
        ...current,
        status: 'stopped' as const,
        time,
        timeMs: Math.round(elapsedMs),
        stoppedAt: new Date(stoppedAtMs).toISOString(),
      },
    };
    const live = { ...prev, lanes };
    await writeChronoLive(live);

    return NextResponse.json({ ok: true, time, live, lane: lanes[key] });
  } catch (e) {
    console.error('chrono/stop', e);
    return NextResponse.json(
      { ok: false, error: 'Enregistrement du temps impossible.' },
      { status: 500 }
    );
  }
}
