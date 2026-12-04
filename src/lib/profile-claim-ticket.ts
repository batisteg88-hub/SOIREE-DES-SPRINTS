import { createHmac, timingSafeEqual } from 'crypto';

const DEFAULT_TTL_SEC = 10 * 60;

function ticketSecret(): string {
  // Reuse official session secret — already required in production.
  return process.env.OFFICIAL_SESSION_SECRET?.trim() || '';
}

export function isProfileClaimTicketConfigured(): boolean {
  return Boolean(ticketSecret());
}

/**
 * Short-lived HMAC ticket binding (uid, profileId).
 * Minted after an authenticated profile lookup; required to claim
 * an existing profile that has no email yet.
 */
export function mintProfileClaimTicket(
  uid: string,
  profileId: string,
  ttlSec = DEFAULT_TTL_SEC
): string | null {
  const secret = ticketSecret();
  if (!secret || !uid || !profileId) return null;
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = `${uid}.${profileId}.${exp}`;
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyProfileClaimTicket(
  ticket: string,
  uid: string,
  profileId: string
): boolean {
  const secret = ticketSecret();
  if (!secret || !ticket || !uid || !profileId) return false;
  const parts = ticket.split('.');
  if (parts.length !== 4) return false;
  const [ticketUid, ticketProfileId, expStr, sig] = parts;
  if (ticketUid !== uid || ticketProfileId !== profileId) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const payload = `${ticketUid}.${ticketProfileId}.${expStr}`;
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
