import {
  collection,
  doc,
  getDocs,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  canonicalEventName,
  normalizeEventName,
  splitCanonicalEvent,
  timeToSeconds,
} from '@/lib/utils';

const appId = 'swim-meet-app';

type MergeStats = {
  archivesUpdated: number;
  profilesUpdated: number;
  performancesUpdated: number;
  eventsRemoved: number;
  bestTimesMerged: number;
};

async function commitBatches(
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

function mergeBestTimes(
  bestTimes: Record<string, string> | undefined | null
): { next: Record<string, string>; merged: number } {
  const next: Record<string, string> = {};
  let merged = 0;
  Object.entries(bestTimes || {}).forEach(([rawKey, time]) => {
    if (!time || time === 'AT') return;
    const canon = canonicalEventName(rawKey) || rawKey;
    if (normalizeEventName(rawKey) !== normalizeEventName(canon) || rawKey !== canon) {
      merged += 1;
    }
    if (!next[canon] || timeToSeconds(time) < timeToSeconds(next[canon])) {
      next[canon] = time;
    }
  });
  return { next, merged };
}

/**
 * Reassigns every stored event label to a unique canonical syntax
 * (STANDARD_EVENTS / relays). Never drops times: duplicate keys keep the best.
 * Touches archives, profiles.bestTimes, performances, and the events collection.
 */
export async function canonicalizeAllEventSyntax(
  db: Firestore
): Promise<MergeStats> {
  const basePath = `artifacts/${appId}`;
  const stats: MergeStats = {
    archivesUpdated: 0,
    profilesUpdated: 0,
    performancesUpdated: 0,
    eventsRemoved: 0,
    bestTimesMerged: 0,
  };
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  // --- Archives ---
  const archivesSnap = await getDocs(collection(db, basePath, 'archives'));
  archivesSnap.forEach((aDoc) => {
    const data = aDoc.data() as any;
    const payload = data?.data || {};
    let changed = false;

    const events = Array.isArray(payload.events) ? payload.events : [];
    const seenEventNorm = new Set<string>();
    const nextEvents: any[] = [];
    events.forEach((ev: any) => {
      const name = typeof ev === 'string' ? ev : ev?.name;
      if (!name) return;
      const canon = canonicalEventName(name);
      const norm = normalizeEventName(canon);
      if (seenEventNorm.has(norm)) {
        changed = true;
        return;
      }
      seenEventNorm.add(norm);
      if (typeof ev === 'string') {
        if (ev !== canon) changed = true;
        nextEvents.push(canon);
      } else {
        if (ev.name !== canon) changed = true;
        nextEvents.push({ ...ev, name: canon });
      }
    });

    const rewriteNamed = (list: any[] | undefined, field = 'event') => {
      if (!Array.isArray(list)) return list;
      return list.map((item) => {
        if (!item?.[field]) return item;
        const canon = canonicalEventName(item[field]);
        if (canon !== item[field]) changed = true;
        return { ...item, [field]: canon };
      });
    };

    const nextRankings = rewriteNamed(payload.rankings);
    const nextHeats = Array.isArray(payload.heats)
      ? payload.heats.map((h: any) => {
          let heat = h;
          if (h?.event) {
            const canon = canonicalEventName(h.event);
            if (canon !== h.event) {
              changed = true;
              heat = { ...heat, event: canon };
            }
          }
          if (Array.isArray(heat.swimmers)) {
            heat = {
              ...heat,
              swimmers: heat.swimmers.map((s: any) => {
                if (!s?.event) return s;
                const canon = canonicalEventName(s.event);
                if (canon !== s.event) changed = true;
                return { ...s, event: canon };
              }),
            };
          }
          return heat;
        })
      : payload.heats;

    const nextSwimmers = rewriteNamed(payload.swimmers);

    if (!changed) return;
    stats.archivesUpdated += 1;
    ops.push((batch) => {
      batch.update(aDoc.ref, {
        data: {
          ...payload,
          events: nextEvents,
          rankings: nextRankings,
          heats: nextHeats,
          swimmers: nextSwimmers,
        },
      });
    });
  });

  // --- Profiles bestTimes ---
  const profilesSnap = await getDocs(collection(db, basePath, 'profiles'));
  profilesSnap.forEach((pDoc) => {
    const data = pDoc.data() as any;
    const { next, merged } = mergeBestTimes(data.bestTimes);
    const prevKeys = Object.keys(data.bestTimes || {}).sort().join('|');
    const nextKeys = Object.keys(next).sort().join('|');
    if (prevKeys === nextKeys) {
      // still check values / exact labels
      const same = prevKeys.split('|').every((k) => (data.bestTimes || {})[k] === next[k]);
      if (same && Object.keys(data.bestTimes || {}).every((k) => k === (canonicalEventName(k) || k))) {
        return;
      }
    }
    stats.profilesUpdated += 1;
    stats.bestTimesMerged += merged;
    ops.push((batch) => {
      batch.update(pDoc.ref, { bestTimes: next });
    });
  });

  // --- Performances distance/stroke ---
  const perfsSnap = await getDocs(collection(db, basePath, 'performances'));
  perfsSnap.forEach((perfDoc) => {
    const data = perfDoc.data() as any;
    const raw = `${data.distance || ''} ${data.stroke || ''}`.trim();
    if (!raw) return;
    const canon = canonicalEventName(raw);
    const { distance, stroke } = splitCanonicalEvent(canon);
    if (!distance || !stroke) return;
    if (data.distance === distance && data.stroke === stroke) return;
    stats.performancesUpdated += 1;
    ops.push((batch) => {
      batch.update(perfDoc.ref, { distance, stroke });
    });
  });

  // --- Live events collection: keep one doc per canonical name ---
  const eventsSnap = await getDocs(collection(db, basePath, 'events'));
  const byNorm = new Map<string, { id: string; name: string; data: any }[]>();
  eventsSnap.forEach((eDoc) => {
    const data = eDoc.data() as any;
    const name = data.name || '';
    const norm = normalizeEventName(name);
    if (!norm) return;
    if (!byNorm.has(norm)) byNorm.set(norm, []);
    byNorm.get(norm)!.push({ id: eDoc.id, name, data });
  });

  byNorm.forEach((group) => {
    const canon = canonicalEventName(group[0].name);
    // Prefer a doc already named canonically; else first
    const keep =
      group.find((g) => g.name === canon) ||
      group[0];
    if (keep.name !== canon) {
      ops.push((batch) => {
        batch.update(doc(db, basePath, 'events', keep.id), { name: canon });
      });
    }
    group.forEach((g) => {
      if (g.id === keep.id) return;
      stats.eventsRemoved += 1;
      ops.push((batch) => {
        batch.delete(doc(db, basePath, 'events', g.id));
      });
    });
  });

  // --- Current swimmers ---
  const swimmersSnap = await getDocs(collection(db, basePath, 'swimmers'));
  swimmersSnap.forEach((sDoc) => {
    const data = sDoc.data() as any;
    if (!data.event) return;
    const canon = canonicalEventName(data.event);
    if (canon === data.event) return;
    ops.push((batch) => {
      batch.update(sDoc.ref, { event: canon });
    });
  });

  // --- Current heats ---
  const heatsSnap = await getDocs(collection(db, basePath, 'heats'));
  heatsSnap.forEach((hDoc) => {
    const data = hDoc.data() as any;
    let changed = false;
    const patch: any = {};
    if (data.event) {
      const canon = canonicalEventName(data.event);
      if (canon !== data.event) {
        patch.event = canon;
        changed = true;
      }
    }
    if (Array.isArray(data.swimmers)) {
      const swimmers = data.swimmers.map((s: any) => {
        if (!s?.event) return s;
        const canon = canonicalEventName(s.event);
        if (canon !== s.event) changed = true;
        return { ...s, event: canon };
      });
      if (changed) patch.swimmers = swimmers;
    }
    if (!changed) return;
    ops.push((batch) => {
      batch.update(hDoc.ref, patch);
    });
  });

  await commitBatches(db, ops);
  return stats;
}
