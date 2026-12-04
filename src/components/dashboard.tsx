
"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { Activity, Tv, Trophy } from 'lucide-react';
import { useUser } from '@/firebase';
import { OfficialTabs } from '@/components/official-tabs';
import { useOfficialMode } from '@/context/official-mode-context';
import { useSearchParams } from 'next/navigation';

type DashboardProps = {
  editionId: string;
}

function DashboardContent({ editionId }: DashboardProps) {
  const { user } = useUser();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState('direct');
  const { isOfficial } = useOfficialMode();

  // Listen to URL tab parameter for live tabs only
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab && ['heats', 'direct', 'results'].includes(tab)) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  const tabTriggers = [
    { id: 'direct', label: 'Direct', icon: Tv },
    { id: 'heats', label: 'Toutes les séries', icon: Activity },
    { id: 'results', label: 'Résultats', icon: Trophy },
  ];
  
  return (
    <div className="min-h-screen bg-gray-50 text-slate-900 pb-12 font-sans relative">
      
        {/* Sticky thumb-friendly mobile tabs */}
        <div className="sticky top-[100px] md:top-[72px] z-40 bg-gray-50/95 backdrop-blur-sm py-3 mb-4 md:mb-6 border-b border-gray-200 -mx-4 md:mx-0 px-4">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {tabTriggers.map(t => {
              const isActive = activeTab === t.id;
              const className = `px-4 py-2.5 rounded-full text-xs md:text-sm font-black flex items-center gap-2 whitespace-nowrap transition-all active:scale-95 ${
                isActive
                  ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20 scale-105'
                  : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
              }`;
              
              return (
                   <button key={t.id} onClick={() => setActiveTab(t.id)} className={className}>
                      <t.icon className={`w-4 h-4 ${isActive ? 'animate-pulse' : ''}`} /> 
                      {t.label}
                  </button>
              )
            })}
          </div>
        </div>
        
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 px-4">
          <OfficialTabs
            user={user}
            activeTab={activeTab}
            isOfficial={isOfficial}
            setActiveTab={setActiveTab}
            editionId={editionId}
          />
        </div>
    </div>
  );
}

export function Dashboard(props: DashboardProps) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Chargement du tableau de bord...</div>}>
      <DashboardContent {...props} />
    </Suspense>
  );
}
