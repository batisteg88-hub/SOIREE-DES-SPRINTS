'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'sds-chrono-device-id';

function mintId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 32);
  }
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export function useChronoDeviceId(): string | null {
  const [id, setId] = useState<string | null>(null);

  useEffect(() => {
    try {
      let existing = localStorage.getItem(STORAGE_KEY);
      if (!existing || !/^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        existing = mintId();
        localStorage.setItem(STORAGE_KEY, existing);
      }
      setId(existing);
    } catch {
      setId(mintId());
    }
  }, []);

  return id;
}
