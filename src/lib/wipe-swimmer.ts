/**
 * Official-only cascade delete of a swimmer identity across live + archive data.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { normalizeName } from '@/lib/utils';

const APP_ID = 'swim-meet-app';

/** Known seed fakes that polluted records (no real competitions). */
export const FICTITIOUS_WIPE_TARGETS = [
  { label: 'JONES ALICE', name: 'JONES ALICE' },
  { label: 'SMITH ALICE', name: 'SMITH ALICE' },
] as const;

export type WipeSwimmerResult = {
  profileId: string;
  displayName: string;
  deleted: {
    profile: boolean;
    performances: number;
    swimmers: number;
    heatsUpdated: number;
    results: number;
    attendance: boolean;
    changeRequests: number;
    archivesUpdated: number;
  };
};

function basePath() {
  return `artifacts/${APP_ID}`;
}

function namesMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return false;
  return normalizeName(a) === normalizeName(b);
}

async function commitInChunks(
  db: Firestore,
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
) {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK).forEach((op) => op(batch));
    await batch.commit();
  }
}

/**
 * Fully remove a swimmer by profile id (or normalized name id):
 * profile, performances, live inscriptions, heat seats, results,
 * attendance, change requests, and archive rankings/entries.
 */
export async function wipeSwimmerCompletely(
  db: Firestore,
  profileIdOrName: string
): Promise<WipeSwimmerResult> {
  const bp = basePath();
  const profileId = normalizeName(profileIdOrName);
  if (!profileId) {
    throw new Error('Identifiant nageur vide.');
  }

  const profileRef = doc(db, bp, 'profiles', profileId);
  const profileSnap = await getDoc(profileRef);
  const profileData = profileSnap.exists() ? profileSnap.data() : null;
  const displayName =
    (profileData?.name as string | undefined) ||
    `${profileData?.lastName || ''} ${profileData?.firstName || ''}`.trim() ||
    profileIdOrName;

  const nameCandidates = new Set<string>(
    [displayName, profileData?.name as string | undefined, profileIdOrName]
      .filter(Boolean)
      .map((n) => String(n))
  );

  const result: WipeSwimmerResult = {
    profileId,
    displayName,
    deleted: {
      profile: false,
      performances: 0,
      swimmers: 0,
      heatsUpdated: 0,
      results: 0,
      attendance: false,
      changeRequests: 0,
      archivesUpdated: 0,
    },
  };

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  // Performances by swimmerId
  const perfById = await getDocs(
    query(collection(db, bp, 'performances'), where('swimmerId', '==', profileId))
  );
  perfById.forEach((d) => {
    ops.push((b) => b.delete(d.ref));
    result.deleted.performances += 1;
  });

  // Performances by name (legacy / manual)
  const allPerfs = await getDocs(collection(db, bp, 'performances'));
  allPerfs.forEach((d) => {
    if (perfById.docs.some((x) => x.id === d.id)) return;
    const data = d.data() as { swimmerName?: string; swimmerId?: string };
    if (
      namesMatch(data.swimmerName, displayName) ||
      (data.swimmerId && normalizeName(data.swimmerId) === profileId)
    ) {
      ops.push((b) => b.delete(d.ref));
      result.deleted.performances += 1;
    }
  });

  // Live inscriptions
  const swimmerDocs: QueryDocumentSnapshot[] = [];
  const swimmersSnap = await getDocs(collection(db, bp, 'swimmers'));
  swimmersSnap.forEach((d) => {
    const s = d.data() as {
      name?: string;
      profileId?: string;
      firstName?: string;
      lastName?: string;
    };
    const full = `${s.lastName || ''} ${s.firstName || ''}`.trim();
    if (
      s.profileId === profileId ||
      namesMatch(s.name, displayName) ||
      namesMatch(full, displayName) ||
      [...nameCandidates].some((n) => namesMatch(s.name, n))
    ) {
      swimmerDocs.push(d);
      ops.push((b) => b.delete(d.ref));
      result.deleted.swimmers += 1;
    }
  });
  const swimmerIds = new Set(swimmerDocs.map((d) => d.id));

  // Heats + results
  const heatsSnap = await getDocs(collection(db, bp, 'heats'));
  const resultsSnap = await getDocs(collection(db, bp, 'results'));
  const resultIdsToDelete = new Set<string>();

  heatsSnap.forEach((hDoc) => {
    const heat = hDoc.data() as {
      swimmers?: Array<{ id?: string; name?: string }>;
    };
    const before = heat.swimmers || [];
    const after = before.filter(
      (s) =>
        !(
          (s.id && swimmerIds.has(s.id)) ||
          [...nameCandidates].some((n) => namesMatch(s.name, n)) ||
          namesMatch(s.name, displayName)
        )
    );
    if (after.length !== before.length) {
      const removed = before.filter((s) => !after.includes(s));
      removed.forEach((s) => {
        if (s.id) resultIdsToDelete.add(`${hDoc.id}-${s.id}`);
      });
      ops.push((b) => b.update(hDoc.ref, { swimmers: after }));
      result.deleted.heatsUpdated += 1;
    }
  });

  resultsSnap.forEach((rDoc) => {
    if (resultIdsToDelete.has(rDoc.id)) {
      ops.push((b) => b.delete(rDoc.ref));
      result.deleted.results += 1;
      return;
    }
    // Also catch result docs keyed with profile engagement ids we deleted
    for (const sid of swimmerIds) {
      if (rDoc.id.endsWith(`-${sid}`)) {
        ops.push((b) => b.delete(rDoc.ref));
        result.deleted.results += 1;
        break;
      }
    }
  });

  // Attendance
  const attRef = doc(db, bp, 'attendance', profileId);
  const attSnap = await getDoc(attRef);
  if (attSnap.exists()) {
    ops.push((b) => b.delete(attRef));
    result.deleted.attendance = true;
  }

  // Change requests
  const crSnap = await getDocs(collection(db, bp, 'changeRequests'));
  crSnap.forEach((d) => {
    const data = d.data() as { profileId?: string; name?: string; swimmerName?: string };
    if (
      data.profileId === profileId ||
      namesMatch(data.name, displayName) ||
      namesMatch(data.swimmerName, displayName)
    ) {
      ops.push((b) => b.delete(d.ref));
      result.deleted.changeRequests += 1;
    }
  });

  // Archives scrub
  const archivesSnap = await getDocs(collection(db, bp, 'archives'));
  archivesSnap.forEach((aDoc) => {
    const data = aDoc.data() as {
      data?: {
        swimmers?: Array<{ name?: string; firstName?: string; lastName?: string; id?: string }>;
        rankings?: Array<{ name?: string }>;
        swimmerPoints?: Array<{ name?: string; id?: string }>;
      };
    };
    const payload = data.data;
    if (!payload) return;

    let changed = false;
    const nextSwimmers = (payload.swimmers || []).filter((s) => {
      const full = `${s.lastName || ''} ${s.firstName || ''}`.trim();
      const drop =
        (s.id && swimmerIds.has(s.id)) ||
        namesMatch(s.name, displayName) ||
        namesMatch(full, displayName) ||
        [...nameCandidates].some((n) => namesMatch(s.name, n));
      if (drop) changed = true;
      return !drop;
    });
    const nextRankings = (payload.rankings || []).filter((r) => {
      const drop =
        namesMatch(r.name, displayName) ||
        [...nameCandidates].some((n) => namesMatch(r.name, n));
      if (drop) changed = true;
      return !drop;
    });
    const nextPoints = (payload.swimmerPoints || []).filter((p) => {
      const drop =
        namesMatch(p.name, displayName) ||
        [...nameCandidates].some((n) => namesMatch(p.name, n));
      if (drop) changed = true;
      return !drop;
    });

    if (changed) {
      ops.push((b) =>
        b.update(aDoc.ref, {
          data: {
            ...payload,
            swimmers: nextSwimmers,
            rankings: nextRankings,
            swimmerPoints: nextPoints,
          },
        })
      );
      result.deleted.archivesUpdated += 1;
    }
  });

  if (profileSnap.exists()) {
    ops.push((b) => b.delete(profileRef));
    result.deleted.profile = true;
  }

  if (ops.length === 0) {
    throw new Error(`Aucune donnée trouvée pour « ${displayName} ».`);
  }

  await commitInChunks(db, ops);
  return result;
}

/** Wipe every profile marked isTest, plus optional explicit name targets. */
export async function wipeTestAndNamedSwimmers(
  db: Firestore,
  extraNames: string[] = []
): Promise<{ wiped: WipeSwimmerResult[]; skipped: string[] }> {
  const bp = basePath();
  const pSnap = await getDocs(collection(db, bp, 'profiles'));
  const targets = new Map<string, string>();

  pSnap.forEach((d) => {
    const data = d.data() as { isTest?: boolean; name?: string };
    if (data.isTest === true) {
      targets.set(d.id, data.name || d.id);
    }
  });

  for (const name of extraNames) {
    const id = normalizeName(name);
    if (!id) continue;
    if (!targets.has(id)) targets.set(id, name);
  }

  const wiped: WipeSwimmerResult[] = [];
  const skipped: string[] = [];
  for (const [id, label] of targets) {
    try {
      wiped.push(await wipeSwimmerCompletely(db, id));
    } catch (e) {
      console.warn('wipe skipped', label, e);
      skipped.push(label);
    }
  }
  return { wiped, skipped };
}
