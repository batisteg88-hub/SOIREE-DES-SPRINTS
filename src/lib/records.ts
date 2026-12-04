import {
  timeToSeconds,
  normalizeEventName,
  normalizeName,
  canonicalEventName,
  isIndividualSprintEvent,
  academicSeasonFromDate,
  normalizeSeasonLabel,
} from '@/lib/utils';
import type {
  ArchivedCompetition,
  Heat,
  Performance,
  Profile,
  Ranking,
  Swimmer,
  SwimmerPoint,
  TeamScore,
} from '@/types';
import { genderLabel } from '@/lib/constants';
import { compareHeatsForMeetOrder } from '@/lib/chrono';

export type RecordHolder = { time: string; holder: string };

/** Points for matching the all-time event record. */
export const RECORD_POINTS_BASE = 1000;

/**
 * Points relative to the all-time record of the event:
 * record → 1000, slower → fewer, faster than record → above 1000
 * (round(record/time * 1000)).
 *
 * During a live SDS the baseline is frozen for the evening so breakers stay >1000.
 * After archive, the next live uses that new mark as the 1000-pt plafond.
 */
export function pointsRelativeToRecord(recordSec: number, timeSec: number): number {
  if (!(recordSec > 0) || !(timeSec > 0) || timeSec >= 999999) return 0;
  return Math.round((recordSec / timeSec) * RECORD_POINTS_BASE);
}

/** Human-readable margin by which newTime beat oldTime. */
export function formatRecordMargin(oldTime: string, newTime: string): string | null {
  const oldSec = timeToSeconds(oldTime);
  const newSec = timeToSeconds(newTime);
  if (!Number.isFinite(oldSec) || !Number.isFinite(newSec) || oldSec >= 999999 || newSec >= 999999) {
    return null;
  }
  const margin = oldSec - newSec;
  if (margin <= 0) return null;
  if (margin < 1) {
    const cents = Math.round(margin * 100);
    return `${cents} centième${cents > 1 ? 's' : ''}`;
  }
  return `${margin.toFixed(2).replace('.', ',')} s`;
}

/**
 * All-time record seconds for an event+gender, falling back to the field best
 * when no historical baseline exists yet.
 */
export function resolveRecordSecForPoints(
  event: string,
  gender: string,
  fieldBestSec: number,
  baselineRecords?: Record<string, RecordHolder> | null
): number {
  const baseline = baselineRecords?.[recordKey(event, gender)];
  if (baseline?.time && baseline.time !== 'AT') {
    const sec = timeToSeconds(baseline.time);
    if (sec > 0 && sec < 999999) return sec;
  }
  return fieldBestSec > 0 && fieldBestSec < 999999 ? fieldBestSec : 0;
}

/** Recompute ranking points vs all-time record per event×gender (record = 1000). */
export function rescoreRankings(
  rankings: Ranking[],
  baselineRecords?: Record<string, RecordHolder> | null
): Ranking[] {
  const byEvG = new Map<string, Ranking[]>();
  rankings.forEach((r) => {
    const k = `${normalizeEventName(r.event)}-${r.gender}`;
    if (!byEvG.has(k)) byEvG.set(k, []);
    byEvG.get(k)!.push(r);
  });

  const out: Ranking[] = [];
  byEvG.forEach((group) => {
    const withSec = group.map((r) => {
      const sec =
        r.finalTimeSec && r.finalTimeSec > 0
          ? r.finalTimeSec
          : timeToSeconds(r.finalTimeStr);
      return { r, sec };
    });
    withSec.sort((a, b) => a.sec - b.sec);
    const fieldBest = withSec[0]?.sec || 0;
    const event = withSec[0]?.r.event || '';
    const gender = withSec[0]?.r.gender || '';
    const recordSec = resolveRecordSecForPoints(event, gender, fieldBest, baselineRecords);
    withSec.forEach(({ r, sec }) => {
      out.push({
        ...r,
        finalTimeSec: sec,
        points: pointsRelativeToRecord(recordSec, sec),
      });
    });
  });
  return out;
}

/** Build team + individual point totals from rescored rankings. */
export function deriveScoresFromRankings(
  rankings: Ranking[],
  roster?: Swimmer[] | null,
  baselineRecords?: Record<string, RecordHolder> | null
): { teamScores: TeamScore[]; swimmerPoints: SwimmerPoint[] } {
  const scored = rescoreRankings(rankings, baselineRecords);
  const pointsPerS: Record<string, number> = {};
  scored.forEach((r) => {
    if (!(r.points > 0)) return;
    if (/relais/i.test(r.name) || /relais/i.test(r.event)) return;
    const id = normalizeName(r.name);
    pointsPerS[id] = (pointsPerS[id] || 0) + r.points;
  });

  const byName = new Map<string, Swimmer>();
  (roster || scored).forEach((s) => {
    if (/relais/i.test(s.name)) return;
    const id = normalizeName(s.name);
    if (!byName.has(id)) byName.set(id, s as Swimmer);
  });

  const swimmerPoints: SwimmerPoint[] = Array.from(byName.values())
    .map((s) => ({
      id: s.id,
      name: s.name,
      gender: s.gender,
      team: s.team,
      category: s.category,
      totalPoints: pointsPerS[normalizeName(s.name)] || 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints);

  const scoresPerT: Record<string, number> = {};
  swimmerPoints.forEach((s) => {
    if (!s.team || s.team === 'Indépendant' || !(s.totalPoints > 0)) return;
    scoresPerT[s.team] = (scoresPerT[s.team] || 0) + s.totalPoints;
  });

  const teamScores: TeamScore[] = Object.entries(scoresPerT)
    .map(([team, score]) => ({ team, score }))
    .sort((a, b) => b.score - a.score);

  return { teamScores, swimmerPoints };
}

export function recordKey(event: string, gender: string): string {
  return `${normalizeEventName(event)}-${gender}`;
}

export function beatsRecord(
  candidateTime: string | undefined | null,
  record: RecordHolder | null | undefined
): boolean {
  if (!candidateTime || candidateTime === 'AT') return false;
  if (!record?.time || record.time === 'AT') return true;
  return timeToSeconds(candidateTime) < timeToSeconds(record.time);
}

function upsertRecord(
  records: Record<string, RecordHolder>,
  key: string,
  time: string,
  holder: string
) {
  if (!time || time === 'AT' || !holder) return;
  const tS = timeToSeconds(time);
  if (!records[key] || tS < timeToSeconds(records[key].time)) {
    records[key] = { time, holder };
  }
}

export type LiveBaselineExclusion = {
  holderNorm: string;
  eventNorm: string;
  time: string;
};

/**
 * Full-site historical baseline: profiles + archives + performances.
 * Excludes tonight's automatic live performances so the baseline stays stable mid-session.
 * Also skips profile bestTimes that only exist because of tonight's live results
 * (otherwise a test chrono can freeze as "Record Historique à battre").
 */
export function buildBaselineRecords(opts: {
  archives?: ArchivedCompetition[] | null;
  performances?: Performance[] | null;
  profiles?: Profile[] | null;
  eventDateStr?: string;
  excludeArchiveId?: string;
  /** Live results already on the board (heat × swimmer) — preferred over waiting for perf docs. */
  liveResults?: LiveBaselineExclusion[] | null;
}): Record<string, RecordHolder> {
  const records: Record<string, RecordHolder> = {};
  const eventDateStr = opts.eventDateStr || new Date().toISOString().split('T')[0];

  const tonightAutoByHolderEvent = new Map<string, number>();
  (opts.performances || []).forEach((p) => {
    if (
      p.date === eventDateStr &&
      p.competitionName === 'Soirée des Sprints' &&
      p.source === 'automatic' &&
      p.time &&
      p.time !== 'AT'
    ) {
      const holderNorm = normalizeName(p.swimmerName || p.swimmerId || '');
      const eventNorm = normalizeEventName(`${p.distance || ''} ${p.stroke || ''}`.trim());
      if (!holderNorm || !eventNorm) return;
      const key = `${holderNorm}|${eventNorm}`;
      const sec = timeToSeconds(p.time);
      const prev = tonightAutoByHolderEvent.get(key);
      if (prev === undefined || sec < prev) tonightAutoByHolderEvent.set(key, sec);
    }
  });
  (opts.liveResults || []).forEach((lr) => {
    if (!lr.holderNorm || !lr.eventNorm || !lr.time || lr.time === 'AT') return;
    const key = `${lr.holderNorm}|${lr.eventNorm}`;
    const sec = timeToSeconds(lr.time);
    const prev = tonightAutoByHolderEvent.get(key);
    if (prev === undefined || sec < prev) tonightAutoByHolderEvent.set(key, sec);
  });

  const isPollutedByTonight = (holderNorm: string, eventNorm: string, time: string) => {
    const tonightSec = tonightAutoByHolderEvent.get(`${holderNorm}|${eventNorm}`);
    if (tonightSec === undefined) return false;
    // Profile best was improved (or set) by tonight's live mark — ignore for historical.
    return tonightSec <= timeToSeconds(time) + 0.0005;
  };

  (opts.archives || []).forEach((archive) => {
    if (opts.excludeArchiveId && archive.id === opts.excludeArchiveId) return;
    (archive.data?.rankings || []).forEach((rank) => {
      if (!rank.finalTimeStr || rank.finalTimeStr === 'AT') return;
      upsertRecord(
        records,
        recordKey(rank.event, rank.gender),
        rank.finalTimeStr,
        rank.name
      );
    });
  });

  (opts.performances || []).forEach((p) => {
    if (!p.time || p.time === 'AT' || !p.gender) return;
    if (
      p.date === eventDateStr &&
      p.competitionName === 'Soirée des Sprints' &&
      p.source === 'automatic'
    ) {
      return;
    }
    upsertRecord(
      records,
      recordKey(`${p.distance} ${p.stroke}`, p.gender),
      p.time,
      p.swimmerName || 'Nageur historique'
    );
  });

  (opts.profiles || []).forEach((p) => {
    if (!p.bestTimes || !p.gender) return;
    const holder = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
    const holderNorm = normalizeName(holder || p.id || '');
    Object.entries(p.bestTimes).forEach(([event, time]) => {
      if (!time || time === 'AT') return;
      const eventNorm = normalizeEventName(event);
      if (holderNorm && isPollutedByTonight(holderNorm, eventNorm, time)) return;
      upsertRecord(records, recordKey(event, p.gender), time, holder);
    });
  });

  return records;
}

/** Club categories shown as separate record tracks on the vitrine. */
export type ShowcaseCategory = 'Étudiant' | 'Personnel';

export const SHOWCASE_CATEGORIES: ShowcaseCategory[] = ['Étudiant', 'Personnel'];

export function normalizeShowcaseCategory(
  category?: string | null
): ShowcaseCategory | null {
  const t = (category || '').trim().toLowerCase();
  if (t === 'personnel') return 'Personnel';
  if (t === 'étudiant' || t === 'etudiant') return 'Étudiant';
  return null;
}

export type ShowcaseRecord = {
  event: string;
  gender: 'M' | 'F';
  category: ShowcaseCategory;
  time: string;
  holder: string;
  holderNorm: string;
  team?: string;
  photoUrl?: string | null;
  profileId?: string;
};

/**
 * All-time record cards for the public vitrine
 * (Messieurs / Dames × Étudiant / Personnel × sprint events).
 * Enriches holders with profile team + optional photoUrl.
 */
export function buildShowcaseRecords(opts: {
  archives?: ArchivedCompetition[] | null;
  performances?: Performance[] | null;
  profiles?: Profile[] | null;
  events?: string[];
  categories?: ShowcaseCategory[];
}): ShowcaseRecord[] {
  const profileByNorm = new Map<string, Profile>();
  (opts.profiles || []).forEach((p) => {
    const full = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
    const norm = normalizeName(full);
    if (norm) profileByNorm.set(norm, p);
    if (p.id) profileByNorm.set(normalizeName(p.id), p);
  });

  const events = opts.events?.length
    ? opts.events
    : [
        '25m Papillon',
        '25m Dos',
        '25m Brasse',
        '25m Crawl',
        '50m Papillon',
        '50m Dos',
        '50m Brasse',
        '50m Crawl',
      ];
  const categories = opts.categories?.length
    ? opts.categories
    : SHOWCASE_CATEGORIES;

  const boards = buildIndividualBestLeaderboards({
    archives: opts.archives,
    performances: opts.performances,
    profiles: opts.profiles,
  });

  const resolveEntryCategory = (entry: {
    holderNorm: string;
    category?: string;
    swimmerId?: string;
  }): ShowcaseCategory | null => {
    const direct = normalizeShowcaseCategory(entry.category);
    if (direct) return direct;
    const profile =
      profileByNorm.get(entry.holderNorm) ||
      (entry.swimmerId
        ? profileByNorm.get(normalizeName(entry.swimmerId))
        : undefined);
    return normalizeShowcaseCategory(profile?.category);
  };

  const rows: ShowcaseRecord[] = [];
  (['M', 'F'] as const).forEach((gender) => {
    events.forEach((event) => {
      const label = canonicalEventName(event) || event;
      const board =
        boards.get(recordKey(label, gender)) ||
        boards.get(recordKey(event, gender));
      if (!board?.entries?.length) return;

      categories.forEach((category) => {
        const best = board.entries.find(
          (e) => resolveEntryCategory(e) === category
        );
        if (!best?.time || !best.holder) return;
        const profile =
          profileByNorm.get(best.holderNorm) ||
          (best.swimmerId
            ? profileByNorm.get(normalizeName(best.swimmerId))
            : undefined);
        rows.push({
          event: label,
          gender,
          category,
          time: best.time,
          holder: best.holder,
          holderNorm: best.holderNorm,
          team: best.team || profile?.team,
          photoUrl: profile?.photoUrl || null,
          profileId: best.swimmerId || profile?.id || best.holderNorm,
        });
      });
    });
  });

  return rows;
}

export type ShowcasePodiumHolder = {
  holder: string;
  holderNorm: string;
  gender: 'M' | 'F';
  category?: ShowcaseCategory;
  team?: string;
  photoUrl?: string | null;
  profileId?: string;
  recordCount: number;
  records: ShowcaseRecord[];
};

/**
 * Rank record holders by how many all-time event records they own
 * (per gender, optionally within one category).
 * Ties broken by more distinct strokes/distances then name.
 */
export function buildShowcasePodium(opts: {
  archives?: ArchivedCompetition[] | null;
  performances?: Performance[] | null;
  profiles?: Profile[] | null;
  events?: string[];
  categories?: ShowcaseCategory[];
  category?: ShowcaseCategory;
  gender?: 'M' | 'F';
  limit?: number;
}): ShowcasePodiumHolder[] {
  const rows = buildShowcaseRecords(opts).filter((r) => {
    if (opts.gender && r.gender !== opts.gender) return false;
    if (opts.category && r.category !== opts.category) return false;
    return true;
  });

  const byHolder = new Map<string, ShowcasePodiumHolder>();
  rows.forEach((r) => {
    const key = `${r.category}:${r.gender}:${r.holderNorm}`;
    const existing = byHolder.get(key);
    if (existing) {
      existing.records.push(r);
      existing.recordCount = existing.records.length;
      if (!existing.photoUrl && r.photoUrl) existing.photoUrl = r.photoUrl;
      if (!existing.team && r.team) existing.team = r.team;
      if (!existing.profileId && r.profileId) existing.profileId = r.profileId;
    } else {
      byHolder.set(key, {
        holder: r.holder,
        holderNorm: r.holderNorm,
        gender: r.gender,
        category: r.category,
        team: r.team,
        photoUrl: r.photoUrl,
        profileId: r.profileId,
        recordCount: 1,
        records: [r],
      });
    }
  });

  const ranked = Array.from(byHolder.values()).sort((a, b) => {
    if (b.recordCount !== a.recordCount) return b.recordCount - a.recordCount;
    return a.holder.localeCompare(b.holder, 'fr');
  });

  return typeof opts.limit === 'number' ? ranked.slice(0, opts.limit) : ranked;
}

export function buildMicAnnouncement(opts: {
  event: string;
  gender: 'M' | 'F' | 'X';
  heatNumber: number;
  newRecord: RecordHolder;
  oldRecord: RecordHolder | null | undefined;
  brokeHistorical: boolean;
}): string {
  const cat = genderLabel(opts.gender);
  const kind = opts.brokeHistorical ? 'RECORD OFFICIEL' : 'RECORD DE LA SOIRÉE';
  const oldLine = opts.oldRecord?.time
    ? ` Ancien record : ${opts.oldRecord.holder} en ${opts.oldRecord.time}.`
    : '';
  return (
    `Annonce micro — ${kind}. ` +
    `${cat}, ${opts.event}, série ${opts.heatNumber}. ` +
    `Nouveau record : ${opts.newRecord.holder} en ${opts.newRecord.time} !` +
    oldLine
  );
}

export type IndividualBestMeta = {
  team?: string;
  category?: string;
  competitionName?: string;
  date?: string;
  season?: string;
  swimmerId?: string;
};

export type IndividualBestEntry = {
  holder: string;
  holderNorm: string;
  time: string;
  timeSec: number;
} & IndividualBestMeta;

export type EventBestLeaderboard = {
  key: string;
  eventLabel: string;
  gender: string;
  /** One personal best per swimmer, sorted fastest → slowest. */
  entries: IndividualBestEntry[];
};

export type BestTimeRankBadge = {
  rank: number;
  total: number;
  kind: 'gold' | 'silver' | 'bronze' | 'rank';
  /** Short label for UI: "🏆 record", "🥈 2e", "🥉 3e", or "10/42". */
  shortLabel: string;
  /** Longer label: "2e meilleur temps", etc. */
  longLabel: string;
};

function upsertIndividualBest(
  byKey: Map<string, Map<string, IndividualBestEntry>>,
  key: string,
  holder: string,
  time: string,
  meta: IndividualBestMeta = {}
) {
  if (!holder || !time || time === 'AT') return;
  const timeSec = timeToSeconds(time);
  if (!Number.isFinite(timeSec) || timeSec <= 0) return;
  const holderNorm = normalizeName(holder);
  if (!byKey.has(key)) byKey.set(key, new Map());
  const bucket = byKey.get(key)!;
  const existing = bucket.get(holderNorm);
  if (!existing || timeSec < existing.timeSec) {
    bucket.set(holderNorm, {
      holder,
      holderNorm,
      time,
      timeSec,
      team: meta.team || existing?.team,
      category: meta.category || existing?.category,
      competitionName: meta.competitionName || existing?.competitionName,
      date: meta.date || existing?.date,
      season: meta.season || existing?.season || academicSeasonFromDate(meta.date || existing?.date) || undefined,
      swimmerId: meta.swimmerId || existing?.swimmerId,
    });
  } else {
    // Enrich identity metadata even when time is not improved
    bucket.set(holderNorm, {
      ...existing,
      team: existing.team || meta.team,
      category: existing.category || meta.category,
      competitionName: existing.competitionName || meta.competitionName,
      date: existing.date || meta.date,
      season: existing.season || meta.season || academicSeasonFromDate(existing.date || meta.date) || undefined,
      swimmerId: existing.swimmerId || meta.swimmerId,
    });
  }
}

/**
 * One personal best per swimmer per event+gender across the full site
 * (profiles, performances, archives) — not every chrono, only each swimmer's best.
 * When `season` is set (e.g. « 2025 / 2026 »), only times from that university season count
 * (profiles without dated marks are skipped).
 */
function timesMatchLoose(a: string, b: string): boolean {
  if (!a || !b || a === 'AT' || b === 'AT') return false;
  if (a === b) return true;
  const sa = timeToSeconds(a);
  const sb = timeToSeconds(b);
  if (!Number.isFinite(sa) || !Number.isFinite(sb)) return false;
  return Math.abs(sa - sb) < 0.05;
}

/** Official-deleted PBs on profiles — skip matching marks from every source. */
function buildExcludedBestLookup(
  profiles?: Profile[] | null
): Map<string, Record<string, string>> {
  const map = new Map<string, Record<string, string>>();
  (profiles || []).forEach((p) => {
    if (!p.excludedBestTimes || !Object.keys(p.excludedBestTimes).length) return;
    const holder = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
    const norm = normalizeName(holder || p.id || '');
    if (!norm) return;
    map.set(norm, p.excludedBestTimes);
    if (p.id) map.set(normalizeName(p.id), p.excludedBestTimes);
  });
  return map;
}

function isExcludedBest(
  lookup: Map<string, Record<string, string>>,
  holderNorm: string,
  event: string,
  time: string
): boolean {
  if (!holderNorm || !time) return false;
  const ex = lookup.get(holderNorm);
  if (!ex) return false;
  const eventNorm = normalizeEventName(event);
  for (const [k, excludedTime] of Object.entries(ex)) {
    if (normalizeEventName(k) !== eventNorm) continue;
    if (timesMatchLoose(excludedTime, time)) return true;
    // Whole-event suppress when stored time is '*'
    if (excludedTime === '*') return true;
  }
  return false;
}

export function buildIndividualBestLeaderboards(opts: {
  archives?: ArchivedCompetition[] | null;
  performances?: Performance[] | null;
  profiles?: Profile[] | null;
  /** « 2025 / 2026 » or null/all for all-time */
  season?: string | null;
}): Map<string, EventBestLeaderboard> {
  const byKey = new Map<string, Map<string, IndividualBestEntry>>();
  const seasonKey = normalizeSeasonLabel(opts.season || '') || null;
  const excluded = buildExcludedBestLookup(opts.profiles);
  const inSeason = (date?: string | null, archiveSeason?: string | null) => {
    if (!seasonKey) return true;
    const s = normalizeSeasonLabel(archiveSeason || '') || academicSeasonFromDate(date || undefined);
    return s === seasonKey;
  };

  // Profiles = all-time snapshot only (no per-event date) → skip when filtering a season
  if (!seasonKey) {
    (opts.profiles || []).forEach((p) => {
      if (!p.bestTimes || !p.gender) return;
      const holder = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
      const holderNorm = normalizeName(holder);
      Object.entries(p.bestTimes).forEach(([event, time]) => {
        if (isExcludedBest(excluded, holderNorm, event, time)) return;
        upsertIndividualBest(byKey, recordKey(event, p.gender), holder, time, {
          team: p.team,
          category: p.category,
          swimmerId: p.id,
        });
      });
    });
  }

  (opts.performances || []).forEach((p) => {
    if (!p.time || p.time === 'AT' || !p.gender) return;
    if (!inSeason(p.date)) return;
    const holder = p.swimmerName || 'Nageur historique';
    const holderNorm = normalizeName(holder);
    const event = `${p.distance} ${p.stroke}`;
    if (isExcludedBest(excluded, holderNorm, event, p.time)) return;
    if (p.swimmerId && isExcludedBest(excluded, normalizeName(p.swimmerId), event, p.time)) {
      return;
    }
    upsertIndividualBest(
      byKey,
      recordKey(event, p.gender),
      holder,
      p.time,
      {
        competitionName: p.competitionName,
        date: p.date,
        season: academicSeasonFromDate(p.date) || undefined,
        swimmerId: p.swimmerId,
      }
    );
  });

  (opts.archives || []).forEach((archive) => {
    const archiveDate = archive.eventDate?.split?.('T')?.[0]
      || (archive.archivedAt?.seconds
        ? new Date(archive.archivedAt.seconds * 1000).toISOString().split('T')[0]
        : undefined);
    const archiveSeason = academicSeasonFromDate(archive.eventDate || archiveDate || archive.archivedAt);
    if (!inSeason(archiveDate, archiveSeason)) return;
    (archive.data?.rankings || []).forEach((rank) => {
      if (!rank.finalTimeStr || rank.finalTimeStr === 'AT') return;
      const holderNorm = normalizeName(rank.name);
      if (isExcludedBest(excluded, holderNorm, rank.event, rank.finalTimeStr)) return;
      upsertIndividualBest(
        byKey,
        recordKey(rank.event, rank.gender),
        rank.name,
        rank.finalTimeStr,
        {
          team: rank.team,
          category: rank.category,
          competitionName: archive.name,
          date: archiveDate,
          season: archiveSeason || undefined,
          swimmerId: rank.id,
        }
      );
    });
  });

  const leaderboards = new Map<string, EventBestLeaderboard>();
  byKey.forEach((bucket, key) => {
    const dash = key.lastIndexOf('-');
    const rawLabel = dash >= 0 ? key.slice(0, dash) : key;
    const gender = dash >= 0 ? key.slice(dash + 1) : '';
    const eventLabel = canonicalEventName(rawLabel) || rawLabel;
    const entries = Array.from(bucket.values()).sort((a, b) => a.timeSec - b.timeSec);
    leaderboards.set(key, { key, eventLabel, gender, entries });
  });

  return leaderboards;
}

/** Unique canonical event labels across leaderboards, sorted. */
export function listLeaderboardEvents(
  leaderboards: Map<string, EventBestLeaderboard>,
  opts?: { individualOnly?: boolean }
): string[] {
  const events = new Set<string>();
  leaderboards.forEach((b) => {
    const label = canonicalEventName(b.eventLabel) || b.eventLabel;
    if (opts?.individualOnly && !isIndividualSprintEvent(label)) return;
    events.add(label);
  });
  return Array.from(events).sort((a, b) => a.localeCompare(b, 'fr'));
}

/** Count unique individual sprint events (25/50 × 4 nages), not event×gender. */
export function countUniqueIndividualEvents(
  leaderboards: Map<string, EventBestLeaderboard>
): number {
  return listLeaderboardEvents(leaderboards, { individualOnly: true }).length;
}

export type AggregatedTeamStanding = {
  team: string;
  score: number;
  /** Unique people currently registered on this team (live inscription). */
  swimmersCurrent: number;
  /** Unique people who ever joined this team (archives + profiles + current). */
  swimmersTotal: number;
  /** @deprecated alias of swimmersTotal */
  swimmers: number;
  editions: number;
};

function pointsFromArchiveRankings(
  rankings: Ranking[],
  baselineRecords?: Record<string, RecordHolder> | null
): Record<string, number> {
  // Always recompute vs all-time record (1000-pt scale), ignore stored archive points.
  const { teamScores } = deriveScoresFromRankings(rankings, null, baselineRecords);
  const teamPts: Record<string, number> = {};
  teamScores.forEach((ts) => {
    teamPts[ts.team] = ts.score;
  });
  return teamPts;
}

function ensureTeamAgg(
  agg: Map<
    string,
    { score: number; members: Set<string>; current: Set<string>; editions: Set<string> }
  >,
  team: string
) {
  if (!agg.has(team)) {
    agg.set(team, {
      score: 0,
      members: new Set(),
      current: new Set(),
      editions: new Set(),
    });
  }
  return agg.get(team)!;
}

function addTeamMember(
  agg: Map<
    string,
    { score: number; members: Set<string>; current: Set<string>; editions: Set<string> }
  >,
  team: string | undefined | null,
  name: string | undefined | null,
  opts?: { current?: boolean }
) {
  if (!team || team === 'Indépendant' || !name) return;
  if (/relais/i.test(name)) return;
  const row = ensureTeamAgg(agg, team);
  const norm = normalizeName(name);
  if (!norm) return;
  row.members.add(norm);
  if (opts?.current) row.current.add(norm);
}

/**
 * Aggregate team standings across archives (and optional season filter).
 * Uses archived teamScores when present; otherwise recomputes from rankings.
 * `swimmersCurrent` = unique people still registered on the team (live).
 * `swimmersTotal` = unique people who ever joined (archives + profiles + current).
 */
export function buildAggregatedTeamStandings(opts: {
  archives?: ArchivedCompetition[] | null;
  season?: string | null;
  /** Live edition registrations (actuel). */
  currentSwimmers?: { name: string; team?: string }[] | null;
  /** Profiles with a team affiliation (enrich total / current fallback). */
  profiles?: Profile[] | null;
}): AggregatedTeamStanding[] {
  const seasonKey = normalizeSeasonLabel(opts.season || '') || null;
  const agg = new Map<
    string,
    { score: number; members: Set<string>; current: Set<string>; editions: Set<string> }
  >();

  // Site-wide all-time records so archive points match live (record = 1000).
  const allTimeBaseline = buildBaselineRecords({
    archives: opts.archives,
    profiles: opts.profiles,
  });

  (opts.archives || []).forEach((archive) => {
    const archiveDate = archive.eventDate?.split?.('T')?.[0]
      || (archive.archivedAt?.seconds
        ? new Date(archive.archivedAt.seconds * 1000).toISOString().split('T')[0]
        : undefined);
    const archiveSeason = academicSeasonFromDate(archive.eventDate || archiveDate || archive.archivedAt);
    if (seasonKey) {
      const s = normalizeSeasonLabel(archiveSeason || '') || academicSeasonFromDate(archiveDate);
      if (s !== seasonKey) return;
    }

    const editionId = archive.id || archive.name || archiveDate || 'edition';
    let teamPts: Record<string, number> = {};

    // Prefer recomputing from rankings vs all-time record. Fall back to stored teamScores.
    if (archive.data?.rankings?.length) {
      teamPts = pointsFromArchiveRankings(archive.data.rankings, allTimeBaseline);
    } else if (archive.data?.teamScores?.length) {
      archive.data.teamScores.forEach((ts) => {
        if (!ts.team || ts.team === 'Indépendant') return;
        // Legacy archives stored on /100 scale → lift to /1000 when values look old.
        const raw = ts.score || 0;
        const looksLegacy = raw > 0 && raw <= 400;
        teamPts[ts.team] = (teamPts[ts.team] || 0) + (looksLegacy ? raw * 10 : raw);
      });
    }

    // Everyone who joined the team that edition (roster), not only scorers
    (archive.data?.swimmers || []).forEach((s) => {
      addTeamMember(agg, s.team, s.name);
    });
    (archive.data?.swimmerPoints || []).forEach((sp) => {
      addTeamMember(agg, sp.team, sp.name);
    });
    (archive.data?.rankings || []).forEach((r) => {
      addTeamMember(agg, r.team, r.name);
    });

    Object.entries(teamPts).forEach(([team, score]) => {
      if (!score) return;
      const row = ensureTeamAgg(agg, team);
      row.score += score;
      row.editions.add(editionId);
    });

    // Teams that appeared in roster but scored 0 still count as an edition
    (archive.data?.swimmers || []).forEach((s) => {
      if (!s.team || s.team === 'Indépendant') return;
      ensureTeamAgg(agg, s.team).editions.add(editionId);
    });
    Object.keys(teamPts).forEach((team) => {
      ensureTeamAgg(agg, team).editions.add(editionId);
    });
  });

  // Current live registrations (always — “encore inscrits”)
  (opts.currentSwimmers || []).forEach((s) => {
    addTeamMember(agg, s.team, s.name, { current: true });
  });

  // Profiles enrich all-time totals only (season filter = archive-scoped members + live)
  const hasLiveRoster = (opts.currentSwimmers || []).length > 0;
  if (!seasonKey) {
    (opts.profiles || []).forEach((p) => {
      const name = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
      addTeamMember(agg, p.team, name, { current: !hasLiveRoster });
    });
  } else if (!hasLiveRoster) {
    // No live roster: approximate “actuels” from profiles still affiliated
    (opts.profiles || []).forEach((p) => {
      const name = p.name || `${p.lastName || ''} ${p.firstName || ''}`.trim();
      addTeamMember(agg, p.team, name, { current: true });
    });
  }

  return Array.from(agg.entries())
    .map(([team, v]) => {
      const swimmersTotal = v.members.size;
      const swimmersCurrent = v.current.size;
      return {
        team,
        score: v.score,
        swimmersCurrent,
        swimmersTotal,
        swimmers: swimmersTotal,
        editions: v.editions.size,
      };
    })
    .filter((row) => row.score > 0 || row.swimmersTotal > 0)
    .sort((a, b) => b.score - a.score || a.team.localeCompare(b.team, 'fr'));
}

export function getBestTimeRankBadge(
  leaderboards: Map<string, EventBestLeaderboard>,
  event: string,
  gender: string,
  holderName: string,
  time?: string | null
): BestTimeRankBadge | null {
  const board = leaderboards.get(recordKey(event, gender));
  if (!board?.entries.length) return null;
  const holderNorm = normalizeName(holderName);
  const idx = board.entries.findIndex((e) => e.holderNorm === holderNorm);
  if (idx < 0) return null;
  const entry = board.entries[idx];
  if (time && time !== 'AT' && timeToSeconds(time) !== entry.timeSec) {
    // Only badge the swimmer's actual personal best, not slower history rows.
    return null;
  }
  const rank = idx + 1;
  const total = board.entries.length;
  if (rank === 1) {
    return { rank, total, kind: 'gold', shortLabel: '🏆 record', longLabel: 'Meilleur temps (record)' };
  }
  if (rank === 2) {
    return { rank, total, kind: 'silver', shortLabel: '🥈 2e', longLabel: '2e meilleur temps' };
  }
  if (rank === 3) {
    return { rank, total, kind: 'bronze', shortLabel: '🥉 3e', longLabel: '3e meilleur temps' };
  }
  return {
    rank,
    total,
    kind: 'rank',
    shortLabel: `${rank}/${total}`,
    longLabel: `${rank}e meilleur temps sur ${total}`,
  };
}

/**
 * Progressive session records across heats (order matters).
 * Updates "to beat" heat-by-heat, then marks the final session record holder with isSessionRecord.
 */
export function annotateHeatsWithRecords(
  unsortedHeats: Heat[] | null | undefined,
  resultsMap: Record<string, string>,
  baselineRecords: Record<string, RecordHolder>
): Heat[] {
  if (!unsortedHeats?.length) return [];

  const sorted = [...unsortedHeats].sort(compareHeatsForMeetOrder);

  const sessionBestTimes = new Map<string, RecordHolder>();
  /** First breaker of the historical baseline this session, per event+gender. */
  const historicalBrokenBy = new Map<string, RecordHolder>();

  const withContext = sorted.map((h) => {
    const k = recordKey(h.event, h.gender);
    const baseline = baselineRecords[k];
    const previousSessionBest = sessionBestTimes.get(k);
    const currentToBeat = previousSessionBest || baseline || null;

    let bestTime: string | null = null;
    let bestHolder: string | null = null;
    let isBrokenInThisHeat = false;

    h.swimmers.forEach((s) => {
      const res = resultsMap[`${h.id}-${s.id}`];
      if (!res || res === 'AT') return;
      if (beatsRecord(res, currentToBeat)) {
        if (!bestTime || timeToSeconds(res) < timeToSeconds(bestTime)) {
          bestTime = res;
          bestHolder = s.name;
          isBrokenInThisHeat = true;
        }
      }
    });

    const heatRecord: RecordHolder | null =
      bestTime && bestHolder ? { time: bestTime, holder: bestHolder } : null;
    if (heatRecord) {
      sessionBestTimes.set(k, heatRecord);
    }

    const brokeHistorical =
      !!heatRecord && (!baseline || beatsRecord(heatRecord.time, baseline));

    if (brokeHistorical && heatRecord && !historicalBrokenBy.has(k)) {
      historicalBrokenBy.set(k, heatRecord);
    }

    return {
      ...h,
      recordContext: {
        isBroken: isBrokenInThisHeat,
        brokeHistorical,
        newRecord: heatRecord,
        oldRecord: currentToBeat,
        historicalRecord: baseline || null,
        historicalBrokenBy: null as RecordHolder | null,
        currentBest: previousSessionBest || baseline || null,
        isHistoricalBaseline: !previousSessionBest,
        sessionRecord: null as RecordHolder | null,
        micAnnouncement:
          isBrokenInThisHeat && heatRecord
            ? buildMicAnnouncement({
                event: h.event,
                gender: h.gender,
                heatNumber: h.number,
                newRecord: heatRecord,
                oldRecord: currentToBeat,
                brokeHistorical,
              })
            : null,
      },
    };
  });

  // Second pass: sync final session record + historical breaker onto every heat
  return withContext.map((h) => {
    const k = recordKey(h.event, h.gender);
    return {
      ...h,
      recordContext: {
        ...h.recordContext!,
        sessionRecord: sessionBestTimes.get(k) || null,
        historicalBrokenBy: historicalBrokenBy.get(k) || null,
      },
    };
  });
}

/** True when this swimmer's result is the current session record for the heat's event+gender. */
export function isSwimmerSessionRecord(
  heat: Heat,
  swimmer: Swimmer,
  resultTime: string | undefined | null
): boolean {
  const sessionRecord = heat.recordContext?.sessionRecord;
  if (!sessionRecord || !resultTime || resultTime === 'AT') return false;
  return (
    timeToSeconds(resultTime) === timeToSeconds(sessionRecord.time) &&
    normalizeName(swimmer.name) === normalizeName(sessionRecord.holder)
  );
}

/**
 * Mark rankings that hold the competition record for their event+gender
 * (best time of the evening that also beats the historical baseline when one exists).
 */
export function annotateRankingsWithRecords(
  rankings: Ranking[],
  baselineRecords: Record<string, RecordHolder> = {}
): Ranking[] {
  if (!rankings?.length) return [];

  const bestByKey = new Map<string, Ranking>();
  rankings.forEach((r) => {
    if (!r.finalTimeStr || r.finalTimeStr === 'AT') return;
    const k = recordKey(r.event, r.gender);
    const existing = bestByKey.get(k);
    if (!existing || r.finalTimeSec < existing.finalTimeSec) {
      bestByKey.set(k, r);
    }
  });

  return rankings.map((r) => {
    const k = recordKey(r.event, r.gender);
    const best = bestByKey.get(k);
    const baseline = baselineRecords[k];
    const isBestOfEvening =
      !!best &&
      best.id === r.id &&
      best.event === r.event &&
      normalizeName(best.name) === normalizeName(r.name) &&
      best.finalTimeStr === r.finalTimeStr;

    const beatsHistorical = !baseline || beatsRecord(r.finalTimeStr, baseline);
    // Evening #1 is a "record" when it improves on history, or when no baseline exists
    // (archives without prior data still highlight the evening best).
    const isRecord = isBestOfEvening && beatsHistorical;

    return { ...r, isRecord };
  });
}

/** Rankings that established a new record vs historical baseline. */
export function computeBrokenRecords(
  rankings: Ranking[],
  baselineRecords: Record<string, RecordHolder>
): Ranking[] {
  return annotateRankingsWithRecords(rankings, baselineRecords).filter((r) => {
    if (!r.isRecord) return false;
    const baseline = baselineRecords[recordKey(r.event, r.gender)];
    // Only list as "broken" when there was a previous mark to beat
    return !!baseline && beatsRecord(r.finalTimeStr, baseline);
  });
}

export type RecordBreakStep = { holder: string; time: string };

/** One event×gender story: who was beaten + successive breakers tonight. */
export type BrokenRecordStory = {
  key: string;
  event: string;
  gender: string;
  /** All-time mark at the start of the evening (who was beaten). */
  previous: RecordBreakStep;
  /** Chronological breakers tonight; last entry is the current record. */
  chain: RecordBreakStep[];
};

/**
 * Build record-break stories for the results banner.
 * Prefers heat progression (full chain); falls back to final rankings vs baseline.
 */
export function computeBrokenRecordStories(opts: {
  heats?: Heat[] | null;
  rankings?: Ranking[] | null;
  baselineRecords: Record<string, RecordHolder>;
}): BrokenRecordStory[] {
  const { heats, rankings, baselineRecords } = opts;
  const byKey = new Map<string, BrokenRecordStory>();

  const sortedHeats = [...(heats || [])].sort(compareHeatsForMeetOrder);

  sortedHeats.forEach((h) => {
    const ctx = h.recordContext;
    if (!ctx?.brokeHistorical || !ctx.newRecord?.time || !ctx.newRecord.holder) return;
    const k = recordKey(h.event, h.gender);
    const baseline = baselineRecords[k];
    if (!baseline?.time) return;
    // Must actually beat the historical baseline (not only a session mark)
    if (!beatsRecord(ctx.newRecord.time, baseline)) return;

    if (!byKey.has(k)) {
      const previous: RecordBreakStep = ctx.oldRecord?.time
        && normalizeName(ctx.oldRecord.holder) === normalizeName(baseline.holder)
        && ctx.oldRecord.time === baseline.time
        ? { holder: ctx.oldRecord.holder, time: ctx.oldRecord.time }
        : { holder: baseline.holder, time: baseline.time };
      byKey.set(k, {
        key: k,
        event: h.event,
        gender: h.gender,
        previous,
        chain: [],
      });
    }

    const story = byKey.get(k)!;
    const last = story.chain[story.chain.length - 1];
    const next: RecordBreakStep = {
      holder: ctx.newRecord.holder,
      time: ctx.newRecord.time,
    };
    // Append only if faster than previous step (or first step)
    if (
      !last ||
      timeToSeconds(next.time) < timeToSeconds(last.time)
    ) {
      // Avoid duplicate same holder+time
      if (
        !last ||
        normalizeName(last.holder) !== normalizeName(next.holder) ||
        last.time !== next.time
      ) {
        story.chain.push(next);
      }
    }
  });

  // Fallback / fill from final rankings when no heat chain (e.g. archives)
  const finalBroken = computeBrokenRecords(rankings || [], baselineRecords);
  finalBroken.forEach((r) => {
    const k = recordKey(r.event, r.gender);
    const baseline = baselineRecords[k];
    if (!baseline?.time) return;
    if (!byKey.has(k)) {
      byKey.set(k, {
        key: k,
        event: r.event,
        gender: r.gender,
        previous: { holder: baseline.holder, time: baseline.time },
        chain: [{ holder: r.name, time: r.finalTimeStr }],
      });
      return;
    }
    const story = byKey.get(k)!;
    const last = story.chain[story.chain.length - 1];
    if (
      last &&
      (timeToSeconds(r.finalTimeStr) < timeToSeconds(last.time) ||
        (r.finalTimeStr === last.time &&
          normalizeName(r.name) !== normalizeName(last.holder)))
    ) {
      // Ensure final evening best is the tip of the chain
      if (timeToSeconds(r.finalTimeStr) < timeToSeconds(last.time)) {
        story.chain.push({ holder: r.name, time: r.finalTimeStr });
      } else if (
        r.finalTimeStr === last.time &&
        normalizeName(r.name) !== normalizeName(last.holder)
      ) {
        story.chain[story.chain.length - 1] = {
          holder: r.name,
          time: r.finalTimeStr,
        };
      }
    }
  });

  return Array.from(byKey.values())
    .filter((s) => s.chain.length > 0)
    .sort((a, b) =>
      a.event.localeCompare(b.event, 'fr') ||
      a.gender.localeCompare(b.gender)
    );
}
