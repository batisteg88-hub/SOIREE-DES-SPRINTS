
"use client";

import { useMemo } from 'react';
import type { Heat } from '@/types';
import { HeatsTab } from '@/components/heats-tab';

type DirectTabProps = {
  heats: Heat[];
  results: Record<string, string>;
  isOfficial: boolean;
  activeHeatId: string | null;
  historyRecords: Record<string, { time: string, holder: string }>;
  toggleHeatCollapse: (id: string, forceOpen?: boolean) => void;
  handleTimeEntry: (heatId: string, swimmerId: string, time: string, isFinal: boolean) => void;
  onGenerateHeats: () => void;
  setActiveHeatId: (id: string | null) => void;
};

export function DirectTab({
  heats,
  activeHeatId,
  ...props
}: DirectTabProps) {
  
  const directHeats = useMemo(() => {
    if (!heats || !activeHeatId) return [];
    
    const currentIndex = heats.findIndex(h => h.id === activeHeatId);
    if (currentIndex === -1) return [];

    // Determine the slice range to show previous, current, and next heat.
    const startIndex = Math.max(0, currentIndex - 1);
    const endIndex = Math.min(heats.length, currentIndex + 2);
    
    return heats.slice(startIndex, endIndex);

  }, [heats, activeHeatId]);

  return (
    <HeatsTab
      heats={directHeats}
      activeHeatId={activeHeatId}
      {...props}
    />
  );
}
