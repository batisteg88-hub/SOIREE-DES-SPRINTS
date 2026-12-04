'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { RecordsVitrine } from '@/components/records-vitrine';

export default function VitrinePage() {
  return (
    <div className="min-h-screen bg-slate-950">
      <div className="container mx-auto px-4 pt-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Accueil
        </Link>
      </div>
      <RecordsVitrine />
    </div>
  );
}
