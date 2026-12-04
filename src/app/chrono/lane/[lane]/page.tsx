'use client';

import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChronoLanePanel } from '@/components/chrono-lane-panel';
import { parseLaneParam } from '@/lib/chrono';

function LaneInner() {
  const params = useParams();
  const search = useSearchParams();
  const lane = parseLaneParam(
    typeof params?.lane === 'string'
      ? params.lane
      : Array.isArray(params?.lane)
        ? params.lane[0]
        : null
  );
  const ticket = search.get('t') || '';

  if (!lane) {
    return (
      <main className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-slate-600">
        <p>Couloir invalide.</p>
        <Link href="/chrono" className="underline font-semibold">
          Aide chrono
        </Link>
      </main>
    );
  }

  if (!ticket) {
    return (
      <main className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-slate-600 px-4 text-center">
        <p className="font-semibold text-slate-800">Ticket couloir manquant</p>
        <p className="text-sm max-w-sm">
          Scannez le QR imprimé depuis l’écran starter (il contient le ticket de ce
          couloir).
        </p>
        <Link href="/chrono" className="underline font-semibold">
          Aide
        </Link>
      </main>
    );
  }

  return <ChronoLanePanel lane={lane} ticket={ticket} />;
}

export default function ChronoLanePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[50vh] flex items-center justify-center text-slate-500">
          Chargement…
        </main>
      }
    >
      <LaneInner />
    </Suspense>
  );
}
