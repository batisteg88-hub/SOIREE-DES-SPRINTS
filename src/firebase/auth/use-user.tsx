'use client';
import { useState, useEffect } from 'react';
import { onAuthStateChanged, Auth, User } from 'firebase/auth';
import { useAuth } from '@/firebase/provider';

interface UseUserStatus {
  user: User | null;
  status: 'loading' | 'authenticated' | 'unauthenticated';
}

export const useUser = (): UseUserStatus => {
  const auth = useAuth();
  const [state, setState] = useState<UseUserStatus>({
    user: null,
    status: 'loading',
  });

  useEffect(() => {
    if (!auth) {
      // If auth service is not available, we are not 'loading'.
      // We are definitively 'unauthenticated'. This is crucial to prevent freezes.
      setState({ user: null, status: 'unauthenticated' });
      return;
    }

    // Auth service is available, subscribe to its state changes.
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        if (user) {
          setState({ user, status: 'authenticated' });
        } else {
          setState({ user: null, status: 'unauthenticated' });
        }
      },
      (error) => {
        console.error('useUser onAuthStateChanged error:', error);
        setState({ user: null, status: 'unauthenticated' });
      }
    );
    
    // Cleanup subscription on unmount
    return () => unsubscribe();
  }, [auth]); // This effect should re-run ONLY if the auth instance changes.

  return state;
};
