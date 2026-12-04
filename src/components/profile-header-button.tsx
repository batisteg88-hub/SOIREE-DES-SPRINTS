'use client';

import Link from 'next/link';
import { BadgeCheck, LogIn, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useLinkedProfile } from '@/hooks/use-linked-profile';
import { genderLabel } from '@/lib/constants';
import { cn } from '@/lib/utils';

export function ProfileHeaderButton() {
  const {
    isUserLoading,
    isAuthenticated,
    isProfileValidated,
    linkedProfile,
    user,
  } = useLinkedProfile();

  const displayName =
    linkedProfile?.name ||
    (linkedProfile
      ? `${linkedProfile.lastName || ''} ${linkedProfile.firstName || ''}`.trim()
      : '') ||
    user?.displayName ||
    user?.email ||
    null;

  const active = isAuthenticated && isProfileValidated;

  return (
    <Popover>
      <TooltipProvider delayDuration={400}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                data-testid="profile-header-button"
                aria-label={active ? 'Mon profil nageur' : 'Connexion profil e-mail'}
                className={cn(
                  'h-9 px-2.5 gap-1.5 border',
                  active
                    ? 'text-sky-300 hover:bg-sky-400/10 border-sky-400/30'
                    : 'text-slate-300 hover:bg-slate-700 hover:text-white border-slate-600'
                )}
              >
                {active ? (
                  <BadgeCheck className="w-4 h-4 md:w-5 md:h-5" />
                ) : (
                  <UserRound className="w-4 h-4 md:w-5 md:h-5" />
                )}
                <span className="text-[10px] font-black uppercase tracking-wide hidden sm:inline">
                  Profil
                </span>
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <p>{active ? 'Voir mon profil' : 'Connexion e-mail'}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <PopoverContent
        align="end"
        className="w-80 p-0 overflow-hidden border-slate-200 shadow-xl"
      >
        <div className="bg-slate-900 px-4 py-3 text-white">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-300/90">
            Espace nageur
          </p>
          <p className="font-black uppercase tracking-tight text-sm mt-0.5">
            {isUserLoading ? 'Chargement…' : active ? 'Profil validé' : 'Connexion'}
          </p>
        </div>

        <div className="p-4 space-y-3">
          {active && linkedProfile ? (
            <>
              <div className="space-y-1">
                <p className="font-black uppercase tracking-tight text-slate-900 text-base leading-tight">
                  {displayName}
                </p>
                <p className="text-xs text-slate-500 font-medium">
                  {[linkedProfile.team, linkedProfile.category, genderLabel(linkedProfile.gender)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {user?.email && (
                  <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                )}
                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600">
                  Via e-mail
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button asChild size="sm" className="h-9 rounded-xl font-black uppercase text-[10px] tracking-wider">
                  <Link href={`/nageurs/${encodeURIComponent(linkedProfile.id)}`}>Ma fiche</Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="h-9 rounded-xl font-black uppercase text-[10px] tracking-wider">
                  <Link href="/connexion">Gérer</Link>
                </Button>
              </div>
            </>
          ) : isAuthenticated ? (
            <>
              <p className="text-sm text-slate-600 font-medium">
                Compte connecté — rattachez votre fiche nageur pour valider le profil.
              </p>
              {user?.email && (
                <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
              )}
              <Button asChild className="w-full h-9 rounded-xl font-black uppercase text-[10px] tracking-wider">
                <Link href="/connexion">
                  <LogIn className="w-3.5 h-3.5 mr-1.5" /> Rattacher mon profil
                </Link>
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600 font-medium">
                Connectez-vous avec e-mail et mot de passe pour accéder à vos données nageur.
              </p>
              <Button asChild className="w-full h-9 rounded-xl font-black uppercase text-[10px] tracking-wider">
                <Link href="/connexion">
                  <LogIn className="w-3.5 h-3.5 mr-1.5" /> Se connecter
                </Link>
              </Button>
              <p className="text-center text-[11px] text-slate-500 font-medium pt-0.5">
                Pas encore de compte ?{' '}
                <Link
                  href="/connexion?mode=register"
                  className="font-black uppercase tracking-wider text-blue-600 hover:underline"
                >
                  Créer un compte
                </Link>
              </p>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
