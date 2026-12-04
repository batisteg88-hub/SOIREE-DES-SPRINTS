'use client';

import Link from 'next/link';
import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Shown when competition data needs an email/password Firebase session. */
export function LoginRequired({
  title = 'Connexion requise',
  description = 'Connectez-vous avec votre e-mail pour consulter ces données.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="container mx-auto p-4 md:p-8">
      <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-12 text-center min-h-96">
        <LogIn className="w-14 h-14 text-slate-400 mb-4" />
        <h2 className="text-xl font-semibold text-slate-700">{title}</h2>
        <p className="mt-2 text-slate-500 max-w-md">{description}</p>
        <Button asChild className="mt-6">
          <Link href="/connexion">Se connecter</Link>
        </Button>
      </div>
    </div>
  );
}
