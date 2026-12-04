'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import {
  CHRONO_APP_ID,
  ChronoLive,
  emptyChronoLive,
} from '@/lib/chrono';

function normalize(raw: Partial<ChronoLive> | undefined): ChronoLive {
  const base = emptyChronoLive();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    lanes: { ...base.lanes, ...(raw.lanes || {}) },
  };
}

/** Prefer Firestore snapshot; fall back to polling /api/chrono/live. */
export function useChronoLive(): {
  live: ChronoLive;
  loading: boolean;
  error: string | null;
} {
  const db = useFirestore();
  const [live, setLive] = useState<ChronoLive>(emptyChronoLive);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;

    const pullApi = async () => {
      try {
        const res = await fetch('/api/chrono/live', { cache: 'no-store' });
        const data = (await res.json()) as { ok?: boolean; live?: ChronoLive };
        if (!cancelled && data.ok && data.live) {
          setLive(normalize(data.live));
          setError(null);
          setLoading(false);
        }
      } catch {
        if (!cancelled) setError('Connexion chrono perdue.');
      }
    };

    if (db) {
      const ref = doc(db, `artifacts/${CHRONO_APP_ID}/config/chronoLive`);
      unsub = onSnapshot(
        ref,
        (snap) => {
          if (cancelled) return;
          setLive(normalize(snap.exists() ? (snap.data() as ChronoLive) : undefined));
          setLoading(false);
          setError(null);
        },
        () => {
          // Rules may block unauthenticated reads until published — poll API.
          void pullApi();
          poll = setInterval(pullApi, 800);
        }
      );
    } else {
      void pullApi();
      poll = setInterval(pullApi, 800);
    }

    return () => {
      cancelled = true;
      unsub?.();
      if (poll) clearInterval(poll);
    };
  }, [db]);

  return { live, loading, error };
}
