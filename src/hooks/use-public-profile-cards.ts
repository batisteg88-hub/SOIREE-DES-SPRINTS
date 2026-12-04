'use client';

import { useEffect, useState } from 'react';
import type { Profile } from '@/types';
import type { PublicProfileCard } from '@/app/api/public-profile-cards/route';

/**
 * Fetches non-PII profile cards (incl. photoUrl + category) for guests.
 * Officials / signed-in users may already have Firestore profiles — merge prefers
 * the richer Firestore doc when both exist.
 */
export function usePublicProfileCards(firestoreProfiles?: Profile[] | null) {
  const [cards, setCards] = useState<PublicProfileCard[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/public-profile-cards', { cache: 'no-store' });
        const json = (await res.json()) as {
          ok?: boolean;
          profiles?: PublicProfileCard[];
        };
        if (!cancelled) {
          setCards(json.ok && Array.isArray(json.profiles) ? json.profiles : []);
        }
      } catch {
        if (!cancelled) setCards([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const profiles: Profile[] = (() => {
    const byId = new Map<string, Profile>();
    (cards || []).forEach((c) => {
      byId.set(c.id, {
        id: c.id,
        name: c.name,
        firstName: '',
        lastName: '',
        team: c.team || 'Indépendant',
        gender: c.gender === 'F' ? 'F' : 'M',
        category: c.category || '',
        photoUrl: c.photoUrl || undefined,
      });
    });
    (firestoreProfiles || []).forEach((p) => {
      const prev = byId.get(p.id);
      byId.set(p.id, {
        ...prev,
        ...p,
        photoUrl: p.photoUrl || prev?.photoUrl,
        category: p.category || prev?.category || '',
        team: p.team || prev?.team || 'Indépendant',
      });
    });
    return Array.from(byId.values());
  })();

  return { profiles, loading, cards };
}
