/** Absolute pool lane count — never put more than this in one heat. */
export const HEAT_LANE_HARD_CAP = 6;

/**
 * Swim-meet heat sizes for one event×gender field.
 *
 * - Soft max (`softMax`) is the preferred fill (UI « nageurs par série »).
 * - Soft max may be exceeded when fixing a solo, up to `hardCap` (default 6).
 * - Never emits a heat of size 1 when there are ≥ 2 swimmers total
 *   (borrow one from the next heat, or merge the singleton into a neighbour).
 * - Sole registered swimmer (n === 1) is the only unavoidable size-1 heat.
 */
export function allocateHeatSizes(
  swimmerCount: number,
  softMax: number,
  hardCap: number = HEAT_LANE_HARD_CAP
): number[] {
  const cap = Math.min(Math.max(1, Math.floor(softMax) || 1), hardCap);
  const n = Math.max(0, Math.floor(swimmerCount));
  if (n === 0) return [];
  if (n === 1) return [1];

  const heatCount = Math.ceil(n / cap);
  const sizes: number[] = Array(heatCount).fill(cap);
  const rem = n % cap;
  if (rem > 0) sizes[0] = rem;

  // Prefer: demote one swimmer from the following heat into a solo heat.
  // Fallback: merge the solo into an adjacent heat when under hardCap.
  let guard = 0;
  while (guard++ < 64) {
    const soloAt = sizes.findIndex((s) => s === 1);
    if (soloAt < 0) break;
    if (sizes.length === 1) break;

    const next = soloAt + 1;
    const prev = soloAt - 1;

    if (next < sizes.length && sizes[next] > 2) {
      sizes[soloAt] += 1;
      sizes[next] -= 1;
      continue;
    }

    if (next < sizes.length && sizes[soloAt] + sizes[next] <= hardCap) {
      sizes[next] += sizes[soloAt];
      sizes.splice(soloAt, 1);
      continue;
    }

    if (prev >= 0 && sizes[prev] + sizes[soloAt] <= hardCap) {
      sizes[prev] += sizes[soloAt];
      sizes.splice(soloAt, 1);
      continue;
    }

    // Next heat is exactly 2: borrow anyway, then merge the leftover solo.
    if (next < sizes.length && sizes[next] >= 2) {
      sizes[soloAt] += 1;
      sizes[next] -= 1;
      continue;
    }

    break;
  }

  const cleaned = sizes.filter((s) => s > 0);
  for (const s of cleaned) {
    if (s > hardCap) {
      throw new Error(`Heat size ${s} exceeds hard cap ${hardCap}`);
    }
  }
  const sum = cleaned.reduce((a, b) => a + b, 0);
  if (sum !== n) {
    throw new Error(`Heat allocation sum ${sum} !== swimmer count ${n}`);
  }
  return cleaned;
}

/** Seeded lane order (middle-out) for up to 6 lanes. */
export const HEAT_LANE_PRIORITIES = [3, 4, 2, 5, 1, 6] as const;
