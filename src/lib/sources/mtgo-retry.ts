import fs from "node:fs";
import path from "node:path";

/** Stop retrying a direct URL once it has been waiting this long. */
export const MTGO_RETRY_MAX_AGE_MS = 7 * 86_400_000;

/**
 * Stop retrying after this many failed fetches. The front-page sighting counts
 * as the first attempt. A seed URL starts at zero and counts its first fetch.
 */
export const MTGO_RETRY_MAX_ATTEMPTS = 24;

export const MTGO_RETRY_FILE = "mtgo-retry.json";
export const MTGO_SEED_FILE = "mtgo-seed.json";

/** Misses that leave the event off the front page with nothing stored. */
export const MTGO_RETRY_REASONS = ["empty-decklists", "parse", "timeout"] as const;

export type MtgoRetryReason = (typeof MTGO_RETRY_REASONS)[number] | "seed" | string;

export interface MtgoRetryEntry {
  slug: string;
  url: string;
  /** ISO time of the first empty, unparsed, or timed-out sighting. */
  firstSeen: string;
  attempts: number;
  reason: MtgoRetryReason;
}

export interface MtgoRetryLog {
  url: string;
  outcome: "imported" | "still empty" | "aged out";
  detail?: string;
}

interface MtgoRetryFile {
  schemaVersion: 1;
  entries: MtgoRetryEntry[];
}

interface MtgoSeedFile {
  schemaVersion: 1;
  urls: string[];
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function mtgoRetryPath(factDir: string): string {
  return path.join(factDir, MTGO_RETRY_FILE);
}

export function mtgoSeedPath(factDir: string): string {
  return path.join(factDir, MTGO_SEED_FILE);
}

/** Decklist slug from a full event URL or a bare slug. Null when it is not a slug. */
export function mtgoSlugFromInput(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let slug = text;
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const parts = url.pathname.split("/").filter(Boolean);
      const at = parts.findIndex((part) => part.toLowerCase() === "decklist");
      slug = (at >= 0 ? parts[at + 1] : parts[parts.length - 1]) ?? "";
    } catch {
      return null;
    }
  }
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return null;
  }
  slug = slug.toLowerCase().replace(/\.json$/i, "").replace(/\/+$/g, "");
  return SLUG_RE.test(slug) ? slug : null;
}

export function isMtgoRetryReason(reason: string): boolean {
  return (MTGO_RETRY_REASONS as readonly string[]).includes(reason);
}

function canon(entry: MtgoRetryEntry): MtgoRetryEntry {
  return {
    slug: entry.slug,
    url: entry.url,
    firstSeen: entry.firstSeen,
    attempts: entry.attempts,
    reason: entry.reason,
  };
}

function validEntry(value: unknown): value is MtgoRetryEntry {
  if (!value || typeof value !== "object") return false;
  const row = value as MtgoRetryEntry;
  return (
    typeof row.slug === "string" &&
    SLUG_RE.test(row.slug) &&
    typeof row.url === "string" &&
    row.url.includes("/decklist/") &&
    typeof row.firstSeen === "string" &&
    Number.isFinite(Date.parse(row.firstSeen)) &&
    typeof row.attempts === "number" &&
    Number.isFinite(row.attempts) &&
    row.attempts >= 0 &&
    typeof row.reason === "string" &&
    row.reason.length > 0
  );
}

/** Load the committed queue. A missing file is an empty queue. A bad file is ignored. */
export function loadMtgoRetryQueue(file: string): { entries: MtgoRetryEntry[]; warning?: string } {
  if (!fs.existsSync(file)) return { entries: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as MtgoRetryFile;
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.entries)) {
      return { entries: [], warning: "ignored (schema)" };
    }
    const entries: MtgoRetryEntry[] = [];
    const seen = new Set<string>();
    for (const row of parsed.entries) {
      if (!validEntry(row) || seen.has(row.slug)) continue;
      seen.add(row.slug);
      entries.push(canon(row));
    }
    return { entries };
  } catch {
    return { entries: [], warning: "ignored (not JSON)" };
  }
}

export function saveMtgoRetryQueue(file: string, entries: MtgoRetryEntry[]): void {
  const body: MtgoRetryFile = {
    schemaVersion: 1,
    entries: [...entries].map(canon).sort((a, b) => a.slug.localeCompare(b.slug)),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(body, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/** Manual URL list. A missing file adds nothing. Entries that are not URLs or slugs are dropped. */
export function loadMtgoSeedUrls(file: string): string[] {
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as MtgoSeedFile;
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.urls)) return [];
    return parsed.urls.filter((url): url is string => typeof url === "string" && url.trim().length > 0);
  } catch {
    return [];
  }
}

/**
 * Add seed URLs that are not already queued. Existing rows keep their first-seen
 * time and attempt count.
 */
export function mergeMtgoRetrySeeds(
  existing: readonly MtgoRetryEntry[],
  seeds: readonly { slug: string; url: string }[],
  nowIso: string,
): MtgoRetryEntry[] {
  const map = new Map<string, MtgoRetryEntry>();
  for (const entry of existing) {
    if (!map.has(entry.slug)) map.set(entry.slug, canon(entry));
  }
  for (const seed of seeds) {
    if (map.has(seed.slug)) continue;
    map.set(seed.slug, {
      slug: seed.slug,
      url: seed.url,
      firstSeen: nowIso,
      attempts: 0,
      reason: "seed",
    });
  }
  return [...map.values()].sort(
    (a, b) => a.firstSeen.localeCompare(b.firstSeen) || a.slug.localeCompare(b.slug),
  );
}

/** Why this row should leave the queue without another fetch. Null when it is still due. */
export function mtgoRetryAgeReason(entry: MtgoRetryEntry, nowMs: number): string | null {
  const seen = Date.parse(entry.firstSeen);
  const old = !Number.isFinite(seen) || nowMs - seen >= MTGO_RETRY_MAX_AGE_MS;
  const capped = entry.attempts >= MTGO_RETRY_MAX_ATTEMPTS;
  if (!old && !capped) return null;
  const parts: string[] = [];
  if (old) parts.push(Number.isFinite(seen) ? `${Math.floor((nowMs - seen) / 86_400_000)} days` : "bad first-seen");
  if (capped) parts.push(`${entry.attempts} attempts`);
  return parts.join(", ");
}
