export const CHRONO_APP_ID = 'swim-meet-app';
export const CHRONO_BASE = `artifacts/${CHRONO_APP_ID}`;
export const CHRONO_LIVE_PATH = `${CHRONO_BASE}/config/chronoLive`;
export const CHRONO_LANE_MIN = 1;
/** Soirée des Sprints pool has 6 lanes. */
export const CHRONO_LANE_MAX = 6;

export type ChronoPhase = 'idle' | 'armed' | 'marks' | 'running' | 'aborted';

export type ChronoLaneState = {
  lane: number;
  swimmerId: string | null;
  swimmerName: string | null;
  team: string | null;
  claimerId: string | null;
  claimedAt: string | null;
  status: 'empty' | 'open' | 'claimed' | 'running' | 'stopped';
  time: string | null;
  timeMs: number | null;
  stoppedAt: string | null;
};

export type ChronoLive = {
  heatId: string | null;
  heatNumber: number | null;
  event: string | null;
  gender: string | null;
  phase: ChronoPhase;
  sessionToken: string | null;
  startedAtMs: number | null;
  armedAt: string | null;
  updatedAt: string | null;
  lanes: Record<string, ChronoLaneState>;
};

export function emptyChronoLive(): ChronoLive {
  const lanes: Record<string, ChronoLaneState> = {};
  for (let lane = CHRONO_LANE_MIN; lane <= CHRONO_LANE_MAX; lane++) {
    lanes[String(lane)] = {
      lane,
      swimmerId: null,
      swimmerName: null,
      team: null,
      claimerId: null,
      claimedAt: null,
      status: 'empty',
      time: null,
      timeMs: null,
      stoppedAt: null,
    };
  }
  return {
    heatId: null,
    heatNumber: null,
    event: null,
    gender: null,
    phase: 'idle',
    sessionToken: null,
    startedAtMs: null,
    armedAt: null,
    updatedAt: null,
    lanes,
  };
}

export function parseLaneParam(raw: string | number | undefined | null): number | null {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n < CHRONO_LANE_MIN || n > CHRONO_LANE_MAX) return null;
  return n;
}

/**
 * Same meet order as Live (heats-tab): event program order → gender (F, M, X)
 * → heat number within event+gender. Used by starter so auto-advance matches Live.
 */
export function compareHeatsForMeetOrder(
  a: {
    eventGlobalSortOrder?: number | null;
    gender?: string | null;
    number?: number | null;
    event?: string | null;
  },
  b: {
    eventGlobalSortOrder?: number | null;
    gender?: string | null;
    number?: number | null;
    event?: string | null;
  }
): number {
  const orderA = a.eventGlobalSortOrder ?? Infinity;
  const orderB = b.eventGlobalSortOrder ?? Infinity;
  if (orderA !== orderB) return orderA - orderB;
  const genderOrder: Record<string, number> = { F: 1, M: 2, X: 3 };
  const genderA = genderOrder[String(a.gender || '')] || 4;
  const genderB = genderOrder[String(b.gender || '')] || 4;
  if (genderA !== genderB) return genderA - genderB;
  const numA = Number(a.number) || 0;
  const numB = Number(b.number) || 0;
  if (numA !== numB) return numA - numB;
  return String(a.event || '').localeCompare(String(b.event || ''));
}

/** Format elapsed ms as SDS time: `SS.cc` or `M:SS.cc`. */
export function formatElapsedMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalCs = Math.round(safe / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  const csStr = String(cs).padStart(2, '0');
  if (min > 0) {
    return `${min}:${String(sec).padStart(2, '0')}.${csStr}`;
  }
  return `${sec}.${csStr}`;
}

export function isValidDeviceId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}
