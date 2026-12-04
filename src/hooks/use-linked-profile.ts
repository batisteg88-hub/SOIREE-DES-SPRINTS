'use client';

import { useCallback, useMemo, useRef } from 'react';
import {
  collection,
  query,
  where,
} from 'firebase/firestore';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { useCollection } from '@/firebase/firestore/use-collection';
import { useMemoFirebase } from '@/firebase/memo';
import type { AuthProviderId, Profile } from '@/types';
import { normalizeName } from '@/lib/utils';

const appId = 'swim-meet-app';

export type ClaimProfileSeed = {
  firstName?: string;
  lastName?: string;
  name?: string;
  team?: string;
  gender?: 'M' | 'F' | 'X';
  category?: string;
  bestTimes?: Record<string, string>;
};

/**
 * Linked SDS profile for a Firebase email/password account.
 * Anonymous Firebase sessions (official mode) are ignored for swimmer identity.
 * Profile PII lookups/claims go through Admin APIs (no arbitrary client gets).
 */
export function useLinkedProfile() {
  const db = useFirestore();
  const auth = useAuth();
  const { user: firebaseUser, isUserLoading } = useUser();
  const basePath = `artifacts/${appId}`;
  /** Tickets from authenticated /api/profile-claim-status lookups, keyed by profileId. */
  const claimTicketsRef = useRef<Map<string, string>>(new Map());

  const isAuthenticated = !!firebaseUser && !firebaseUser.isAnonymous;
  const authUid = isAuthenticated ? firebaseUser!.uid : null;
  const authProvider: AuthProviderId | null = isAuthenticated ? 'email' : null;

  const linkedQuery = useMemoFirebase(() => {
    if (!db || !authUid) return null;
    return query(collection(db, basePath, 'profiles'), where('authUid', '==', authUid));
  }, [db, basePath, authUid]);

  const { data: linkedProfiles, isLoading: loadingLinked } = useCollection<Profile>(linkedQuery);
  const linkedProfile = useMemo(() => linkedProfiles?.[0] || null, [linkedProfiles]);

  const findProfileByName = useCallback(
    async (firstName: string, lastName: string): Promise<Profile | null> => {
      const profileId = normalizeName(`${lastName.toUpperCase()} ${firstName}`.trim());
      try {
        let idToken: string | undefined;
        if (firebaseUser && !firebaseUser.isAnonymous) {
          try {
            idToken = await firebaseUser.getIdToken();
          } catch {
            /* guest lookup still OK */
          }
        }
        const res = await fetch('/api/profile-claim-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileId, ...(idToken ? { idToken } : {}) }),
        });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          found?: boolean;
          claimed?: boolean;
          identity?: Partial<Profile>;
          claimTicket?: string;
        };
        if (!json.found) {
          claimTicketsRef.current.delete(profileId);
          return null;
        }
        if (json.claimTicket) {
          claimTicketsRef.current.set(profileId, json.claimTicket);
        } else {
          claimTicketsRef.current.delete(profileId);
        }
        const idn = json.identity || {};
        const gender = idn.gender === 'M' || idn.gender === 'F' ? idn.gender : undefined;
        return {
          id: profileId,
          firstName: idn.firstName || firstName,
          lastName: idn.lastName || lastName.toUpperCase(),
          name: idn.name || `${lastName.toUpperCase()} ${firstName}`.trim(),
          team: idn.team || 'Indépendant',
          gender: gender || 'M',
          category: idn.category || 'Étudiant',
          // Sentinel only — never a real uid / never email from this API.
          ...(json.claimed ? { authVerified: true, authUid: '__claimed__' } : {}),
        };
      } catch {
        return null;
      }
    },
    [firebaseUser]
  );

  const claimProfile = useCallback(
    async (
      profileId: string,
      seed?: ClaimProfileSeed
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!firebaseUser || firebaseUser.isAnonymous) {
        return { ok: false, error: 'Connectez-vous avec votre e-mail d’abord.' };
      }

      try {
        // Force refresh so a just-clicked verification link is visible to Admin.
        await firebaseUser.reload();
        if (!firebaseUser.emailVerified) {
          return {
            ok: false,
            error:
              'Vérifiez votre e-mail (lien reçu à l’inscription) avant de rattacher un profil nageur.',
          };
        }
        const idToken = await firebaseUser.getIdToken(true);
        const claimTicket = claimTicketsRef.current.get(profileId);
        const res = await fetch('/api/profile-claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            profileId,
            seed,
            ...(claimTicket ? { claimTicket } : {}),
          }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) {
          return { ok: false, error: json.error || 'Impossible de rattacher ce profil.' };
        }
        claimTicketsRef.current.delete(profileId);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Impossible de rattacher ce profil.' };
      }
    },
    [firebaseUser]
  );

  return {
    auth,
    firebaseUser: isAuthenticated ? firebaseUser : null,
    user: isAuthenticated
      ? {
          uid: authUid!,
          email: firebaseUser!.email,
          displayName: firebaseUser!.displayName,
          photoURL: firebaseUser!.photoURL,
        }
      : null,
    isUserLoading,
    isAuthenticated,
    authProvider,
    linkedProfile,
    isProfileValidated: !!linkedProfile?.authVerified || !!linkedProfile?.authUid,
    loadingLinked,
    findProfileByName,
    claimProfile,
  };
}
