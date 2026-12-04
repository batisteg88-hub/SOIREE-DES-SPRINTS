/** Comma-separated emails in OFFICIAL_ADMIN_EMAILS (secret). */
export function officialAdminEmails(): string[] {
  return (process.env.OFFICIAL_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowlistedOfficialEmail(
  email: string | undefined | null
): boolean {
  if (!email) return false;
  const allowed = officialAdminEmails();
  if (!allowed.length) return false;
  return allowed.includes(email.trim().toLowerCase());
}
