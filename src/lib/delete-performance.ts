import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { normalizeEventName, normalizeName, timeToSeconds } from '@/lib/utils';

const APP_ID = 'swim-meet-app';

/**
 * Delete a performance and recompute the swimmer profile bestTimes for that event.
 * Used by admin undo from profile history / Gestion.
 */
export async function deletePerformanceAndRecomputeBest(
  db: Firestore,
  performanceId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const base = `artifacts/${APP_ID}`;
  const perfRef = doc(db, base, 'performances', performanceId);
  const snap = await getDoc(perfRef);
  if (!snap.exists()) {
    return { ok: false, error: 'Performance introuvable.' };
  }
  const data = snap.data();
  const distance = String(data.distance || '');
  const stroke = String(data.stroke || '');
  const eventNorm = normalizeEventName(`${distance} ${stroke}`.trim());
  const profileId =
    String(data.swimmerId || '') ||
    (data.swimmerName ? normalizeName(String(data.swimmerName)) : '');

  await deleteDoc(perfRef);

  if (!profileId || !eventNorm) {
    return { ok: true };
  }

  const profileRef = doc(db, base, 'profiles', profileId);
  const profileSnap = await getDoc(profileRef);
  if (!profileSnap.exists()) {
    return { ok: true };
  }

  const currentBestTimes = {
    ...((profileSnap.data()?.bestTimes as Record<string, string>) || {}),
  };
  const existingKey =
    Object.keys(currentBestTimes).find(
      (k) => normalizeEventName(k) === eventNorm
    ) || `${distance} ${stroke}`.trim();

  const perfSnap = await getDocs(
    query(collection(db, base, 'performances'), where('swimmerId', '==', profileId))
  );
  let best: string | null = null;
  perfSnap.forEach((p) => {
    if (p.id === performanceId) return;
    const d = p.data();
    const fromPerf = normalizeEventName(
      `${d.distance || ''} ${d.stroke || ''}`.trim()
    );
    if (fromPerf !== eventNorm) return;
    const t = String(d.time || '');
    if (!t || t === 'AT') return;
    if (!best || timeToSeconds(t) < timeToSeconds(best)) best = t;
  });

  // Also match performances keyed only by name (legacy)
  if (data.swimmerName) {
    const byName = await getDocs(
      query(
        collection(db, base, 'performances'),
        where('swimmerName', '==', String(data.swimmerName))
      )
    );
    byName.forEach((p) => {
      if (p.id === performanceId) return;
      const d = p.data();
      const fromPerf = normalizeEventName(
        `${d.distance || ''} ${d.stroke || ''}`.trim()
      );
      if (fromPerf !== eventNorm) return;
      const t = String(d.time || '');
      if (!t || t === 'AT') return;
      if (!best || timeToSeconds(t) < timeToSeconds(best)) best = t;
    });
  }

  if (best) currentBestTimes[existingKey] = best;
  else delete currentBestTimes[existingKey];

  await setDoc(
    profileRef,
    { bestTimes: currentBestTimes, updatedAt: new Date().toISOString() },
    { merge: true }
  );

  return { ok: true };
}

/**
 * Official: erase a Meilleurs temps entry (orphan/stale profile.bestTimes).
 * Clears the profile key, deletes matching Live/Manuel performances for that
 * event+time, then recomputes bestTimes from what remains. Archives untouched.
 */
export async function clearProfileBestTime(
  db: Firestore,
  opts: {
    profileId: string;
    eventLabel: string;
    time?: string;
    swimmerName?: string;
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const base = `artifacts/${APP_ID}`;
  const eventNorm = normalizeEventName(opts.eventLabel);
  if (!eventNorm) {
    return { ok: false, error: 'Épreuve invalide.' };
  }

  const candidates = Array.from(
    new Set(
      [opts.profileId, normalizeName(opts.profileId), normalizeName(opts.swimmerName || '')].filter(
        Boolean
      )
    )
  );

  let profileRef = null as ReturnType<typeof doc> | null;
  let profileSnap = null as Awaited<ReturnType<typeof getDoc>> | null;
  for (const id of candidates) {
    const ref = doc(db, base, 'profiles', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      profileRef = ref;
      profileSnap = snap;
      break;
    }
  }
  if (!profileRef || !profileSnap?.exists()) {
    return { ok: false, error: 'Profil introuvable.' };
  }

  const profileData = (profileSnap.data() || {}) as {
    bestTimes?: Record<string, string>;
    name?: string;
    firstName?: string;
    lastName?: string;
  };
  const currentBestTimes: Record<string, string> = {
    ...(profileData.bestTimes || {}),
  };
  const existingKey = Object.keys(currentBestTimes).find(
    (k) => normalizeEventName(k) === eventNorm
  );
  const clearedTime =
    (existingKey ? currentBestTimes[existingKey] : undefined) || opts.time || '';

  if (existingKey) {
    delete currentBestTimes[existingKey];
  } else if (!opts.time) {
    return { ok: false, error: 'Aucun record à supprimer pour cette épreuve.' };
  }

  const profileId = profileSnap.id;
  const swimmerName =
    opts.swimmerName ||
    String(profileData.name || '') ||
    `${profileData.lastName || ''} ${profileData.firstName || ''}`.trim();

  const seenPerfIds = new Set<string>();
  const remainingTimes: string[] = [];

  const considerPerf = async (qField: 'swimmerId' | 'swimmerName', qValue: string) => {
    if (!qValue) return;
    const snap = await getDocs(
      query(collection(db, base, 'performances'), where(qField, '==', qValue))
    );
    for (const p of snap.docs) {
      if (seenPerfIds.has(p.id)) continue;
      seenPerfIds.add(p.id);
      const d = p.data();
      const fromPerf = normalizeEventName(
        `${d.distance || ''} ${d.stroke || ''}`.trim()
      );
      if (fromPerf !== eventNorm) continue;
      const t = String(d.time || '');
      if (!t || t === 'AT') continue;
      const matchesCleared =
        !!clearedTime &&
        Math.abs(timeToSeconds(t) - timeToSeconds(clearedTime)) < 0.0005;
      if (matchesCleared || (clearedTime && t === clearedTime)) {
        await deleteDoc(p.ref);
        continue;
      }
      remainingTimes.push(t);
    }
  };

  await considerPerf('swimmerId', profileId);
  if (swimmerName) await considerPerf('swimmerName', swimmerName);

  let best: string | null = null;
  remainingTimes.forEach((t) => {
    if (!best || timeToSeconds(t) < timeToSeconds(best)) best = t;
  });
  if (best) {
    const restoreKey = existingKey || opts.eventLabel;
    currentBestTimes[restoreKey] = best;
  }

  await setDoc(
    profileRef,
    { bestTimes: currentBestTimes, updatedAt: new Date().toISOString() },
    { merge: true }
  );

  return { ok: true };
}
