'use client';

import { useCallback, useMemo } from 'react';
import { collection, doc, query, where, updateDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useCollection } from '@/firebase/firestore/use-collection';
import { useMemoFirebase } from '@/firebase/memo';
import type { AppNotification } from '@/types';

const appId = 'swim-meet-app';

export function useAppNotifications(authUid: string | null) {
  const db = useFirestore();
  const basePath = `artifacts/${appId}`;

  const notifQuery = useMemoFirebase(() => {
    if (!db || !authUid) return null;
    return query(collection(db, basePath, 'notifications'), where('authUid', '==', authUid));
  }, [db, basePath, authUid]);

  const { data: raw, isLoading } = useCollection<AppNotification>(notifQuery);

  const notifications = useMemo(() => {
    return [...(raw || [])].sort((a, b) => {
      const ta = a.createdAt?.seconds || 0;
      const tb = b.createdAt?.seconds || 0;
      return tb - ta;
    });
  }, [raw]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markRead = useCallback(
    async (id: string) => {
      if (!db) return;
      try {
        await updateDoc(doc(db, basePath, 'notifications', id), { read: true });
      } catch (e) {
        console.error(e);
      }
    },
    [db, basePath]
  );

  const markAllRead = useCallback(async () => {
    if (!db) return;
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(
      unread.map((n) =>
        updateDoc(doc(db, basePath, 'notifications', n.id), { read: true }).catch(() => null)
      )
    );
  }, [db, basePath, notifications]);

  return { notifications, unreadCount, isLoading, markRead, markAllRead };
}
