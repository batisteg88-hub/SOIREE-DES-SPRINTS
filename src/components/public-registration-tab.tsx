'use client';

import { Loader2, UserPlus } from 'lucide-react';
import type { Swimmer } from '@/types';
import { useLinkedProfile } from '@/hooks/use-linked-profile';
import { AuthConnexionPanel } from '@/components/auth-connexion-panel';
import { VerifiedRegistrationPanel } from '@/components/verified-registration-panel';
import { InscriptionsBoard } from '@/components/inscriptions-board';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type PublicRegistrationTabProps = {
  teamNames: string[];
  eventNames: string[];
  swimmers: Swimmer[];
  handleAddTeam: (name: string) => Promise<{ success: boolean; name: string }>;
  handleAddSwimmer: (
    swimmer: Omit<Swimmer, 'id' | 'status'>,
    authLink?: {
      authUid: string;
      authProvider?: 'email' | 'google' | 'twitter' | null;
      email?: string | null;
    }
  ) => Promise<boolean>;
  findSwimmerByName: (
    firstName: string,
    lastName: string
  ) => Promise<{ exact: Swimmer | null; suggestion: Swimmer | null }>;
};

/**
 * Inscription: account create / login + rattacher ou créer un profil,
 * then engage on events. Public board of inscrits always visible.
 */
export function PublicRegistrationTab({
  eventNames,
  handleAddSwimmer,
  swimmers,
}: PublicRegistrationTabProps) {
  const {
    isAuthenticated,
    isProfileValidated,
    linkedProfile,
    loadingLinked,
    user,
    authProvider,
  } = useLinkedProfile();

  if (loadingLinked && isAuthenticated) {
    return (
      <div className="container mx-auto px-4 md:px-8 py-16 flex items-center justify-center gap-2 text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin" />
        Chargement de votre profil…
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 md:px-8 py-4 md:py-8 space-y-6">
      {isProfileValidated && linkedProfile ? (
        <VerifiedRegistrationPanel
          linkedProfile={linkedProfile}
          eventNames={eventNames}
          swimmers={swimmers}
          authLink={
            user?.uid
              ? { authUid: user.uid, authProvider, email: user.email }
              : undefined
          }
          handleAddSwimmer={handleAddSwimmer}
        />
      ) : (
        <Card className="bg-white p-4 md:p-6 shadow-sm border-slate-200 rounded-xl">
          <CardHeader className="p-0 mb-4 md:mb-6">
            <CardTitle className="text-xl md:text-2xl flex items-center gap-2 text-slate-800">
              <UserPlus className="w-6 h-6 text-blue-600" />
              Inscription
            </CardTitle>
            <p className="text-sm text-slate-500 mt-2">
              Créez un compte pour rattacher un profil existant ou en ouvrir un
              nouveau — ou connectez-vous si votre fiche est déjà synchronisée.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <AuthConnexionPanel
              embedded
              className="!rounded-2xl !border-slate-200 !shadow-none !bg-slate-50/80"
            />
          </CardContent>
        </Card>
      )}

      <InscriptionsBoard swimmers={swimmers} />
    </div>
  );
}
