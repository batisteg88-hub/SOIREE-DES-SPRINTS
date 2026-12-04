"use client";

import { useMemo, useCallback, useEffect, useState } from 'react';
import type { Swimmer, Team, EditionEvent, AppConfig, ArchivedCompetition } from '@/types';
import { useCollection, useFirestore, addDocumentNonBlocking, useDoc, setDocumentNonBlocking } from '@/firebase';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, query, orderBy, serverTimestamp, getDocs, where, doc, getDoc } from 'firebase/firestore';
import { showCustomAlert } from '@/lib/alerts';
import { normalizeName } from '@/lib/utils';
import type { User } from 'firebase/auth';

const appId = "swim-meet-app";

/**
 * Hydrates a swimmer object from Firestore data, ensuring firstName and lastName are present.
 * Strips account PII so guest archive lookups never surface emails/phones.
 */
const hydrateSwimmer = (data: any, id: string, opts?: { stripAccountPii?: boolean }): Swimmer => {
  let firstName = data.firstName || '';
  let lastName = data.lastName || '';
  let name = data.name || '';
  
  if (!firstName && !lastName && name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      lastName = parts[0] || '';
      firstName = parts.slice(1).join(' ') || '';
    } else {
      lastName = name;
      firstName = '';
    }
  }

  const {
    email: _email,
    phone: _phone,
    authUid: _authUid,
    authProvider: _authProvider,
    authVerified: _authVerified,
    authLinkedAt: _authLinkedAt,
    ...rest
  } = data || {};

  const base = opts?.stripAccountPii ? rest : data;
  
  return {
    ...base,
    id,
    firstName,
    lastName,
    name: name || `${lastName} ${firstName}`.trim(),
  };
};

function swimmerNormId(s: { name?: string; firstName?: string; lastName?: string }): string {
  const full =
    s.name ||
    `${(s.lastName || '').toUpperCase()} ${s.firstName || ''}`.trim();
  return normalizeName(full);
}

export const usePublicRegistrationData = (user: User | null) => {
  const db = useFirestore();
  // Club data (teams/events/swimmers) needs a password session (free self-registration OK).
  // Platform config/status is public so the homepage stays in sync with Gestion → Plateforme.
  const shouldFetchClub = !!db && !!user && !user.isAnonymous;
  const shouldFetchConfig = !!db;
  const basePath = `artifacts/${appId}`;
  const canReadProfiles = shouldFetchClub;

  const teamsQuery = useMemoFirebase(() => shouldFetchClub ? query(collection(db, basePath, 'teams')) : null, [shouldFetchClub, db, basePath]);
  const { data: teams, isLoading: teamsLoading } = useCollection<Team>(teamsQuery);
  
  const eventsQuery = useMemoFirebase(() => shouldFetchClub ? query(collection(db, basePath, 'events')) : null, [shouldFetchClub, db, basePath]);
  const { data: events, isLoading: eventsLoading } = useCollection<EditionEvent>(eventsQuery);

  const allSwimmersQuery = useMemoFirebase(() => shouldFetchClub ? query(collection(db, basePath, 'swimmers'), orderBy('createdAt', 'desc')) : null, [shouldFetchClub, db, basePath]);
  const { data: allSwimmersRaw, isLoading: isSwimmersLoading } = useCollection<any>(allSwimmersQuery);

  const clubSwimmers = useMemo(() => {
    if (!allSwimmersRaw) return [];
    return allSwimmersRaw.map(s => hydrateSwimmer(s, s.id));
  }, [allSwimmersRaw]);

  // Guests cannot list Firestore swimmers — restore the public board via Admin API.
  const [guestSwimmers, setGuestSwimmers] = useState<Swimmer[]>([]);

  useEffect(() => {
    if (shouldFetchClub) {
      setGuestSwimmers([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/public-inscriptions', { method: 'GET' });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          swimmers?: Array<{
            id: string;
            name?: string;
            team?: string;
            event?: string;
            firstName?: string;
            lastName?: string;
          }>;
        };
        if (cancelled) return;
        if (!res.ok || !json.ok || !Array.isArray(json.swimmers)) {
          setGuestSwimmers([]);
          return;
        }
        setGuestSwimmers(
          json.swimmers.map((s) =>
            hydrateSwimmer(
              {
                name: s.name,
                team: s.team,
                event: s.event,
                firstName: s.firstName,
                lastName: s.lastName,
                status: 'registered',
                entryTime: '',
                gender: 'X',
                category: '',
              },
              s.id,
              { stripAccountPii: true }
            )
          )
        );
      } catch {
        if (!cancelled) setGuestSwimmers([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shouldFetchClub]);

  const allSwimmers = shouldFetchClub ? clubSwimmers : guestSwimmers;

  const configDocRef = useMemoFirebase(() => shouldFetchConfig ? doc(db, basePath, 'config', 'status') : null, [shouldFetchConfig, db, basePath]);
  const { data: appConfig, isLoading: configLoading } = useDoc<AppConfig>(configDocRef);

  // Homepage only needs config; club collections may stay unloaded for guests.
  // Guest board loads in parallel and must not block the Inscription shell.
  const isLoading = configLoading || (shouldFetchClub && (teamsLoading || eventsLoading || isSwimmersLoading));
  const isRegistrationOpenManual = appConfig?.isRegistrationOpen ?? false;
  const registrationOpeningDate = appConfig?.registrationOpeningDate;
  const eventDate = appConfig?.eventDate || "2026-03-23T18:30:00";
  const editionNumber = appConfig?.editionNumber ?? 2;
  const seasonLabel = appConfig?.seasonLabel?.trim() || "2025 / 2026";
  const arrivalRecommendedTime = appConfig?.arrivalRecommendedTime;
  const arrivalLatestTime = appConfig?.arrivalLatestTime;
  const eventEndTime = appConfig?.eventEndTime;
  
  const handleAddTeam = useCallback(async (name: string): Promise<{success: boolean, name: string}> => {
    if (!db) return {success: false, name};
    const trimmedName = name.trim();
    if (!trimmedName || teams?.some(t => t.name === trimmedName)) {
        showCustomAlert("Équipe déjà existante.", "error");
        return {success: false, name};
    }
    const collectionRef = collection(db, basePath, 'teams');
    try {
        const newDoc = await addDocumentNonBlocking(collectionRef, { name: trimmedName });
        if(newDoc) {
          showCustomAlert(`Équipe "${trimmedName}" ajoutée.`, 'success');
          return {success: true, name: trimmedName};
        }
        return {success: false, name: ''};
    } catch (e) {
        console.error("Error adding team:", e);
        return {success: false, name: ''};
    }
  }, [db, teams, basePath]);

  const handleAddSwimmer = useCallback(async (
    swimmerData: Omit<Swimmer, 'id' | 'status'>,
    authLink?: { authUid: string; authProvider?: 'email' | 'google' | 'twitter' | null; email?: string | null }
  ): Promise<boolean> => {
    if (!db) return false;
    
    const q = query(collection(db, basePath, 'swimmers'), 
        where("name", "==", swimmerData.name),
        where("event", "==", swimmerData.event)
    );
    const querySnapshot = await getDocs(q);
    if (!querySnapshot.empty) {
        showCustomAlert("Déjà inscrit à cette épreuve.", 'warning');
        return false;
    }

    const profileId = normalizeName(swimmerData.name);
    const profileRef = doc(db, basePath, 'profiles', profileId);
    // Owner/official get only — skip quietly if not allowed yet.
    let profileSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
    let bestTimes: Record<string, string> = {};
    try {
      profileSnap = await getDoc(profileRef);
      if (profileSnap.exists()) {
        const pdata = profileSnap.data() as { bestTimes?: Record<string, string>; authUid?: string };
        bestTimes = pdata.bestTimes || {};
      }
    } catch {
      profileSnap = null;
    }

    // Inscription avec snapshot des records mais SANS mise à jour du profil record
    const swimmerPatch: Record<string, unknown> = {
      ...swimmerData,
      status: 'registered',
      createdAt: serverTimestamp(),
      bestTimes,
      profileId,
    };
    if (authLink?.authUid) {
      const existingAuthUid = profileSnap?.exists()
        ? (profileSnap.data() as { authUid?: string })?.authUid
        : undefined;
      if (!existingAuthUid || existingAuthUid === authLink.authUid) {
        swimmerPatch.authUid = authLink.authUid;
      }
    }
    addDocumentNonBlocking(collection(db, basePath, 'swimmers'), swimmerPatch);

    // Identité + lien compte e-mail si fourni (owner update / create after claim API).
    const profilePatch: Record<string, unknown> = {
      firstName: swimmerData.firstName,
      lastName: swimmerData.lastName,
      name: swimmerData.name,
      team: swimmerData.team,
      gender: swimmerData.gender,
      category: swimmerData.category,
      updatedAt: serverTimestamp(),
    };

    const existingProfileAuthUid = profileSnap?.exists()
      ? (profileSnap.data() as { authUid?: string })?.authUid
      : undefined;
    if (authLink?.authUid) {
      if (existingProfileAuthUid && existingProfileAuthUid !== authLink.authUid) {
        showCustomAlert('Ce profil est déjà lié à un autre compte. Inscription enregistrée sans rattachement.', 'warning');
      } else {
        profilePatch.authUid = authLink.authUid;
        profilePatch.authVerified = true;
        profilePatch.authLinkedAt = serverTimestamp();
        if (authLink.email) profilePatch.email = authLink.email;
        if (authLink.authProvider) profilePatch.authProvider = authLink.authProvider;
      }
    }

    try {
      setDocumentNonBlocking(profileRef, profilePatch, { merge: true });
    } catch (e) {
      console.warn('Profile merge skipped (permissions)', e);
    }

    return true;
  }, [db, basePath]);

  /** Public archives only — no profile emails/phones. */
  const findInArchives = useCallback(async (profileId: string): Promise<Swimmer | null> => {
    if (!db) return null;
    const archivesSnap = await getDocs(
      query(collection(db, basePath, 'archives'), orderBy('archivedAt', 'desc'))
    );
    for (const arch of archivesSnap.docs) {
      const data = arch.data() as ArchivedCompetition;
      const swimmers = data?.data?.swimmers || [];
      for (const s of swimmers) {
        if (swimmerNormId(s) === profileId) {
          return hydrateSwimmer(s, profileId, { stripAccountPii: true });
        }
      }
    }
    return null;
  }, [db, basePath]);

  type ClaimStatus = {
    found: boolean;
    claimed: boolean;
    identity?: {
      firstName?: string;
      lastName?: string;
      name?: string;
      team?: string;
      gender?: 'M' | 'F' | 'X';
      category?: string;
    };
  };

  /** Server lookup: claimed + safe identity. Never returns email/phone/uid. */
  const fetchClaimStatus = useCallback(async (profileId: string): Promise<ClaimStatus> => {
    try {
      const res = await fetch('/api/profile-claim-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId }),
      });
      if (res.status === 429) {
        showCustomAlert('Trop de recherches — réessayez dans quelques minutes.', 'warning');
        return { found: false, claimed: false };
      }
      if (!res.ok) return { found: false, claimed: false };
      const json = (await res.json()) as ClaimStatus & { ok?: boolean };
      return {
        found: !!json.found,
        claimed: !!json.claimed,
        identity: json.identity,
      };
    } catch {
      return { found: false, claimed: false };
    }
  }, []);

  const markClaimed = (swimmer: Swimmer): Swimmer =>
    ({
      ...swimmer,
      authVerified: true,
      // Sentinel for UI login gate only — never a real Firebase uid.
      authUid: '__claimed__',
    }) as Swimmer;
  
  const findSwimmerByName = useCallback(async (firstName: string, lastName: string): Promise<{ exact: Swimmer | null, suggestion: Swimmer | null }> => {
    if (!db) return { exact: null, suggestion: null };
    const fullName = `${lastName.toUpperCase()} ${firstName}`;
    const profileId = normalizeName(fullName);

    // Never client-get arbitrary profiles (PII). Use archives + rate-limited status API.
    const status = await fetchClaimStatus(profileId);
    const fromArchive = await findInArchives(profileId);

    if (fromArchive) {
      return {
        exact: status.claimed ? markClaimed(fromArchive) : fromArchive,
        suggestion: null,
      };
    }

    // Profile exists (claimed or not) without archive row — safe identity only.
    if (status.found) {
      const idn = status.identity || {};
      const gender = idn.gender === 'M' || idn.gender === 'F' ? idn.gender : 'X';
      const base: Swimmer = {
        id: profileId,
        firstName: idn.firstName || firstName,
        lastName: idn.lastName || lastName.toUpperCase(),
        name: idn.name || fullName.trim(),
        team: idn.team || 'Indépendant',
        gender,
        event: '',
        entryTime: '',
        category: idn.category || 'Étudiant',
        status: 'registered',
      };
      return {
        exact: status.claimed ? markClaimed(base) : base,
        suggestion: null,
      };
    }

    return { exact: null, suggestion: null };
  }, [db, findInArchives, fetchClaimStatus]);

  const teamNames = useMemo(() => teams?.map(t => t.name).sort() || [], [teams]);
  const eventNames = useMemo(() => events?.map(e => e.name).filter(name => !name.toLowerCase().includes('relais')).sort() || [], [events]);

  return {
    teamNames,
    eventNames,
    swimmers: allSwimmers || [],
    isLoading,
    isRegistrationOpenManual,
    registrationOpeningDate,
    eventDate,
    editionNumber,
    seasonLabel,
    arrivalRecommendedTime,
    arrivalLatestTime,
    eventEndTime,
    handleAddTeam,
    handleAddSwimmer,
    findSwimmerByName,
  };
};
