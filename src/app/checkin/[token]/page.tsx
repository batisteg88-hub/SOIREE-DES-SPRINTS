'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

/** Legacy personal QR links redirect to the shared station check-in. */
export default function LegacyCheckInRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/checkin');
  }, [router]);

  return (
    <div className="min-h-[50vh] flex items-center justify-center gap-2 text-slate-500">
      <Loader2 className="w-5 h-5 animate-spin" />
      <span className="font-medium">Redirection vers l’émargement…</span>
    </div>
  );
}
