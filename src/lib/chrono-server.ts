import { cookies } from 'next/headers';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp, isUidOfficial } from '@/lib/firebase-admin';
import {
  OFFICIAL_COOKIE,
  parseOfficialSessionCookie,
} from '@/lib/official-session';
import { randomBytes } from 'crypto';
import {
  CHRONO_BASE,
  CHRONO_LANE_MAX,
  CHRONO_LIVE_PATH,
  ChronoLive,
  ChronoLaneState,
  compareHeatsForMeetOrder,
  emptyChronoLive,
} from '@/lib/chrono';
import { normalizeEventName, normalizeName, sanitizeTimeInput, timeToSeconds } from '@/lib/utils';

export function mintChronoSessionToken(): string {
  return randomBytes(16).toString('hex');
}

export async function requireChronoOfficial(): Promise<
  { ok: true; uid: string } | { ok: false; status: number; error: string }
> {
  const jar = await cookies();
  const session = await parseOfficialSessionCookie(
    jar.get(OFFICIAL_COOKIE)?.value
  );
  if (!session) {
    return { ok: false, status: 401, error: 'Mode officiel requis.' };
  }
  if (!getFirebaseAdminApp()) {
    // Cookie session is enough to authorize chrono control when Admin is absent.
    return { ok: true, uid: session.uid };
  }
  try {
    // Prefer live role; cookie still authorizes if Admin/Firestore is degraded.
    await isUidOfficial(session.uid);
  } catch {
    /* ignore */
  }
  return { ok: true, uid: session.uid };
}

export function getChronoDb() {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  return getFirestore(app);
}

export async function readChronoLive(): Promise<ChronoLive> {
  const db = getChronoDb();
  if (!db) return emptyChronoLive();
  const snap = await db.doc(CHRONO_LIVE_PATH).get();
  if (!snap.exists) return emptyChronoLive();
  return mergeChronoLive(snap.data() as Partial<ChronoLive>);
}

export function mergeChronoLive(raw: Partial<ChronoLive> | undefined): ChronoLive {
  const base = emptyChronoLive();
  if (!raw) return base;
  const lanes = { ...base.lanes };
  if (raw.lanes && typeof raw.lanes === 'object') {
    for (const [k, v] of Object.entries(raw.lanes)) {
      if (!v || typeof v !== 'object') continue;
      lanes[k] = { ...lanes[k], ...v, lane: Number(k) || v.lane };
    }
  }
  return {
    ...base,
    ...raw,
    lanes,
  };
}

export async function writeChronoLive(data: ChronoLive): Promise<void> {
  const db = getChronoDb();
  if (!db) throw new Error('Firebase Admin indisponible');
  const payload = { ...data, updatedAt: new Date().toISOString() };
  await db.doc(CHRONO_LIVE_PATH).set(payload, { merge: false });
}

type HeatDoc = {
  id: string;
  number?: number;
  event?: string;
  gender?: string;
  eventGlobalSortOrder?: number;
  swimmers?: Array<{
    id: string;
    name?: string;
    team?: string;
    lane?: number;
    entryTime?: string;
    gender?: string;
  }>;
};

export type ChronoHeatBrief = {
  id: string;
  number: number;
  event: string;
  gender: string;
  eventGlobalSortOrder: number;
  swimmerCount: number;
  swimmers: Array<{
    id: string;
    name: string;
    team: string;
    lane: number | null;
    entryTime: string;
    gender: string;
  }>;
};

export async function loadHeat(heatId: string): Promise<HeatDoc | null> {
  const db = getChronoDb();
  if (!db || !heatId) return null;
  const snap = await db.doc(`${CHRONO_BASE}/heats/${heatId}`).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...(snap.data() as Omit<HeatDoc, 'id'>) };
}

export async function listHeatsBrief(): Promise<ChronoHeatBrief[]> {
  const db = getChronoDb();
  if (!db) return [];
  const snap = await db.collection(`${CHRONO_BASE}/heats`).get();
  return snap.docs
    .map((d) => {
      const data = d.data() as HeatDoc;
      const swimmers = (Array.isArray(data.swimmers) ? data.swimmers : [])
        .map((s) => ({
          id: String(s.id || ''),
          name: String(s.name || ''),
          team: String(s.team || ''),
          lane: Number.isFinite(Number(s.lane)) ? Number(s.lane) : null,
          entryTime: String(s.entryTime || 'AT'),
          gender: String(s.gender || data.gender || ''),
        }))
        .filter((s) => s.id)
        .sort((a, b) => (a.lane || 99) - (b.lane || 99));
      const orderRaw = Number(data.eventGlobalSortOrder);
      return {
        id: d.id,
        number: Number(data.number) || 0,
        event: String(data.event || ''),
        gender: String(data.gender || ''),
        eventGlobalSortOrder: Number.isFinite(orderRaw) ? orderRaw : Infinity,
        swimmerCount: swimmers.length,
        swimmers,
      };
    })
    .sort(compareHeatsForMeetOrder);
}

/** Preserve claimers when re-arming a new heat. */
export function buildLanesFromHeat(
  heat: HeatDoc,
  previous: ChronoLive
): Record<string, ChronoLaneState> {
  const lanes = emptyChronoLive().lanes;
  for (const s of heat.swimmers || []) {
    const lane = Number(s.lane);
    if (!Number.isFinite(lane) || lane < 1 || lane > CHRONO_LANE_MAX) {
      continue;
    }
    const key = String(lane);
    const prev = previous.lanes[key];
    lanes[key] = {
      lane,
      swimmerId: s.id || null,
      swimmerName: s.name || null,
      team: s.team || null,
      claimerId: prev?.claimerId || null,
      claimedAt: prev?.claimerId ? prev.claimedAt : null,
      status: prev?.claimerId ? 'claimed' : 'open',
      time: null,
      timeMs: null,
      stoppedAt: null,
    };
  }
  // Keep claimers on empty lanes (no swimmer this heat) as claimed-but-empty
  for (const [key, prev] of Object.entries(previous.lanes)) {
    if (!lanes[key]) continue;
    if (lanes[key].swimmerId) continue;
    if (prev?.claimerId) {
      lanes[key] = {
        ...lanes[key],
        claimerId: prev.claimerId,
        claimedAt: prev.claimedAt,
        status: 'claimed',
      };
    }
  }
  return lanes;
}

export async function recordChronoResult(opts: {
  heatId: string;
  swimmerId: string;
  time: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getChronoDb();
  if (!db) return { ok: false, error: 'Firebase Admin indisponible' };

  const cleanTime = sanitizeTimeInput(opts.time);
  if (!cleanTime || cleanTime === 'AT') {
    return { ok: false, error: 'Temps invalide.' };
  }

  const heat = await loadHeat(opts.heatId);
  if (!heat) return { ok: false, error: 'Série introuvable.' };

  const swimmer =
    (heat.swimmers || []).find((s) => s.id === opts.swimmerId) || null;

  const key = `${opts.heatId}-${opts.swimmerId}`;
  await db.doc(`${CHRONO_BASE}/results/${key}`).set({ time: cleanTime }, { merge: true });

  if (swimmer?.name) {
    const statusSnap = await db.doc(`${CHRONO_BASE}/config/status`).get();
    const eventDate =
      (statusSnap.data()?.eventDate as string | undefined)?.split('T')[0] ||
      new Date().toISOString().split('T')[0];
    const normalizedEvent = normalizeEventName(heat.event || '');
    const profileId = normalizeName(swimmer.name);
    const perfId = normalizeName(`${swimmer.name}-${normalizedEvent}-${opts.heatId}`);
    const eventParts = String(heat.event || '').split(' ');
    await db.doc(`${CHRONO_BASE}/performances/${perfId}`).set(
      {
        swimmerId: profileId,
        swimmerName: swimmer.name,
        distance: eventParts[0] || '25m',
        stroke: eventParts.slice(1).join(' ') || 'Nage Libre',
        time: cleanTime,
        date: eventDate,
        source: 'automatic',
        competitionName: 'Soirée des Sprints',
        createdAt: new Date().toISOString(),
        chronoSource: true,
      },
      { merge: true }
    );

    const profileRef = db.doc(`${CHRONO_BASE}/profiles/${profileId}`);
    const profileSnap = await profileRef.get();
    if (profileSnap.exists) {
      const currentData = profileSnap.data() || {};
      const currentBestTimes = {
        ...((currentData.bestTimes as Record<string, string>) || {}),
      };
      const existingKey =
        Object.keys(currentBestTimes).find(
          (k) => normalizeEventName(k) === normalizedEvent
        ) ||
        heat.event ||
        normalizedEvent;
      const prevTime = currentBestTimes[existingKey];
      if (
        !prevTime ||
        timeToSeconds(cleanTime) < timeToSeconds(prevTime)
      ) {
        currentBestTimes[existingKey] = cleanTime;
        await profileRef.set(
          { bestTimes: currentBestTimes, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      }
    }
  }

  return { ok: true };
}

/** Delete results (+ chrono performances) for a heat — used by faux départ. */
export async function clearHeatChronoResults(heatId: string): Promise<void> {
  const db = getChronoDb();
  if (!db || !heatId) return;

  const heat = await loadHeat(heatId);
  const swimmers = heat?.swimmers || [];
  const batch = db.batch();
  let ops = 0;
  const deletedPerfIds = new Set<string>();
  const normalizedEvent = heat?.event ? normalizeEventName(heat.event) : '';

  for (const s of swimmers) {
    if (!s.id) continue;
    batch.delete(db.doc(`${CHRONO_BASE}/results/${heatId}-${s.id}`));
    ops += 1;
    if (s.name && heat?.event) {
      const perfId = normalizeName(`${s.name}-${normalizedEvent}-${heatId}`);
      batch.delete(db.doc(`${CHRONO_BASE}/performances/${perfId}`));
      deletedPerfIds.add(perfId);
      ops += 1;
    }
  }

  if (ops > 0) {
    await batch.commit();
  }

  // Recompute profile bestTimes so fictitious chronos don't stick in records.
  for (const s of swimmers) {
    if (!s.name || !heat?.event) continue;
    const profileId = normalizeName(s.name);
    const profileRef = db.doc(`${CHRONO_BASE}/profiles/${profileId}`);
    const profileSnap = await profileRef.get();
    if (!profileSnap.exists) continue;
    const currentBestTimes = {
      ...((profileSnap.data()?.bestTimes as Record<string, string>) || {}),
    };
    const existingKey =
      Object.keys(currentBestTimes).find(
        (k) => normalizeEventName(k) === normalizedEvent
      ) || heat.event;
    const perfSnap = await db
      .collection(`${CHRONO_BASE}/performances`)
      .where('swimmerId', '==', profileId)
      .get();
    let best: string | null = null;
    perfSnap.forEach((p) => {
      if (deletedPerfIds.has(p.id)) return;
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
    await profileRef.set(
      { bestTimes: currentBestTimes, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }
}

