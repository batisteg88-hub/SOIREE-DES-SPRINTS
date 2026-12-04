export const OFFICIAL_COOKIE = 'sds_official_session';

/** High-entropy secret for cookie HMAC only — never reuse OFFICIAL_CODE. */
function sessionSecret(): string {
  return process.env.OFFICIAL_SESSION_SECRET?.trim() || '';
}

export function isOfficialSessionSecretConfigured(): boolean {
  return Boolean(sessionSecret());
}

export function isOfficialCodeConfigured(): boolean {
  return Boolean(process.env.OFFICIAL_CODE?.trim());
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) {
    let out = 0;
    const max = Math.max(a.length, b.length);
    for (let i = 0; i < max; i++) {
      out |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    }
    return false;
  }
  let out = 0;
  for (let i = 0; i < a.length; i++) {
    out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return out === 0;
}

async function hmacHex(key: string, payload: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    new TextEncoder().encode(payload)
  );
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function verifyOfficialCodeEdge(code: string): boolean {
  const expected = process.env.OFFICIAL_CODE?.trim();
  if (!expected || !code) return false;
  return timingSafeEqualStr(code, expected);
}

export type OfficialSession = {
  uid: string;
  issuedAt: number;
};

/** Cookie payload: v2:<uid>:<issuedAtMs>.<hmac> */
export async function mintOfficialSessionCookie(uid: string): Promise<string> {
  const s = sessionSecret();
  if (!s) throw new Error('OFFICIAL_SESSION_SECRET missing');
  if (!uid) throw new Error('uid required');
  const payload = `v2:${uid}:${Date.now()}`;
  const sig = await hmacHex(s, payload);
  return `${payload}.${sig}`;
}

export async function parseOfficialSessionCookie(
  value: string | undefined | null
): Promise<OfficialSession | null> {
  if (!value || !sessionSecret()) return null;
  const [payload, sig] = value.split('.');
  if (!payload || !sig) return null;
  const expected = await hmacHex(sessionSecret(), payload);
  if (!timingSafeEqualStr(sig, expected)) return null;

  const parts = payload.split(':');
  if (parts[0] !== 'v2' || parts.length !== 3) return null;
  const uid = parts[1];
  const issuedAt = Number(parts[2] || 0);
  if (!uid || !issuedAt) return null;
  if (Date.now() - issuedAt >= 12 * 60 * 60 * 1000) return null;
  return { uid, issuedAt };
}

export async function verifyOfficialSessionCookie(
  value: string | undefined | null
): Promise<boolean> {
  return Boolean(await parseOfficialSessionCookie(value));
}
