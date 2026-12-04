
"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { Shield, Contact, Inbox } from 'lucide-react';
import { useUser } from '@/firebase';
import { AdminTabs } from '@/components/admin-tabs';
import { useOfficialMode } from '@/context/official-mode-context';
import { useSearchParams } from 'next/navigation';

type AdminDashboardProps = {
  editionId: string;
}

function AdminDashboardContent({ editionId }: AdminDashboardProps) {
  const { user } = useUser();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState('registration');
  const { isOfficial, isReady } = useOfficialMode();

  // Listen to URL tab parameter
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab && (tab === 'profiles' || tab === 'registration' || tab === 'requests')) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  const tabTriggers = [
    { id: 'registration', label: 'Gestion', icon: Shield },
    { id: 'requests', label: 'Demandes', icon: Inbox },
    { id: 'profiles', label: 'Profils', icon: Contact },
  ];

  if (!isReady) {
    return (
      <div className="p-12 text-center text-slate-500 font-bold">
        Vérification de l&apos;accès…
      </div>
    );
  }

  if (!isOfficial) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-200">
        <h2 className="text-xl font-bold text-slate-800">Accès Refusé</h2>
        <p className="text-slate-500 mt-2">Vous devez être en mode officiel pour accéder à cette page.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 text-slate-900 pb-12 font-sans relative">
      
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
          <AdminTabs
            user={user}
            activeTab={activeTab}
            editionId={editionId}
          />
        </div>
    </div>
  );
}

export function AdminDashboard(props: AdminDashboardProps) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Chargement de l'administration...</div>}>
      <AdminDashboardContent {...props} />
    </Suspense>
  );
}
