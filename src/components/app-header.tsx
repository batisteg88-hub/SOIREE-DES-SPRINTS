'use client';

import Link from 'next/link';
import { Lock, Unlock, Waves, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOfficialMode } from '@/context/official-mode-context';
import { ProfileHeaderButton } from '@/components/profile-header-button';
import { NotificationBell } from '@/components/notification-bell';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function AppHeader() {
  const { isOfficial, toggleOfficial } = useOfficialMode();

  return (
    <header className="bg-slate-800 text-white shadow-md sticky top-0 z-50">
      <nav className="container mx-auto px-4 py-2 md:py-3 flex flex-col md:flex-row justify-between items-center gap-2 md:gap-4">
        <Link href="/" className="flex items-center gap-2 py-1">
          <Waves className="w-5 h-5 md:w-6 md:h-6 text-blue-400"/>
          <h1 className="text-lg md:text-xl font-bold text-white whitespace-nowrap">Soirée des Sprints</h1>
        </Link>
        
        <div className="flex items-center justify-start md:justify-end gap-1 w-full md:w-auto overflow-x-auto no-scrollbar pb-1 md:pb-0">
          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/">Accueil</Link>
          </Button>
          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/live">Live</Link>
          </Button>
          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/chrono">Chrono</Link>
          </Button>
          
          {isOfficial && (
            <>
              <Button variant="ghost" asChild className="text-cyan-300 hover:bg-cyan-400/10 font-black text-xs md:text-sm px-3 h-9 md:h-10 border border-cyan-400/20">
                <Link href="/chrono/starter">Starter</Link>
              </Button>
              <Button variant="ghost" asChild className="text-emerald-400 hover:bg-emerald-400/10 font-black text-xs md:text-sm px-3 h-9 md:h-10 border border-emerald-400/20">
                <Link href="/admin?tab=registration" className="flex items-center gap-1">
                  <Shield className="w-3 h-3 md:w-4 md:h-4" />
                  Gestion
                </Link>
              </Button>
            </>
          )}

          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/inscription">Inscription</Link>
          </Button>
          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/vitrine">Vitrine</Link>
          </Button>
          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/classements">Classements</Link>
          </Button>
          <Button variant="ghost" asChild className="text-white hover:bg-slate-700 font-bold text-xs md:text-sm px-3 h-9 md:h-10">
            <Link href="/archives">Archives</Link>
          </Button>
          
          <div className="ml-auto md:ml-2 shrink-0 flex items-center gap-1.5">
            <NotificationBell />
            <ProfileHeaderButton />
            <TooltipProvider delayDuration={400}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleOfficial();
                    }}
                    variant="ghost"
                    data-testid="official-mode-toggle"
                    aria-label={isOfficial ? 'Quitter le mode officiel' : 'Passer en mode officiel'}
                    className={
                      isOfficial
                        ? "text-red-400 hover:bg-red-400/10 h-9 px-2.5 gap-1.5 border border-red-400/30"
                        : "text-slate-300 hover:bg-slate-700 hover:text-white h-9 px-2.5 gap-1.5 border border-slate-600"
                    }
                  >
                    {isOfficial ? <Unlock className="w-4 h-4 md:w-5 md:h-5" /> : <Lock className="w-4 h-4 md:w-5 md:h-5" />}
                    <span className="text-[10px] font-black uppercase tracking-wide hidden sm:inline">
                      {isOfficial ? 'Officiel' : 'Accès'}
                    </span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  <p>{isOfficial ? 'Quitter le mode officiel' : 'Passer en mode officiel'}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>
      </nav>
    </header>
  );
}
