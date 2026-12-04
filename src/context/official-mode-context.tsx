'use client';

import React, {
  createContext,
  useState,
  useContext,
  ReactNode,
  useCallback,
  useEffect,
} from 'react';
import { PasswordModal } from '@/components/password-modal';
import { useAuth } from '@/firebase';

const STORAGE_KEY = 'sds-official-mode';

interface OfficialModeContextType {
  isOfficial: boolean;
  /** False until sessionStorage has been read (avoid Accès Refusé flash / redirect). */
  isReady: boolean;
  toggleOfficial: () => void;
  setOfficial: (value: boolean) => void;
}

const OfficialModeContext = createContext<OfficialModeContextType | undefined>(undefined);

export const OfficialModeProvider = ({ children }: { children: ReactNode }) => {
  const [isOfficial, setIsOfficial] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const auth = useAuth();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/official/status', {
          cache: 'no-store',
          credentials: 'include',
        });
        const data = (await res.json().catch(() => ({}))) as { official?: boolean };
        if (!cancelled && data.official) {
          setIsOfficial(true);
          try {
            sessionStorage.setItem(STORAGE_KEY, '1');
          } catch {
            /* ignore */
          }
        } else {
          try {
            // Prefs locales: keep UI flag only while server cookie confirms later.
            const stored = sessionStorage.getItem(STORAGE_KEY);
            if (stored === '1') sessionStorage.removeItem(STORAGE_KEY);
          } catch {
            /* ignore */
          }
          if (!cancelled) setIsOfficial(false);
        }
      } catch {
        if (!cancelled) setIsOfficial(false);
      } finally {
        if (!cancelled) setIsReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const persist = useCallback((value: boolean) => {
    setIsOfficial(value);
    try {
      if (value) sessionStorage.setItem(STORAGE_KEY, '1');
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleSetOfficial = useCallback(() => {
    // Keep email/password session if present — Firestore admin writes require it.
    // Anonymous auto-signin from FirebaseClientProvider still covers guest reads.
    persist(true);
  }, [persist]);

  const toggleOfficial = () => {
    if (isOfficial) {
      void fetch('/api/official/logout', { method: 'POST' }).finally(() => {
        persist(false);
      });
    } else {
      setShowPwdModal(true);
    }
  };

  const setOfficial = (value: boolean) => {
    if (!value) {
      void fetch('/api/official/logout', { method: 'POST' }).finally(() => {
        persist(false);
      });
      return;
    }
    persist(true);
  };

  return (
    <OfficialModeContext.Provider value={{ isOfficial, isReady, toggleOfficial, setOfficial }}>
      {children}
      <PasswordModal
        isOpen={showPwdModal}
        onClose={() => setShowPwdModal(false)}
        onSuccess={handleSetOfficial}
      />
    </OfficialModeContext.Provider>
  );
};

export const useOfficialMode = () => {
  const context = useContext(OfficialModeContext);
  if (context === undefined) {
    throw new Error('useOfficialMode must be used within an OfficialModeProvider');
  }
  return context;
};
