'use client';

import { useState, useEffect } from 'react';
import { Loader2, Ban, Timer } from 'lucide-react';
import { PublicRegistrationTab } from '@/components/public-registration-tab';
import { usePublicRegistrationData } from '@/hooks/use-public-registration-data';
import { useUser } from '@/firebase';
import { useOfficialMode } from '@/context/official-mode-context';
import { CountdownTimer } from '@/components/countdown-timer';
import { RegistrationReminderButtons } from '@/components/registration-reminder-buttons';

export default function InscriptionPage() {
  const { user } = useUser();
  const { isOfficial } = useOfficialMode();
  const publicData = usePublicRegistrationData(user);
  
  const [isAfterOpeningDate, setIsAfterOpeningDate] = useState(false);

  useEffect(() => {
    if (!publicData.registrationOpeningDate) return;

    const checkOpening = () => {
      const now = new Date();
      const opening = new Date(publicData.registrationOpeningDate!);
      setIsAfterOpeningDate(now >= opening);
    };

    checkOpening();
    const interval = setInterval(checkOpening, 1000);
    return () => clearInterval(interval);
  }, [publicData.registrationOpeningDate]);

  const canRegister = publicData.isRegistrationOpenManual || isAfterOpeningDate || isOfficial;

  return (
    <div className="py-8">
      {publicData.isLoading ? (
        <div className="flex h-64 items-center justify-center text-slate-500 gap-2">
          <Loader2 className="animate-spin" />
          <span>Chargement des données...</span>
        </div>
      ) : canRegister ? (
        <PublicRegistrationTab {...publicData} swimmers={publicData.swimmers} />
      ) : (
         <div className="container mx-auto p-4 md:p-8">
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white p-12 text-center min-h-[500px] shadow-sm">
                <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center mb-6">
                  <Timer className="w-10 h-10 text-blue-600 animate-pulse" />
                </div>
                <h2 className="text-3xl font-black text-slate-800 mb-2">Bientôt l'heure de plonger !</h2>
                <p className="text-slate-500 max-w-md mx-auto mb-8 font-medium">
                    Les inscriptions pour la <span className="text-blue-600 font-bold">Soirée des Sprints</span> ne sont pas encore ouvertes. Elles débuteront automatiquement à la date indiquée ci-dessous.
                </p>
                
                {publicData.registrationOpeningDate ? (
                    <div className="w-full max-w-xl bg-slate-900 p-8 rounded-3xl border border-slate-800 shadow-2xl">
                        <p className="text-xs font-bold text-blue-300 uppercase tracking-[0.2em] mb-6">Ouverture des inscriptions dans</p>
                        <CountdownTimer targetDate={publicData.registrationOpeningDate} />
                    </div>
                ) : (
                    <div className="p-6 bg-slate-100 rounded-xl text-slate-500 italic">
                        Date d'ouverture non programmée.
                    </div>
                )}

                {publicData.registrationOpeningDate && (
                  <RegistrationReminderButtons
                    date={publicData.registrationOpeningDate}
                    kind="registration"
                    variant="light"
                    className="mt-8 max-w-xl"
                  />
                )}

                <div className="mt-12 flex items-center gap-2 text-sm text-slate-400">
                  <Ban className="w-4 h-4" />
                  <span>Accès public restreint jusqu'à l'ouverture</span>
                </div>
            </div>
        </div>
      )}
    </div>
  );
}
