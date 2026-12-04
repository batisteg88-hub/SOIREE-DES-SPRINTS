import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { INITIAL_EVENTS, STANDARD_EVENTS } from '@/lib/constants'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Converts a time string (MM:SS.ss, MM'SS.ss, MM.SS.ss or SS.ss) to seconds.
 * Returns a very large number for invalid or empty strings to sort them last.
 */
export const timeToSeconds = (timeStr: string | undefined | null): number => {
    if (!timeStr || typeof timeStr !== 'string' || timeStr.toUpperCase() === 'AT') return 999999;
    
    // 1. Normalisation des séparateurs exotiques (apostrophes, espaces, virgules)
    let clean = timeStr
        .replace(/[’'′`\s]/g, ':') // Apostrophes et espaces -> :
        .replace(',', '.')         // Virgule -> . (pour les centièmes)
        .trim();

    // 2. Gestion des points multiples (souvent utilisés comme séparateurs par erreur)
    const dots = (clean.match(/\./g) || []).length;
    if (dots > 1) {
        let count = 0;
        clean = clean.replace(/\./g, (m) => (++count < dots ? ':' : '.'));
    }

    // 3. Découpage par le séparateur standard ':'
    const parts = clean.split(':').filter(p => p !== '');
    
    if (parts.length === 0) return 999999;

    // 4. Calcul du total des secondes
    let totalSeconds = 0;
    const revParts = [...parts].reverse();
    const multipliers = [1, 60, 3600]; 

    for (let i = 0; i < revParts.length && i < multipliers.length; i++) {
        const num = parseFloat(revParts[i]);
        if (!isNaN(num)) {
            totalSeconds += num * multipliers[i];
        }
    }

    if (totalSeconds <= 0 && !clean.match(/^0[:.]?0*$/)) {
        return 999999;
    }

    return totalSeconds;
};

/**
 * Sanitizes a time input string.
 */
export const sanitizeTimeInput = (value: string): string => {
    if (!value) return '';
    const upperValue = value.toUpperCase();
    if (upperValue === 'A' || upperValue === 'AT') {
        return 'AT';
    }
    const cleanValue = value.replace(/,/g, '.');
    return cleanValue.replace(/[^0-9.:'’′`]/g, '');
}


/**
 * Normalizes a name for consistent lookups.
 */
export const normalizeName = (name: string): string => {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .sort()
    .join(' ');
};

/**
 * Formats an ISO datetime for a `<input type="datetime-local">` in the browser's local zone.
 * Avoids `.slice(0, 16)` on UTC ISO strings, which shifts the displayed time.
 */
export const toDatetimeLocalValue = (iso: string | undefined | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Normalizes an event name for ultra-robust comparison.
 * Collapses syntax variants: "50 m Nage Libre", "50mCrawl", "50 NL", etc.
 */
export const normalizeEventName = (name: string): string => {
  if (!name) return '';
  let s = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(\d+)\s*m(?:etres?)?/g, '$1m')
    .replace(/nage\s*libre/g, 'crawl')
    .replace(/\bnl\b/g, 'crawl')
    .replace(/\bpap(?:illon)?\.?\b/g, 'papillon')
    .replace(/\bbr(?:asse)?\.?\b/g, 'brasse')
    .replace(/\bdos\b/g, 'dos')
    .replace(/\bcrawl\b/g, 'crawl')
    .replace(/4\s*nages/g, '4nages')
    .replace(/[^a-z0-9]/g, '')
    .trim();

  // "50mNL" / "50nl" after stripping spaces
  s = s.replace(/(\d+)m?nl\b/g, '$1mcrawl').replace(/(\d+)nl\b/g, '$1mcrawl');
  // Ensure distance marker: "50crawl" already fine; "50mpapillon" -> keep
  s = s.replace(/(\d+)m(?=[a-z])/g, '$1'); // 50mpapillon -> 50papillon (stable key)
  return s;
};

/** Canonical display/storage label for an event (unique syntax). */
export const canonicalEventName = (name: string): string => {
  if (!name) return '';
  const catalog = Array.from(new Set([...STANDARD_EVENTS, ...INITIAL_EVENTS]));
  const norm = normalizeEventName(name);
  const hit = catalog.find((e) => normalizeEventName(e) === norm);
  if (hit) return hit;

  // Rebuild individual events from distance + stroke when possible
  const m = norm.match(/^(\d+)(papillon|dos|brasse|crawl)$/);
  if (m) {
    const stroke =
      m[2] === 'papillon' ? 'Papillon' :
      m[2] === 'dos' ? 'Dos' :
      m[2] === 'brasse' ? 'Brasse' : 'Crawl';
    return `${m[1]}m ${stroke}`;
  }
  if (/relais|4x/.test(norm)) {
    if (norm.includes('4nages')) return 'Relais 4x50m 4 Nages';
    return 'Relais 4x50m Nage Libre';
  }
  // Last resort: tidy original spacing without inventing a new discipline
  return name.replace(/\s+/g, ' ').trim();
};

export const splitCanonicalEvent = (name: string): { distance: string; stroke: string } => {
  const c = canonicalEventName(name);
  const m = c.match(/^(\d+m)\s+(.+)$/i);
  if (m) return { distance: m[1], stroke: m[2] };
  return { distance: '', stroke: c };
};

export const isRelayEventName = (name: string): boolean => {
  const n = normalizeEventName(name);
  return n.includes('relais') || n.includes('4x') || /relay/i.test(name);
};

export const isIndividualSprintEvent = (name: string): boolean => {
  if (!name || isRelayEventName(name)) return false;
  const n = normalizeEventName(name);
  return /^(25|50)(papillon|dos|brasse|crawl)$/.test(n);
};

/** Official SDS order: distance then Papillon → Dos → Brasse → Crawl. */
const STROKE_ORDER: Record<string, number> = {
  papillon: 1,
  dos: 2,
  brasse: 3,
  crawl: 4,
};

export const compareSprintEvents = (a: string, b: string): number => {
  const na = normalizeEventName(a);
  const nb = normalizeEventName(b);
  const ma = na.match(/^(\d+)(papillon|dos|brasse|crawl)$/);
  const mb = nb.match(/^(\d+)(papillon|dos|brasse|crawl)$/);
  if (ma && mb) {
    const dist = parseInt(ma[1], 10) - parseInt(mb[1], 10);
    if (dist !== 0) return dist;
    return (STROKE_ORDER[ma[2]] || 99) - (STROKE_ORDER[mb[2]] || 99);
  }
  if (ma) return -1;
  if (mb) return 1;
  return a.localeCompare(b, 'fr');
};

/**
 * University season for SDS: two editions share one label.
 * Fin d'année civile Y (sept→déc) + début d'année Y+1 (jan→août) → « Y / Y+1 ».
 */
export const formatAcademicSeason = (startYear: number): string =>
  `${startYear} / ${startYear + 1}`;

/** Normalize «2025/2026», «2025-2026», «2025 / 2026» → «2025 / 2026». */
export const normalizeSeasonLabel = (label: string | null | undefined): string | null => {
  if (!label) return null;
  const m = label.trim().match(/^(20\d{2})\s*[\/\-–]\s*(20\d{2})$/);
  if (!m) return null;
  const a = parseInt(m[1], 10);
  const b = parseInt(m[2], 10);
  if (b !== a + 1) return null;
  return formatAcademicSeason(a);
};

export const academicSeasonFromDate = (
  input: string | Date | { seconds: number } | null | undefined
): string | null => {
  if (!input) return null;
  let d: Date;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const asSeason = normalizeSeasonLabel(trimmed);
    if (asSeason) return asSeason;
    d = new Date(trimmed);
  } else if (input instanceof Date) {
    d = input;
  } else if (typeof (input as any).seconds === 'number') {
    d = new Date((input as any).seconds * 1000);
  } else {
    return null;
  }
  if (isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  // Sept–Dec → season year/(year+1); Jan–Aug → (year-1)/year
  const startYear = month >= 9 ? year : year - 1;
  return formatAcademicSeason(startYear);
};
