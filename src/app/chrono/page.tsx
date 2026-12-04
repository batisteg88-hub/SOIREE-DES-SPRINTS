'use client';

import Link from 'next/link';
import { Timer } from 'lucide-react';

export default function ChronoHomePage() {
  return (
    <main className="min-h-[100dvh] bg-slate-50 px-4 py-8">
      <div className="max-w-lg mx-auto space-y-6">
        <header className="space-y-2 text-center">
          <Timer className="w-10 h-10 mx-auto text-slate-800" />
          <h1 className="text-2xl font-black uppercase tracking-tight">Chrono</h1>
          <p className="text-sm text-slate-600">
            Scannez le <strong>QR du couloir</strong> imprimé depuis l’écran starter{' '}
            <strong>avant</strong> la course. Vous restez chronométreur jusqu’à ce qu’un
            autre téléphone rescane le même QR.
          </p>
        </header>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 space-y-2">
          <p>
            Les QR contiennent un ticket sécurisé : le choix de couloir sans scan n’est
            plus ouvert (protection contre les écritures anonymes).
          </p>
          <p>
            Officiel :{' '}
            <Link
              href="/chrono/starter"
              className="font-semibold underline text-slate-900"
            >
              /chrono/starter
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
