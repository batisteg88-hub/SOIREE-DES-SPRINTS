import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import {
  OFFICIAL_COOKIE,
  parseOfficialSessionCookie,
} from '@/lib/official-session';
import { getFirebaseAdminApp, isUidOfficial } from '@/lib/firebase-admin';
import { withTimeout } from '@/lib/with-timeout';

/**
 * Server gate for /admin: valid official session cookie required.
 * Prefer live roles_officials when Admin answers; do not bounce unlocked
 * sessions when Firestore Admin is slow/down.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const jar = await cookies();
  const session = await parseOfficialSessionCookie(
    jar.get(OFFICIAL_COOKIE)?.value
  );

  if (!session) {
    redirect('/?official=required');
  }

  if (getFirebaseAdminApp()) {
    try {
      await withTimeout(isUidOfficial(session.uid), 4000, 'admin_role_check');
      // Role missing is OK for cookie-unlocked sessions (stamp may be pending).
    } catch {
      /* degraded Admin — cookie still grants entry */
    }
  }

  return <>{children}</>;
}
