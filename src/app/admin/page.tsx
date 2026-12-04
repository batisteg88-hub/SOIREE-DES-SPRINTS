'use client';

import { AdminDashboard } from '@/components/admin-dashboard';
import { useOfficialMode } from '@/context/official-mode-context';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function AdminPage() {
  const { isOfficial, isReady } = useOfficialMode();
  const router = useRouter();

  useEffect(() => {
    if (!isReady) return;
    if (!isOfficial) {
      router.push('/live');
    }
  }, [isOfficial, isReady, router]);

  if (!isReady) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-8 text-slate-500 font-bold">
        Vérification de l&apos;accès…
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-4 md:p-8">
      <div className="w-full max-w-7xl">
        <AdminDashboard editionId="1" />
      </div>
    </main>
  );
}
