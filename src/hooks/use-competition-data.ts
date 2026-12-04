
"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ADD_NEW_EVENT_OPTION,
  ADD_NEW_TEAM_OPTION,
  GENDERS,
} from '@/lib/constants';
import { timeToSeconds, sanitizeTimeInput, normalizeName, normalizeEventName, canonicalEventName } from '@/lib/utils';
import {
  annotateHeatsWithRecords,
  annotateRankingsWithRecords,
  buildBaselineRecords,
  computeBrokenRecordStories,
  computeBrokenRecords,
  pointsRelativeToRecord,
  resolveRecordSecForPoints,
} from '@/lib/records';
import { canonicalizeAllEventSyntax } from '@/lib/canonicalize-events';
import {
  allocateHeatSizes,
  HEAT_LANE_HARD_CAP,
  HEAT_LANE_PRIORITIES,
} from '@/lib/heat-allocation';
import { showCustomAlert } from '@/lib/alerts';
import type {
  Swimmer, Team, EditionEvent, Heat, Ranking, TeamScore, SwimmerPoint, Profile, Performance, AppConfig, ArchivedCompetition
} from '@/types';
import { useCollection } from '@/firebase/firestore/use-collection';
import { useFirestore } from '@/firebase/provider';
import { useDoc } from '@/firebase/firestore/use-doc';
import { addDocumentNonBlocking, deleteDocumentNonBlocking, setDocumentNonBlocking, updateDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useMemoFirebase } from '@/firebase/memo';
import { collection, doc, writeBatch, getDocs, query, where, serverTimestamp, orderBy, getDoc, setDoc, updateDoc, deleteDoc, addDoc } from 'firebase/firestore';
import { downloadAsJSON } from '@/lib/export';

type User = {
  uid: string;
};

const appId = "swim-meet-app";

const hydrateSwimmer = (data: any, id: string): Swimmer => {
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
  
  return {
    ...data,
    id,
    firstName,
    lastName,
    name: name || `${lastName} ${firstName}`.trim(),
  };
};

export const useCompetitionData = (user: User | null, editionId: string | null) => {
  const db = useFirestore();
  // Password Firebase session required (no anonymous reads).
  const shouldFetch = !!db && !!user && !!editionId;
  const basePath = useMemo(() => editionId ? `artifacts/${appId}` : null, [editionId]);

  const configDocRef = useMemoFirebase(() => shouldFetch && basePath ? doc(db, basePath, 'config', 'status') : null, [shouldFetch, db, basePath]);
  const { data: appConfig, isLoading: configLoading } = useDoc<AppConfig>(configDocRef);

  const teamsQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'teams')) : null, [shouldFetch, db, basePath]);
  const { data: teams, isLoading: teamsLoading } = useCollection<Team>(teamsQuery);
  
  const eventsQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'events')) : null, [shouldFetch, db, basePath]);
  const { data: events, isLoading: eventsLoading } = useCollection<EditionEvent>(eventsQuery);

  const swimmersQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'swimmers'), orderBy('createdAt', 'desc')) : null, [shouldFetch, db, basePath]);
  const { data: swimmersRaw, isLoading: swimmersLoading } = useCollection<any>(swimmersQuery);

  const swimmers = useMemo(() => swimmersRaw ? swimmersRaw.map(s => hydrateSwimmer(s, s.id)) : null, [swimmersRaw]);

  const resultsQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'results')) : null, [shouldFetch, db, basePath]);
  const { data: results, isLoading: resultsLoading } = useCollection<any>(resultsQuery);
  
  const heatsQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'heats')) : null, [shouldFetch, db, basePath]);
  const { data: unsortedHeats, isLoading: heatsLoading } = useCollection<Heat>(heatsQuery);

  const archivesQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'archives'), orderBy('archivedAt', 'desc')) : null, [shouldFetch, db, basePath]);
  const { data: archives } = useCollection<ArchivedCompetition>(archivesQuery);

  const performancesQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'performances')) : null, [shouldFetch, db, basePath]);
  const { data: allPerformances } = useCollection<Performance>(performancesQuery);

  const profilesQuery = useMemoFirebase(() => shouldFetch && basePath ? query(collection(db, basePath, 'profiles')) : null, [shouldFetch, db, basePath]);
  const { data: allProfiles } = useCollection<Profile>(profilesQuery);
  
  const eventNames = useMemo(() => events?.map(e => e.name).sort() || [], [events]);
  const relayEvents = useMemo(() => events?.map(e => e.name).filter(name => name.toLowerCase().includes('relais')).sort() || [], [events]);
  const teamNames = useMemo(() => teams?.map(t => t.name).sort() || [], [teams]);

  const resultsMap = useMemo(() => {
    if (!results) return {};
    return results.reduce((acc: Record<string, string>, curr: { id: string; time: string; }) => {
        acc[curr.id] = curr.time;
        return acc;
    }, {});
  }, [results]);

  // Live board marks — used so profile.bestTimes updated by tonight's chrono
  // cannot freeze as "Record Historique à battre".
  const liveBaselineExclusions = useMemo(() => {
    if (!unsortedHeats?.length) return [];
    const out: { holderNorm: string; eventNorm: string; time: string }[] = [];
    unsortedHeats.forEach((h) => {
      const eventNorm = normalizeEventName(h.event);
      h.swimmers.forEach((s) => {
        const time = resultsMap[`${h.id}-${s.id}`];
        if (!time || time === 'AT') return;
        const holderNorm = normalizeName(s.name);
        if (!holderNorm || !eventNorm) return;
        out.push({ holderNorm, eventNorm, time });
      });
    });
    return out;
  }, [unsortedHeats, resultsMap]);

  // Full-site baseline (profiles + archives + performances). Tonight's automatic
  // live performances / polluted profile bestTimes are excluded. Freeze once
  // results exist so mid-session profile edits don't steal attribution — but
  // recover when a cleared/fake mark falls out of the live baseline.
  const liveBaselineSource = useMemo(() => {
    const eventDateStr = appConfig?.eventDate?.split('T')[0] || new Date().toISOString().split('T')[0];
    return buildBaselineRecords({
      archives,
      performances: allPerformances,
      profiles: allProfiles,
      eventDateStr,
      liveResults: liveBaselineExclusions,
    });
  }, [archives, allPerformances, allProfiles, appConfig, liveBaselineExclusions]);

  const [frozenBaseline, setFrozenBaseline] = useState<Record<string, { time: string; holder: string }> | null>(null);

  useEffect(() => {
    const hasLiveResults = Object.values(resultsMap).some(
      (t) => typeof t === 'string' && t.trim() !== ''
    );
    if (!hasLiveResults) {
      setFrozenBaseline(null);
      return;
    }
    setFrozenBaseline((prev) => {
      if (!prev) return liveBaselineSource;
      let changed = false;
      const next: Record<string, { time: string; holder: string }> = { ...prev };
      for (const key of Object.keys(next)) {
        const live = liveBaselineSource[key];
        const frozen = next[key];
        if (!live) {
          delete next[key];
          changed = true;
          continue;
        }
        const liveSec = timeToSeconds(live.time);
        const frozenSec = timeToSeconds(frozen.time);
        // Live slower / missing pollution → adopt cleaned historical.
        if (liveSec > frozenSec + 0.0005) {
          next[key] = live;
          changed = true;
        } else if (
          Math.abs(liveSec - frozenSec) < 0.0005 &&
          normalizeName(live.holder) !== normalizeName(frozen.holder)
        ) {
          next[key] = live;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [resultsMap, liveBaselineSource]);

  const baselineRecords = frozenBaseline ?? liveBaselineSource;

  const heats = useMemo(
    () => annotateHeatsWithRecords(unsortedHeats, resultsMap, baselineRecords),
    [unsortedHeats, resultsMap, baselineRecords]
  );

  const [activeHeatId, setActiveHeatId] = useState<string | null>(null);
  const [localHeats, setLocalHeats] = useState<Heat[]>([]);

  useEffect(() => {
    if (heats) {
        const visibleHeats = heats.filter((h: Heat) => h.swimmers.length > 0);
        const firstUnfinishedIndex = visibleHeats.findIndex((heat: Heat) => {
          const heatTotal = heat.swimmers.length;
          const heatDone = heat.swimmers.filter(sw => {
              const key = `${heat.id}-${sw.id}`;
              const result = resultsMap[key];
              return result && (result.trim() !== '' || result.toUpperCase() === 'AT');
          }).length;
          return heatDone < heatTotal;
        });

        const newHeats = heats.map((h: Heat, index: number) => {
            const total = h.swimmers.length;
            const done = h.swimmers.filter(s => {
                const resultKey = `${h.id}-${s.id}`;
                const result = resultsMap[resultKey];
                return result && (result.trim() !== '' || result.toUpperCase() === 'AT');
            }).length;
            let status: 'completed' | 'progress' | 'pending';
            if (done === total && total > 0) status = 'completed';
            else if (index === firstUnfinishedIndex) status = 'progress';
            else status = 'pending';
            const isCollapsed = status === 'completed';
            return { ...h, isCollapsed };
        });
        setLocalHeats(newHeats);
    }
  }, [heats, resultsMap]);
  
  const isLoading = useMemo(() => {
    if (!shouldFetch) return false;
    return teamsLoading || eventsLoading || swimmersLoading || resultsLoading || heatsLoading || configLoading;
  }, [shouldFetch, teamsLoading, eventsLoading, swimmersLoading, resultsLoading, heatsLoading, configLoading]);

  const toggleHeatCollapse = useCallback((id: string, forceOpen?: boolean) => {
    setLocalHeats(prev => prev.map(h => h.id === id ? { ...h, isCollapsed: forceOpen !== undefined ? !forceOpen : !h.isCollapsed } : h));
  }, []);

  const handleTimeEntry = useCallback(async (heatId: string, swimmerId: string, time: string, isFinal: boolean) => {
      if (!db || !isFinal || !basePath) return;
      const key = `${heatId}-${swimmerId}`;
      const cleanTime = sanitizeTimeInput(time);
      const docRef = doc(db, basePath, 'results', key);
      const heat = heats.find(h => h.id === heatId);
      const originalSwimmer = swimmers?.find(s => s.id === swimmerId);
      const profileId = originalSwimmer ? normalizeName(originalSwimmer.name) : '';
      const normalizedEvent = heat ? normalizeEventName(heat.event) : '';
      const perfId =
        originalSwimmer && heat
          ? normalizeName(`${originalSwimmer.name}-${normalizedEvent}-${heatId}`)
          : '';
      const perfRef = perfId ? doc(db, basePath, 'performances', perfId) : null;

      // Empty field = undo: remove result, performance, and fix bestTimes if needed.
      if (!cleanTime) {
        deleteDocumentNonBlocking(docRef);
        if (perfRef) deleteDocumentNonBlocking(perfRef);
        // Drop frozen historical so "Record Historique à battre" can recover
        // after a cancelled/test mark (rebuilds from cleaned live baseline).
        setFrozenBaseline(null);
        if (profileId && heat && originalSwimmer) {
          const profileRef = doc(db, basePath, 'profiles', profileId);
          const snap = await getDoc(profileRef);
          if (snap.exists()) {
            const currentData = snap.data();
            const currentBestTimes = { ...(currentData.bestTimes || {}) };
            const existingKey =
              Object.keys(currentBestTimes).find(
                (k) => normalizeEventName(k) === normalizedEvent
              ) || heat.event;
            // Recompute best for this event from remaining performances.
            try {
              const perfSnap = await getDocs(
                query(
                  collection(db, basePath, 'performances'),
                  where('swimmerId', '==', profileId)
                )
              );
              let best: string | null = null;
              perfSnap.forEach((p) => {
                if (p.id === perfId) return; // skip the one we just deleted
                const d = p.data();
                const eventFromPerf = normalizeEventName(
                  `${d.distance || ''} ${d.stroke || ''}`.trim()
                );
                if (eventFromPerf !== normalizedEvent) return;
                const t = String(d.time || '');
                if (!t || t === 'AT') return;
                if (!best || timeToSeconds(t) < timeToSeconds(best)) best = t;
              });
              if (best) currentBestTimes[existingKey] = best;
              else delete currentBestTimes[existingKey];
              setDocumentNonBlocking(
                profileRef,
                { bestTimes: currentBestTimes, updatedAt: serverTimestamp() },
                { merge: true }
              );
            } catch (e) {
              console.error('bestTimes recompute after clear failed', e);
            }
          }
        }
        return;
      }

      setDocumentNonBlocking(docRef, { time: cleanTime }, { merge: true });

      if (cleanTime !== 'AT' && heat && originalSwimmer && perfRef) {
          const raceDate = appConfig?.eventDate ? appConfig.eventDate.split('T')[0] : new Date().toISOString().split('T')[0];

          setDocumentNonBlocking(perfRef, {
            swimmerId: profileId,
            swimmerName: originalSwimmer.name,
            gender: originalSwimmer.gender,
            distance: heat.event.split(' ')[0] || '25m',
            stroke: heat.event.split(' ').slice(1).join(' ') || 'Nage Libre',
            time: cleanTime,
            date: raceDate,
            source: 'automatic',
            competitionName: "Soirée des Sprints",
            createdAt: serverTimestamp()
          }, { merge: true });

          const profileRef = doc(db, basePath, 'profiles', profileId);
          const snap = await getDoc(profileRef);
          if (snap.exists()) {
            const currentData = snap.data();
            const currentBestTimes = { ...(currentData.bestTimes || {}) };
            const existingKey = Object.keys(currentBestTimes).find(k => normalizeEventName(k) === normalizedEvent) || heat.event;
            const prevTime = currentBestTimes[existingKey];
            if (!prevTime || timeToSeconds(cleanTime) < timeToSeconds(prevTime)) {
              currentBestTimes[existingKey] = cleanTime;
              setDocumentNonBlocking(profileRef, { bestTimes: currentBestTimes, updatedAt: serverTimestamp() }, { merge: true });
            }
          }
      }
  }, [db, basePath, heats, swimmers, appConfig]);

  const handleAddTeam = useCallback(async (name: string): Promise<{success: boolean, name: string, id?: string}> => {
    if (!db || !basePath) return {success: false, name: ''};
    const trimmedName = name.trim();
    if (!trimmedName || teams?.some(t => t.name === trimmedName)) {
        showCustomAlert("Doublon ou vide.", "error");
        return {success: false, name: ''};
    }
    const newDocRef = await addDocumentNonBlocking(collection(db, basePath, 'teams'), { name: trimmedName });
    if (newDocRef) {
      showCustomAlert(`Équipe "${trimmedName}" ajoutée.`, 'success');
      return {success: true, name: trimmedName, id: (newDocRef as any).id};
    }
    return {success: false, name: ''};
  }, [db, teams, basePath]);

  const handleDeleteTeam = useCallback(async (id: string) => {
    if (db && basePath) deleteDocumentNonBlocking(doc(db, basePath, 'teams', id));
  }, [db, basePath]);

  const handleAddEvent = useCallback(async (name: string): Promise<boolean> => {
    if (!db || !basePath) return false;
    const trimmedName = canonicalEventName(name.trim()) || name.trim();
    if (!trimmedName || events?.some(e => normalizeEventName(e.name) === normalizeEventName(trimmedName))) {
        showCustomAlert("Doublon ou vide.", "error");
        return false;
    }
    addDocumentNonBlocking(collection(db, basePath, 'events'), { name: trimmedName });
    return true;
  }, [db, events, basePath]);

  const handleDeleteEvent = useCallback(async (id: string) => {
    if (db && basePath) deleteDocumentNonBlocking(doc(db, basePath, 'events', id));
  }, [db, basePath]);

  const handleAddSwimmer = useCallback(async (swimmerData: Omit<Swimmer, 'id' | 'status'>): Promise<boolean> => {
    if (!db || !basePath) return false;
    const profileId = normalizeName(swimmerData.name);
    const profileSnap = await getDoc(doc(db, basePath, 'profiles', profileId));
    let bestTimes = profileSnap.exists() ? (profileSnap.data().bestTimes || {}) : {};

    addDocumentNonBlocking(collection(db, basePath, 'swimmers'), {
      ...swimmerData,
      status: 'registered',
      createdAt: serverTimestamp(),
      bestTimes,
      profileId,
    });
    
    setDocumentNonBlocking(doc(db, basePath, 'profiles', profileId), {
      firstName: swimmerData.firstName, lastName: swimmerData.lastName, name: swimmerData.name,
      team: swimmerData.team, gender: swimmerData.gender, category: swimmerData.category,
      updatedAt: serverTimestamp(), isTest: swimmerData.isTest || false
    }, { merge: true });
    return true;
  }, [db, basePath]);
  
  const handleUpdateSwimmer = useCallback(async (id: string, data: Partial<Swimmer>) => {
    if (!db || !swimmers || !basePath) return;
    const originalSwimmer = swimmers.find(s => s.id === id);
    if (!originalSwimmer) return;
    const { entryTime, ...identityData } = data;
    const identityFields = ['team', 'category', 'gender', 'firstName', 'lastName', 'name'];
    const hasIdentityChange = Object.keys(identityData).some(key => identityFields.includes(key));
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, basePath, 'swimmers', id), data);
      if (hasIdentityChange) {
        const identityUpdate: any = {};
        identityFields.forEach(f => { if ((identityData as any)[f] !== undefined) identityUpdate[f] = (identityData as any)[f]; });
        const qSnap = await getDocs(query(collection(db, basePath, 'swimmers'), where("name", "==", originalSwimmer.name)));
        qSnap.forEach(dS => { if (dS.id !== id) batch.update(dS.ref, identityUpdate); });
        batch.set(doc(db, basePath, 'profiles', normalizeName(originalSwimmer.name)), { ...identityUpdate, updatedAt: serverTimestamp() }, { merge: true });
      }
      await batch.commit();
      showCustomAlert("Modification enregistrée.", "success");
    } catch (e) {
      console.error("Error updating swimmer:", e);
      showCustomAlert("Erreur.", "error");
    }
  }, [db, swimmers, basePath]);

  const handleUpdateSwimmersTeam = useCallback(async (swimmerIds: string[], newTeam: string) => {
    if (!db || !swimmers || swimmerIds.length === 0 || !basePath) return;
    try {
        const batch = writeBatch(db);
        const uniqueNames = new Set<string>();
        swimmerIds.forEach(id => { const s = swimmers.find(s => s.id === id); if (s) uniqueNames.add(s.name); });
        const qSnap = await getDocs(query(collection(db, basePath, 'swimmers'), where("name", "in", Array.from(uniqueNames))));
        qSnap.forEach(dS => batch.update(dS.ref, { team: newTeam }));
        await batch.commit();
        uniqueNames.forEach(name => setDocumentNonBlocking(doc(db, basePath, 'profiles', normalizeName(name)), { team: newTeam, updatedAt: serverTimestamp() }, { merge: true }));
    } catch (e) {
      console.error("Error updating swimmers team:", e);
      showCustomAlert("Erreur lors de la mise à jour des équipes.", "error");
    }
  }, [db, swimmers, basePath]);

  const handleDeleteSwimmer = useCallback(async (id: string) => {
    if (db && basePath) deleteDocumentNonBlocking(doc(db, basePath, 'swimmers', id));
  }, [db, basePath]);

  const handleDeleteMultipleSwimmers = useCallback(async (ids: string[]) => {
    if (!db || !basePath || ids.length === 0) return;
    const batch = writeBatch(db);
    ids.forEach(id => batch.delete(doc(db, basePath, 'swimmers', id)));
    await batch.commit();
  }, [db, basePath]);

  const generateHeats = useCallback(async (orderedEvents?: EditionEvent[], lanesPerHeat = 6) => {
    if (!db || !swimmers || !orderedEvents || !basePath) return;
    const softMax = Math.min(Math.max(2, lanesPerHeat || 6), HEAT_LANE_HARD_CAP);
    const batch = writeBatch(db);
    (await getDocs(collection(db, basePath, 'heats'))).forEach(d => batch.delete(d.ref));
    (await getDocs(collection(db, basePath, 'results'))).forEach(d => batch.delete(d.ref));
    orderedEvents.forEach((event, eventIndex) => {
        ['F', 'M'].forEach(gender => {
            let sForEv = swimmers.filter(s =>
                    s.event === event.name &&
                    s.gender === gender &&
                    s.status !== 'dns' &&
                    s.status !== 'dq' &&
                    !s.name.toLowerCase().includes('relais')
                )
                .map(s => ({ ...s, tS: timeToSeconds(s.entryTime) })).sort((a, b) => b.tS - a.tS); 
            if (sForEv.length === 0) return;
            // Soft max may be exceeded when fixing a size-1 remainder; hard cap = 6 lanes.
            const hSizes = allocateHeatSizes(sForEv.length, softMax, HEAT_LANE_HARD_CAP);
            let ptr = 0;
            hSizes.forEach((size, i) => {
                const batchS = sForEv.slice(ptr, ptr + size).sort((a, b) => a.tS - b.tS);
                ptr += size;
                const heatId = doc(collection(db, "heats")).id;
                batch.set(doc(db, basePath, 'heats', heatId), {
                    id: heatId, number: i + 1, event: event.name, gender: gender,
                    swimmers: batchS.map((s, idx) => ({ 
                        ...s, lane: HEAT_LANE_PRIORITIES[idx % HEAT_LANE_PRIORITIES.length]
                    })),
                    eventGlobalSortOrder: eventIndex,
                });
            });
        });
    });
    await batch.commit();
  }, [db, swimmers, basePath]);

  const handleRegisterAndCreateRelayHeat = async (relayInfo: { event: string; team: string; gender: 'M' | 'F' | 'X' }, newEventName: string, newTeamName: string) => {
      if (!db || !heats || !events || !basePath) return;
      let { event: evToSub, team: tToSub } = relayInfo;
      if (relayInfo.event === ADD_NEW_EVENT_OPTION && await handleAddEvent(newEventName)) evToSub = newEventName;
      if (relayInfo.team === ADD_NEW_TEAM_OPTION) { const res = await handleAddTeam(newTeamName); if (res.success) tToSub = res.name; }
      const relayName = `Relais '${tToSub}' '${({M:"Messieurs",F:"Dames",X:"Mixte"}[relayInfo.gender])}'`;
      const sRef = await addDocumentNonBlocking(collection(db, basePath, 'swimmers'), {
          firstName:'Relais',lastName:tToSub,name:relayName,team:tToSub,gender:relayInfo.gender,category:'Relais',event:evToSub,entryTime:'',status:'registered',createdAt:serverTimestamp()
      });
      if (!sRef) return;
      const hForEv = heats.filter(h => h.event === evToSub && h.gender === relayInfo.gender);
      const maxH = hForEv.reduce((m, h) => Math.max(m, h.number), 0);
      const hId = doc(collection(db, 'heats')).id;
      setDocumentNonBlocking(doc(db, basePath, 'heats', hId), {
          id:hId,number:maxH+1,event:evToSub,gender:relayInfo.gender,isCollapsed:false,eventGlobalSortOrder:99,
          swimmers:[{id:(sRef as any).id,name:relayName,team:tToSub,gender:relayInfo.gender,event:evToSub,lane:3}]
      }, { merge: true });
  };

  const clearHeats = useCallback(async () => {
    if (!db || !basePath) return;
    const batch = writeBatch(db);
    (await getDocs(collection(db, basePath, 'heats'))).forEach(d => batch.delete(d.ref));
    (await getDocs(collection(db, basePath, 'results'))).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }, [db, basePath]);

  const clearSwimmers = useCallback(async () => {
    if (!db || !basePath) return;
    const batch = writeBatch(db);
    (await getDocs(collection(db, basePath, 'swimmers'))).forEach(d => batch.delete(d.ref));
    await clearHeats();
    await batch.commit(); 
  }, [db, clearHeats, basePath]);

  const handleSeedSwimmers = useCallback(async () => {
      if (!db || !events || events.length === 0) return;
      const fNs = ["Alice", "Bob", "Charlie", "Diana", "Ethan"];
      const lNs = ["SMITH", "JOHNSON", "WILLIAMS", "BROWN", "JONES"];
      const localEvents = events?.map(e => e.name) || [];
      for (let i = 0; i < 30; i++) {
          const fN = fNs[Math.floor(Math.random() * fNs.length)], lN = lNs[Math.floor(Math.random() * lNs.length)];
          const name = `${lN} ${fN}`, team = teamNames[Math.floor(Math.random() * teamNames.length)] || "Indépendant";
          await handleAddSwimmer({ firstName: fN, lastName: lN, name, team, gender: GENDERS[Math.floor(Math.random() * GENDERS.length)], event: localEvents[Math.floor(Math.random() * localEvents.length)], entryTime: (Math.random()*20+20).toFixed(2), category: "Étudiant", isTest: true } as any);
      }
  }, [db, events, teamNames, handleAddSwimmer]);

  const rankings = useMemo<Ranking[]>(() => {
      if (!swimmers || !resultsMap || !heats) return [];
      const perfsMap = new Map<string, Ranking>();
      heats.forEach(h => h.swimmers.forEach(sIH => {
          const res = resultsMap[`${h.id}-${sIH.id}`];
          if (res && res !== '' && res !== 'AT') {
              const resSec = timeToSeconds(res), oS = swimmers.find(s => s.id === sIH.id);
              if (oS) {
                  const key = `${oS.id}-${h.event}`, ex = perfsMap.get(key);
                  if (!ex || resSec < ex.finalTimeSec) perfsMap.set(key, { ...oS, event: h.event, finalTimeSec: resSec, finalTimeStr: res, points: 0 });
              }
          }
      }));
      const finalR: Ranking[] = [];
      const perfsByEvG = new Map<string, Ranking[]>();
      Array.from(perfsMap.values()).forEach(p => {
          const k = `${p.event}-${p.gender}`;
          if (!perfsByEvG.has(k)) perfsByEvG.set(k, []);
          perfsByEvG.get(k)!.push(p);
      });
      perfsByEvG.forEach((g) => {
          g.sort((a, b) => a.finalTimeSec - b.finalTimeSec);
          if (g[0]?.finalTimeSec > 0) {
            const recordSec = resolveRecordSecForPoints(
              g[0].event,
              g[0].gender,
              g[0].finalTimeSec,
              baselineRecords
            );
            finalR.push(
              ...g.map((s) => ({
                ...s,
                points: pointsRelativeToRecord(recordSec, s.finalTimeSec),
              }))
            );
          } else finalR.push(...g);
      });
      return annotateRankingsWithRecords(finalR, baselineRecords);
  }, [swimmers, resultsMap, heats, baselineRecords]);

  const brokenRecords = useMemo(
    () => computeBrokenRecords(rankings, baselineRecords),
    [rankings, baselineRecords]
  );

  const brokenRecordStories = useMemo(
    () =>
      computeBrokenRecordStories({
        heats: localHeats.length ? localHeats : heats,
        rankings,
        baselineRecords,
      }),
    [localHeats, heats, rankings, baselineRecords]
  );

  const { swimmerPoints, teamScores } = useMemo(() => {
      if (!swimmers) return { swimmerPoints: [], teamScores: [] };
      const pointsPerS: Record<string, number> = {};
      rankings.forEach(r => { if (r.points > 0) pointsPerS[normalizeName(r.name)] = (pointsPerS[normalizeName(r.name)] || 0) + r.points; });
      const fSP: SwimmerPoint[] = Array.from(new Map(swimmers.filter(s => !s.name.toLowerCase().includes('relais')).map(s => [normalizeName(s.name), s])).values())
        .map(s => ({ id: s.id, name: s.name, team: s.team, gender: s.gender, category: s.category, totalPoints: pointsPerS[normalizeName(s.name)] || 0 }))
        .sort((a, b) => b.totalPoints - a.totalPoints);
      const scoresPerT: Record<string, number> = {};
      fSP.forEach(s => { if (s.team !== 'Indépendant') scoresPerT[s.team] = (scoresPerT[s.team] || 0) + s.totalPoints; });
      return { swimmerPoints: fSP, teamScores: Object.entries(scoresPerT).map(([team, score]) => ({ team, score })).sort((a, b) => b.score - a.score) };
  }, [swimmers, rankings]);
  
  const findSwimmerByName = useCallback(async (fN: string, lN: string): Promise<Swimmer | null> => {
    if (!db || !basePath) return null;
    const snap = await getDoc(doc(db, basePath, 'profiles', normalizeName(`${lN} ${fN}`)));
    return snap.exists() ? hydrateSwimmer(snap.data(), snap.id) : null;
  }, [db, basePath]);

  const handleExportAllData = useCallback(() => {
    if (!isLoading && basePath) downloadAsJSON({ teams, events, swimmers, heats, results, rankings, teamScores, swimmerPoints, timestamp: new Date().toISOString() }, `comp_data_${editionId}.json`);
  }, [isLoading, teams, events, swimmers, heats, results, rankings, teamScores, swimmerPoints, editionId, basePath]);

  const handleArchiveAndReset = useCallback(async () => {
      if (!db || !basePath || isLoading) return;
      // Ensure we have an eventDate for metadata connection
      const finalEventDate = appConfig?.eventDate || new Date().toISOString();
      
      await addDoc(collection(db, basePath, 'archives'), {
          name: `Soirée des Sprints - ${new Date().toLocaleDateString('fr-FR')}`, 
          archivedAt: serverTimestamp(),
          eventDate: finalEventDate, 
          data: { teams, events, swimmers, heats, results, rankings, teamScores, swimmerPoints }
      });
      await clearSwimmers();
  }, [db, basePath, isLoading, teams, events, swimmers, heats, results, rankings, teamScores, swimmerPoints, clearSwimmers, appConfig]);

  const handleToggleRegistration = useCallback((isOpen: boolean) => {
    if (db && basePath) setDocumentNonBlocking(doc(db, basePath, 'config', 'status'), { isRegistrationOpen: isOpen }, { merge: true });
  }, [db, basePath]);

  const handleUpdateOpeningDate = useCallback((date: string) => {
    if (db && basePath) setDocumentNonBlocking(doc(db, basePath, 'config', 'status'), { registrationOpeningDate: date }, { merge: true });
  }, [db, basePath]);

  const handleUpdateEventDate = useCallback((date: string) => {
    if (db && basePath) setDocumentNonBlocking(doc(db, basePath, 'config', 'status'), { eventDate: date }, { merge: true });
  }, [db, basePath]);

  const handleUpdateEditionNumber = useCallback((editionNumber: number) => {
    if (db && basePath && Number.isFinite(editionNumber) && editionNumber > 0) {
      setDocumentNonBlocking(doc(db, basePath, 'config', 'status'), { editionNumber }, { merge: true });
    }
  }, [db, basePath]);

  const handleUpdateSeasonLabel = useCallback((seasonLabel: string) => {
    const trimmed = seasonLabel.trim();
    if (db && basePath && trimmed) {
      setDocumentNonBlocking(doc(db, basePath, 'config', 'status'), { seasonLabel: trimmed }, { merge: true });
    }
  }, [db, basePath]);

  const handleUpdateEventSchedule = useCallback(
    (schedule: {
      arrivalRecommendedTime: string;
      arrivalLatestTime: string;
      eventEndTime: string;
    }) => {
      if (!db || !basePath) return;
      setDocumentNonBlocking(
        doc(db, basePath, 'config', 'status'),
        {
          arrivalRecommendedTime: schedule.arrivalRecommendedTime,
          arrivalLatestTime: schedule.arrivalLatestTime,
          eventEndTime: schedule.eventEndTime,
        },
        { merge: true }
      );
    },
    [db, basePath]
  );

  const handlePurgeTestProfiles = useCallback(async () => {
    if (!db || !basePath) return;
    try {
      const { wipeTestAndNamedSwimmers, FICTITIOUS_WIPE_TARGETS } = await import(
        '@/lib/wipe-swimmer'
      );
      const { wiped, skipped } = await wipeTestAndNamedSwimmers(
        db,
        FICTITIOUS_WIPE_TARGETS.map((t) => t.name)
      );
      if (wiped.length === 0 && skipped.length === 0) {
        showCustomAlert('Aucun profil de test à purger.', 'warning');
        return;
      }
      showCustomAlert(
        `${wiped.length} nageur(s) fictif(s) effacé(s)${skipped.length ? ` · ${skipped.length} ignoré(s)` : ''}.`,
        'success'
      );
    } catch (e) {
      console.error(e);
      showCustomAlert('Échec de la purge des tests.', 'error');
    }
  }, [db, basePath]);

  const handleWipeSwimmerCompletely = useCallback(
    async (profileIdOrName: string) => {
      if (!db || !basePath) return;
      const { wipeSwimmerCompletely } = await import('@/lib/wipe-swimmer');
      const res = await wipeSwimmerCompletely(db, profileIdOrName);
      const parts = [
        res.deleted.profile ? 'profil' : null,
        res.deleted.performances ? `${res.deleted.performances} perf.` : null,
        res.deleted.swimmers ? `${res.deleted.swimmers} inscription(s)` : null,
        res.deleted.heatsUpdated ? `${res.deleted.heatsUpdated} série(s)` : null,
        res.deleted.archivesUpdated ? `${res.deleted.archivesUpdated} archive(s)` : null,
      ].filter(Boolean);
      showCustomAlert(
        `« ${res.displayName} » supprimé${parts.length ? ` (${parts.join(', ')})` : ''}.`,
        'success'
      );
    },
    [db, basePath]
  );

  const handleWipeFictitiousAlices = useCallback(async () => {
    if (!db || !basePath) return;
    try {
      const { wipeSwimmerCompletely, FICTITIOUS_WIPE_TARGETS } = await import(
        '@/lib/wipe-swimmer'
      );
      const done: string[] = [];
      for (const t of FICTITIOUS_WIPE_TARGETS) {
        try {
          const res = await wipeSwimmerCompletely(db, t.name);
          done.push(res.displayName);
        } catch (e) {
          console.warn('Fictitious wipe miss', t.name, e);
        }
      }
      if (done.length === 0) {
        showCustomAlert('JONES ALICE / SMITH ALICE introuvables (déjà absents ?).', 'warning');
        return;
      }
      showCustomAlert(`Fictifs effacés : ${done.join(' · ')}.`, 'success');
    } catch (e) {
      console.error(e);
      showCustomAlert('Impossible d’effacer les nageurs fictifs.', 'error');
    }
  }, [db, basePath]);

  const handleSyncProfilesFromArchives = useCallback(async () => {
    if (!db || !basePath) return;
    showCustomAlert("Synchronisation profonde...", "warning");
    try {
      await canonicalizeAllEventSyntax(db);
    } catch (e) {
      console.warn("Canonicalize before sync failed:", e);
    }
    const pMap = new Map<string, any>();
    (await getDocs(collection(db, basePath, 'profiles'))).forEach(d => pMap.set(d.id, d.data()));
    (await getDocs(collection(db, basePath, 'archives'))).forEach(d => {
      (d.data().data?.rankings || []).forEach((r: any) => {
        if (r.name.toLowerCase().includes('relais') || !r.finalTimeStr) return;
        const id = normalizeName(r.name), p = pMap.get(id) || { name: r.name, bestTimes: {} };
        const canon = canonicalEventName(r.event);
        const exK = Object.keys(p.bestTimes || {}).find(ek => normalizeEventName(ek) === normalizeEventName(canon)) || canon;
        const nextBest = { ...(p.bestTimes || {}) };
        if (exK !== canon && nextBest[exK]) {
          if (!nextBest[canon] || timeToSeconds(nextBest[exK]) < timeToSeconds(nextBest[canon])) {
            nextBest[canon] = nextBest[exK];
          }
          delete nextBest[exK];
        }
        if (!nextBest[canon] || timeToSeconds(r.finalTimeStr) < timeToSeconds(nextBest[canon])) {
          nextBest[canon] = r.finalTimeStr;
        }
        pMap.set(id, { ...p, bestTimes: nextBest });
      });
    });
    const batch = writeBatch(db);
    pMap.forEach((data, id) => batch.set(doc(db, basePath, 'profiles', id), { ...data, updatedAt: serverTimestamp() }));
    await batch.commit();
    showCustomAlert("Base de données synchronisée.", 'success');
  }, [db, basePath]);

  const handleCanonicalizeEvents = useCallback(async () => {
    if (!db) return;
    try {
      showCustomAlert("Normalisation des épreuves…", "warning");
      const stats = await canonicalizeAllEventSyntax(db);
      showCustomAlert(
        `Épreuves unifiées : ${stats.archivesUpdated} archive(s), ${stats.profilesUpdated} profil(s), ${stats.performancesUpdated} perf(s), ${stats.eventsRemoved} doublon(s) retiré(s).`,
        "success"
      );
    } catch (e) {
      console.error(e);
      showCustomAlert("Erreur lors de la normalisation des épreuves.", "error");
    }
  }, [db]);

  const handleUpdateProfile = useCallback(async (oldP: Profile, nD: Partial<Profile>) => {
    if (!db || !basePath) return;
    const nName = (nD.firstName || nD.lastName) ? `${(nD.lastName || oldP.lastName).toUpperCase()} ${nD.firstName || oldP.firstName}`.trim() : (nD.name || oldP.name);
    const nId = normalizeName(nName), oId = oldP.id, isR = nId !== oId;
    const batch = writeBatch(db);
    if (isR) { batch.set(doc(db, basePath, 'profiles', nId), { ...oldP, ...nD, id: nId, name: nName, updatedAt: serverTimestamp() }); batch.delete(doc(db, basePath, 'profiles', oId)); }
    else batch.update(doc(db, basePath, 'profiles', oId), { ...nD, name: nName, updatedAt: serverTimestamp() });
    (await getDocs(query(collection(db, basePath, 'swimmers'), where('name', '==', oldP.name)))).forEach(d => batch.update(d.ref, { firstName: nD.firstName || oldP.firstName, lastName: nD.lastName || oldP.lastName, name: nName, team: nD.team || oldP.team, gender: nD.gender || oldP.gender, category: nD.category || oldP.category }));
    await batch.commit();
    showCustomAlert("Identité propagée.", "success");
  }, [db, basePath]);

  const handleDeleteProfile = useCallback(
    async (id: string) => {
      await handleWipeSwimmerCompletely(id);
    },
    [handleWipeSwimmerCompletely]
  );

  return {
    teams: teams || null, events: events || null, swimmers: swimmers || null, heats: localHeats, isLoading, activeHeatId, rankings, brokenRecords, brokenRecordStories, swimmerPoints, teamScores, eventNames, relayEvents, teamNames, results: resultsMap, appConfig, historyRecords: baselineRecords,
    handleTimeEntry, handleAddTeam, handleDeleteTeam, handleAddEvent, handleDeleteEvent, handleAddSwimmer, handleUpdateSwimmer, handleUpdateSwimmersTeam, handleDeleteSwimmer, handleDeleteMultipleSwimmers, generateHeats, setActiveHeatId, toggleHeatCollapse, handleRegisterAndCreateRelayHeat, clearHeats, clearSwimmers, handleSeedSwimmers, findSwimmerByName, handleExportAllData, handleArchiveAndReset, handleToggleRegistration, handleUpdateOpeningDate, handleUpdateEventDate, handleUpdateEditionNumber, handleUpdateSeasonLabel, handleUpdateEventSchedule, handlePurgeTestProfiles, handleWipeSwimmerCompletely, handleWipeFictitiousAlices, handleSyncProfilesFromArchives, handleCanonicalizeEvents, handleUpdateProfile, handleDeleteProfile,
  };
};
