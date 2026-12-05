/**
 * Soft skips (too few legends, no standings, no rounds) are stable for an
 * event that is already a few days old, and standings often arrive after a
 * new event. Remember the old ones so the next incremental run does not spend
 * the request budget fetching them again.
 */
export const RECENT_EVENT_DAYS = 4;

export interface SoftSkipEntry {
  /** Event start date, YYYY-MM-DD. */
  date: string;
  reason: string;
  /** Day the skip was last confirmed, YYYY-MM-DD. */
  checkedOn: string;
}

/** BoundRift numeric id → last confirmed soft skip. */
export type SoftSkipCache = Record<string, SoftSkipEntry>;

export interface SoftSkipCacheFile {
  schemaVersion: 1;
  events: SoftSkipCache;
}

const DAY_MS = 86_400_000;

export function isRecentEvent(startDatetime: string | null, now: Date, days = RECENT_EVENT_DAYS): boolean {
  if (!startDatetime) return false;
  const time = Date.parse(startDatetime);
  if (Number.isNaN(time)) return false;
  const age = now.getTime() - time;
  return age < days * DAY_MS;
}

/**
 * A cached soft skip that is old enough to trust.
 * Recent events are fetched again. A skip recorded while the event was still
 * inside that window is not trusted after the event ages out: standings often
 * land during the window, and a run can miss the recheck because newer events
 * are fetched first. The next fetch records a fresh confirmation.
 */
export function cachedSoftSkip(
  cache: SoftSkipCache,
  event: { id: number; startDatetime: string | null },
  now: Date,
  days = RECENT_EVENT_DAYS,
): SoftSkipEntry | null {
  const entry = cache[String(event.id)];
  if (!entry) return null;
  if (isRecentEvent(event.startDatetime, now, days)) return null;
  if (!confirmedAfterGrace(event.startDatetime, entry.checkedOn, days)) return null;
  return entry;
}

/** True when `checkedOn` is at least `days` after the event start. Date-only values are UTC midnight. */
function confirmedAfterGrace(startDatetime: string | null, checkedOn: string, days: number): boolean {
  if (!startDatetime) return true;
  const start = Date.parse(startDatetime);
  const checked = Date.parse(checkedOn);
  if (Number.isNaN(start) || Number.isNaN(checked)) return false;
  return checked - start >= days * DAY_MS;
}

export function rememberSoftSkip(
  cache: SoftSkipCache,
  event: { id: number; startDatetime: string | null },
  reason: string,
  now: Date,
): SoftSkipCache {
  const date = event.startDatetime?.slice(0, 10);
  return {
    ...cache,
    [String(event.id)]: {
      date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "undated",
      reason,
      checkedOn: now.toISOString().slice(0, 10),
    },
  };
}

export function forgetSoftSkip(cache: SoftSkipCache, id: number): SoftSkipCache {
  const key = String(id);
  if (!Object.prototype.hasOwnProperty.call(cache, key)) return cache;
  const next = { ...cache };
  delete next[key];
  return next;
}

/** Drop skips whose event date is outside the ingest window. */
export function pruneSoftSkips(cache: SoftSkipCache, now: Date, windowDays: number): SoftSkipCache {
  const cutoff = new Date(now.getTime() - windowDays * DAY_MS).toISOString().slice(0, 10);
  const next: SoftSkipCache = {};
  for (const [id, entry] of Object.entries(cache)) {
    if (entry.date >= cutoff) next[id] = entry;
  }
  return next;
}

export function parseSoftSkipCache(value: unknown): SoftSkipCache {
  if (!value || typeof value !== "object") return {};
  const events = (value as { events?: unknown }).events;
  if (!events || typeof events !== "object" || Array.isArray(events)) return {};
  const cache: SoftSkipCache = {};
  for (const [id, entry] of Object.entries(events as Record<string, unknown>)) {
    if (!/^\d+$/.test(id) || !entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.date !== "string" || typeof row.reason !== "string") continue;
    cache[id] = {
      date: row.date,
      reason: row.reason,
      checkedOn: typeof row.checkedOn === "string" ? row.checkedOn : row.date,
    };
  }
  return cache;
}

export interface IngestCandidate {
  id: number;
  startDatetime: string | null;
}

/**
 * Stored events and trusted soft skips are not fetched. Recent events, and
 * skips confirmed only inside the grace window, stay in `pending` so standings
 * can still fill in.
 */
export function partitionIngestCandidates<T extends IngestCandidate>(
  ordered: readonly T[],
  cache: SoftSkipCache,
  now: Date,
  isStored: (id: number) => boolean,
): { pending: T[]; negativeSkipIds: number[]; alreadyStored: number } {
  const pending: T[] = [];
  const negativeSkipIds: number[] = [];
  let alreadyStored = 0;
  for (const event of ordered) {
    if (isStored(event.id)) {
      alreadyStored += 1;
      continue;
    }
    if (cachedSoftSkip(cache, event, now)) {
      negativeSkipIds.push(event.id);
      continue;
    }
    pending.push(event);
  }
  return { pending, negativeSkipIds, alreadyStored };
}
