
"use client";

import React from 'react';
import { useCompetitionData } from '@/hooks/use-competition-data';
import { Loader2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Event } from '@/types';
import { RegistrationTab } from '@/components/registration-tab';
import { SwimmerManagementTab } from '@/components/swimmer-management-tab';
import { ChangeRequestsAdminPanel } from '@/components/change-requests-admin-panel';

function TabLoader({ label }: { label: string }) {
  return (
    <div className="flex h-48 items-center justify-center text-slate-400 gap-2 border-2 border-dashed rounded-xl bg-white/50">
      <Loader2 className="animate-spin w-5 h-5 text-primary" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

type AdminTabsProps = {
  user: User | null;
  activeTab: string;
  editionId: string;
};

export function AdminTabs({ user, activeTab, editionId }: AdminTabsProps) {
  const competitionData = useCompetitionData(user, editionId);

  const handleGenerateHeats = (orderedEvents: Event[], lanesPerHeat: number) => {
    competitionData.generateHeats(orderedEvents, lanesPerHeat);
  };

  if (competitionData.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500 gap-3 bg-white/50 rounded-xl border border-dashed">
        <Loader2 className="animate-spin text-primary" />
        <span className="font-medium">Initialisation des outils admin...</span>
      </div>
    );
  }

  return (
    <div className="animate-in slide-in-from-bottom-2 duration-300">
      {activeTab === 'registration' && (
        <RegistrationTab 
          {...competitionData} 
          onGenerateHeats={handleGenerateHeats} 
        />
      )}
      {activeTab === 'profiles' && (
        <SwimmerManagementTab 
          onUpdateProfile={competitionData.handleUpdateProfile}
          onDeleteProfile={competitionData.handleDeleteProfile}
          teamNames={competitionData.teamNames}
        />
      )}
      {activeTab === 'requests' && <ChangeRequestsAdminPanel />}
    </div>
  );
}
