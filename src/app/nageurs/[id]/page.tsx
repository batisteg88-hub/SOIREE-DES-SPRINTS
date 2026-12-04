'use client';

import { useCollection, useFirestore, useUser } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, orderBy, query } from 'firebase/firestore';
import type { ArchivedCompetition, Performance, Profile, Swimmer } from '@/types';
import { PublicSwimmerProfile } from '@/components/profile/public-swimmer-profile';
import { usePublicProfileCards } from '@/hooks/use-public-profile-cards';
import { Loader2 } from 'lucide-react';

const appId = 'swim-meet-app';

export default function NageurProfilePage({ params }: { params: { id: string } }) {
  const { id } = params;
  const db = useFirestore();
  const { user } = useUser();
  const basePath = `artifacts/${appId}`;
  // Public like classements: archives / performances / swimmers.
  // Non-PII cards (photo, category) via public API; full profiles when signed in.
  const ready = !!db;
  const canReadProfiles = !!user && !user.isAnonymous;

  const archivesQuery = useMemoFirebase(
    () => (ready ? query(collection(db, basePath, 'archives'), orderBy('archivedAt', 'desc')) : null),
    [ready, db, basePath]
  );
  const performancesQuery = useMemoFirebase(
    () => (ready ? collection(db, basePath, 'performances') : null),
    [ready, db, basePath]
  );
  const profilesQuery = useMemoFirebase(
    () => (canReadProfiles ? collection(db, basePath, 'profiles') : null),
    [canReadProfiles, db, basePath]
  );
  const swimmersQuery = useMemoFirebase(
    () => (ready ? collection(db, basePath, 'swimmers') : null),
    [ready, db, basePath]
  );

  const { data: archives, isLoading: loadingArchives } = useCollection<ArchivedCompetition>(archivesQuery);
  const { data: performances, isLoading: loadingPerfs } = useCollection<Performance>(performancesQuery);
  const { data: firestoreProfiles, isLoading: loadingProfiles } = useCollection<Profile>(profilesQuery);
  const { data: currentSwimmers, isLoading: loadingSwimmers } = useCollection<Swimmer>(swimmersQuery);
  const { profiles, loading: loadingCards } = usePublicProfileCards(firestoreProfiles);

  if (!ready) {
    return (
      <div className="flex flex-col items-center justify-center p-12 min-h-96">
        <Loader2 className="w-12 h-12 text-slate-400 animate-spin" />
      </div>
    );
  }

  return (
    <PublicSwimmerProfile
      profileId={id}
      profiles={profiles}
      performances={performances}
      archives={archives}
      currentSwimmers={currentSwimmers}
      isLoading={
        loadingArchives ||
        loadingPerfs ||
        (canReadProfiles && loadingProfiles) ||
        loadingCards ||
        loadingSwimmers
      }
    />
  );
}
