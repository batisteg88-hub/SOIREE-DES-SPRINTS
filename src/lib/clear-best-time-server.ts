import type {
  DocumentReference,
  DocumentSnapshot,
  Firestore,
} from 'firebase-admin/firestore';
import { normalizeEventName, normalizeName, timeToSeconds } from '@/lib/utils';

const APP_ID = 'swim-meet-app';

function sameTime(a: string, b: string): boolean {
  if (!a || !b || a === 'AT' || b === 'AT') return false;
  if (a === b) return true;
  const sa = timeToSeconds(a);
  const sb = timeToSeconds(b);
  if (!Number.isFinite(sa) || !Number.isFinite(sb)) return false;
  return Math.abs(sa - sb) < 0.05;
}

/**
 * Admin SDK: erase a Meilleurs temps entry for good.
 * - Clears matching profile.bestTimes keys
 * - Deletes Live/Manuel performances for that event+time
 * - Writes excludedBestTimes so archive-sourced PBs cannot reappear on refresh
 */
export async function clearBestTimeAdmin(
  db: Firestore,
  opts: {
    profileId: string;
    eventLabel: string;
    time?: string;
    swimmerName?: string;
  }
): Promise<
  | {
      ok: true;
      profileId: string;
      clearedKey: string | null;
      deletedPerformances: number;
      restoredBest: string | null;
      excluded: boolean;
    }
  | { ok: false; error: string }
> {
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

  let profileRef: DocumentReference | null = null;
  let profileSnap: DocumentSnapshot | null = null;

  for (const id of candidates) {
    const ref = db.doc(`artifacts/${APP_ID}/profiles/${id}`);
    const snap = await ref.get();
    if (snap.exists) {
      profileRef = ref;
      profileSnap = snap;
      break;
    }
  }

  if (!profileSnap?.exists && opts.swimmerName) {
    const name = opts.swimmerName.trim();
    const byName = await db
      .collection(`artifacts/${APP_ID}/profiles`)
      .where('name', '==', name)
      .limit(5)
      .get();
    if (!byName.empty) {
      profileSnap = byName.docs[0]!;
      profileRef = profileSnap.ref;
    } else {
      const normWanted = normalizeName(name);
      const all = await db.collection(`artifacts/${APP_ID}/profiles`).limit(800).get();
      for (const d of all.docs) {
        const data = d.data() || {};
        const full =
          String(data.name || '') ||
          `${data.lastName || ''} ${data.firstName || ''}`.trim();
        if (normalizeName(full) === normWanted || normalizeName(d.id) === normWanted) {
          profileSnap = d;
          profileRef = d.ref;
          break;
        }
      }
    }
  }

  if (!profileRef || !profileSnap?.exists) {
    return { ok: false, error: 'Profil introuvable.' };
  }

  const profileData = (profileSnap.data() || {}) as {
    bestTimes?: Record<string, string>;
    excludedBestTimes?: Record<string, string>;
    name?: string;
    firstName?: string;
    lastName?: string;
  };
  const currentBestTimes: Record<string, string> = {
    ...(profileData.bestTimes || {}),
  };
  const excludedBestTimes: Record<string, string> = {
    ...(profileData.excludedBestTimes || {}),
  };

  // Remove every bestTimes key for this event (and any key holding the cleared time).
  const matchingKeys = Object.keys(currentBestTimes).filter(
    (k) => normalizeEventName(k) === eventNorm
  );
  const clearedTime =
    opts.time ||
    (matchingKeys[0] ? currentBestTimes[matchingKeys[0]] : '') ||
    '';

  if (!matchingKeys.length && !opts.time) {
    return { ok: false, error: 'Aucun record à supprimer pour cette épreuve.' };
  }

  for (const k of matchingKeys) {
    delete currentBestTimes[k];
  }
  // Also drop any other key whose value equals the cleared mark for this event label.
  for (const [k, t] of Object.entries({ ...currentBestTimes })) {
    if (clearedTime && sameTime(t, clearedTime) && normalizeEventName(k) === eventNorm) {
      delete currentBestTimes[k];
    }
  }

  const clearedKey = matchingKeys[0] || null;
  const profileId = profileSnap.id;
  const swimmerName =
    opts.swimmerName ||
    String(profileData.name || '') ||
    `${profileData.lastName || ''} ${profileData.firstName || ''}`.trim();

  const seen = new Set<string>();
  const remainingTimes: string[] = [];
  let deletedPerformances = 0;

  const consider = async (field: 'swimmerId' | 'swimmerName', value: string) => {
    if (!value) return;
    const snap = await db
      .collection(`artifacts/${APP_ID}/performances`)
      .where(field, '==', value)
      .get();
    for (const p of snap.docs) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const d = p.data() || {};
      const fromPerf = normalizeEventName(
        `${d.distance || ''} ${d.stroke || ''}`.trim()
      );
      if (fromPerf !== eventNorm) continue;
      const t = String(d.time || '');
      if (!t || t === 'AT') continue;
      if (clearedTime && sameTime(t, clearedTime)) {
        await p.ref.delete();
        deletedPerformances += 1;
        continue;
      }
      remainingTimes.push(t);
    }
  };

  await consider('swimmerId', profileId);
  if (swimmerName) await consider('swimmerName', swimmerName);

  // Persist exclusion so archives cannot resurrect this PB on refresh.
  if (clearedTime) {
    excludedBestTimes[eventNorm] = clearedTime;
  } else {
    excludedBestTimes[eventNorm] = '*';
  }

  let best: string | null = null;
  for (const t of remainingTimes) {
    if (clearedTime && sameTime(t, clearedTime)) continue;
    if (!best || timeToSeconds(t) < timeToSeconds(best)) best = t;
  }
  if (best) {
    currentBestTimes[clearedKey || opts.eventLabel] = best;
  }

  await profileRef.set(
    {
      bestTimes: currentBestTimes,
      excludedBestTimes,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return {
    ok: true,
    profileId,
    clearedKey,
    deletedPerformances,
    restoredBest: best,
    excluded: true,
  };
}
