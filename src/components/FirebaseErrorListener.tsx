'use client';

import { useEffect } from 'react';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { showCustomAlert } from '@/lib/alerts';

/**
 * Listens for Firestore permission errors without crashing the whole app.
 * (Throwing here previously blanked the site whenever a public page raced auth.)
 */
export function FirebaseErrorListener() {
  useEffect(() => {
    let lastPath = '';
    let lastAt = 0;

    const handleError = (error: FirestorePermissionError) => {
      console.error('Firestore permission error:', error);
      const path = error.request?.path || error.message || 'unknown';
      const now = Date.now();
      // Avoid spamming the same toast during snapshot retries.
      if (path === lastPath && now - lastAt < 8000) return;
      lastPath = path;
      lastAt = now;
      showCustomAlert(
        'Accès données refusé — reconnectez-vous ou réessayez dans un instant.',
        'warning'
      );
    };

    errorEmitter.on('permission-error', handleError);
    return () => {
      errorEmitter.off('permission-error', handleError);
    };
  }, []);

  return null;
}
