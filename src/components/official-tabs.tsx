
"use client";

import React from 'react';
import { useCompetitionData } from '@/hooks/use-competition-data';
import { Loader2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Event } from '@/types';
import { HeatsTab } from '@/components/heats-tab';
import { DirectTab } from '@/components/direct-tab';
import { ResultsTab } from '@/components/results-tab';

function TabLoader({ label }: { label: string }) {
  return (
    <div className="flex h-48 items-center justify-center text-slate-400 gap-2 border-2 border-dashed rounded-xl bg-white/50">
      <Loader2 className="animate-spin w-5 h-5 text-primary" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

type OfficialTabsProps = {
  user: User | null;
  activeTab: string;
  isOfficial: boolean;
  setActiveTab: (tab: string) => void;
  editionId: string;
};

export function OfficialTabs({ user, activeTab, isOfficial, setActiveTab, editionId }: OfficialTabsProps) {
  const competitionData = useCompetitionData(user, editionId);

  const handleGenerateHeats = (orderedEvents: Event[], lanesPerHeat: number) => {
    competitionData.generateHeats(orderedEvents, lanesPerHeat);
    setActiveTab('heats');
  };
  
  const onGenerateHeatsFromHeatsTab = () => {
    handleGenerateHeats(competitionData.events || [], 6);
  };

  if (competitionData.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500 gap-3 bg-white/50 rounded-xl border border-dashed">
        <Loader2 className="animate-spin text-primary" />
        <span className="font-medium">Initialisation de la compétition...</span>
      </div>
    );
  }

  return (
    <div className="animate-in slide-in-from-bottom-2 duration-300">
      {activeTab === 'heats' && (
        <HeatsTab 
          {...competitionData} 
          setActiveHeatId={competitionData.setActiveHeatId} 
          isOfficial={isOfficial} 
          onGenerateHeats={onGenerateHeatsFromHeatsTab} 
        />
      )}
      {activeTab === 'direct' && (
        <DirectTab 
          {...competitionData} 
          isOfficial={isOfficial} 
          onGenerateHeats={onGenerateHeatsFromHeatsTab} 
        />
      )}
      {activeTab === 'results' && (
        <ResultsTab 
          {...competitionData} 
          isOfficial={isOfficial} 
        />
      )}
    </div>
  );
}
