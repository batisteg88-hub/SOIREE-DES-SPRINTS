'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { AuthConnexionPanel } from '@/components/auth-connexion-panel';

function ConnexionPanelFromQuery() {
  const searchParams = useSearchParams();
  const modeParam = (searchParams.get('mode') || '').toLowerCase();
  const initialGuestMode =
    modeParam === 'register' || modeParam === 'creer' || modeParam === 'signup'
      ? 'register'
      : modeParam === 'forgot'
        ? 'forgot'
        : 'login';

  return <AuthConnexionPanel initialGuestMode={initialGuestMode} />;
}

export default function ConnexionPage() {
  return (
    <div className="min-h-[70vh] bg-gradient-to-b from-slate-100 to-white py-8 md:py-12">
      <div className="container mx-auto px-4 max-w-lg">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-800 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Accueil
        </Link>
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-10 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
            </div>
          }
        >
          <ConnexionPanelFromQuery />
        </Suspense>
        <p className="mt-6 text-center text-sm text-slate-500">
          Inscription à la compétition ?{' '}
          <Link href="/inscription" className="font-bold text-blue-600 hover:underline">
            Aller à Inscription
          </Link>
        </p>
      </div>
    </div>
  );
}
