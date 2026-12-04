import { createHmac, timingSafeEqual } from 'crypto';
import { CHRONO_LANE_MAX, CHRONO_LANE_MIN } from '@/lib/chrono';

/** Lane tickets: long enough for a session, short enough to limit QR reuse. */
const DEFAULT_TTL_SEC = 4 * 60 * 60;

function ticketSecret(): string {
  return process.env.OFFICIAL_SESSION_SECRET?.trim() || '';
}

export function isChronoLaneTicketConfigured(): boolean {
  return Boolean(ticketSecret());
}

/**
 * HMAC ticket binding a lane number. Minted only by the official starter;
 * required for claim/stop so unauthenticated volunteers cannot write results
 * without a QR issued for that lane.
 */
export function mintChronoLaneTicket(
  lane: number,
  ttlSec = DEFAULT_TTL_SEC
): string | null {
  const secret = ticketSecret();
  if (
    !secret ||
    !Number.isFinite(lane) ||
    lane < CHRONO_LANE_MIN ||
    lane > CHRONO_LANE_MAX
  ) {
    return null;
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = `chrono.${lane}.${exp}`;
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyChronoLaneTicket(ticket: string, lane: number): boolean {
  const secret = ticketSecret();
  if (!secret || !ticket || !Number.isFinite(lane)) return false;
  const parts = ticket.split('.');
  if (parts.length !== 4) return false;
  const [kind, laneStr, expStr, sig] = parts;
  if (kind !== 'chrono' || Number(laneStr) !== lane) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const payload = `${kind}.${laneStr}.${expStr}`;
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
