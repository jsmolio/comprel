// Publish compact facts and a display snapshot from the public tournament cache.
// Does not connect to Postgres. Exit 0 only after a snapshot rename that passed
// the publish gate. Any other exit leaves the previous snapshot in place.
// The scheduled workflow commits only when this process exits 0.

try {
  (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile?.(".env");
} catch {
  /* .env optional */
}

import fs from "node:fs";
import path from "node:path";
import { applyScrapedMtgoEvent } from "../src/lib/facts/apply-mtgo";
import { boardUseful } from "../src/lib/facts/boards";
import { rulesSyncEvents, syncUpstreamRules } from "../src/lib/archetype/rules-sync";
import { classifierVersion } from "../src/lib/facts/classifier-version";
import { buildSnapshotBody } from "../src/lib/facts/compute";
import { syncBansToExtras } from "../src/lib/facts/bans";
import { cardNamesFromBoards, enrichCardSnaps } from "../src/lib/facts/cards";
import { normalizeCacheItem } from "../src/lib/facts/normalize";
import { publishSnapshot } from "../src/lib/facts/publish";
import { decidePublish } from "../src/lib/facts/publish-policy";
import { FactStore, withPublishLock } from "../src/lib/facts/store";
import type { SnapshotCoverage, VideosState } from "../src/lib/facts/types";
import { VIDEO_MAX_RESULTS, refreshVideoState, selectVideoTargets, videoHorizonStart } from "../src/lib/facts/videos";
import { reportIngestDiagnostic, shortListEvents, shortListStatus, shortListTotal, type DiagnosticEvent } from "../src/lib/ingest-summary";
import { assessMtgoImport, importMtgo, listingEmptyPersisted, type MtgoImportResult, type MtgoKnowledge } from "../src/lib/sources/mtgo";
import { loadMtgoRetryQueue, loadMtgoSeedUrls, mtgoRetryPath, mtgoSeedPath, saveMtgoRetryQueue } from "../src/lib/sources/mtgo-retry";
import { importPremierEvents, PREMIER_LOOKBACK_DAYS } from "../src/lib/sources/premier";
import { searchYoutube } from "../src/lib/sources/youtube-search";
import { discoverRecentCacheFiles, SOURCE_LABELS, type DiscoveredCacheFile } from "../src/lib/sources/mtgodecklistcache";
import { createPremierDraftLookup, draftNumbersFromCacheItem, isPremierName } from "../src/lib/sources/premier-parse";
import { FORMATS, type Format, type RawCacheItem } from "../src/lib/types";

function flag(name: string): string | undefined {
  const hit = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return hit?.split("=").slice(1).join("=");
}

const FETCH_TIMEOUT_MS = 30_000;
const FETCH_ATTEMPTS = 4;
const POOL = 6;

interface ProgressFile {
  schemaVersion: 1;
  classifierVersion: string;
  done: string[];
}

function progressPath(store: FactStore): string {
  return path.join(store.factDir, "progress.json");
}

function loadDone(store: FactStore, version: string): Set<string> {
  const file = progressPath(store);
  if (!fs.existsSync(file)) return new Set();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as ProgressFile;
    if (parsed.classifierVersion !== version) return new Set();
    return new Set(parsed.done ?? []);
  } catch {
    return new Set();
  }
}

function saveDone(store: FactStore, version: string, done: Set<string>) {
  const file = progressPath(store);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body: ProgressFile = { schemaVersion: 1, classifierVersion: version, done: [...done].sort() };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(body));
  fs.renameSync(tmp, file);
}

type FetchResult = { kind: "event"; item: RawCacheItem } | { kind: "empty" } | { kind: "missing" } | { kind: "failed" };

async function fetchJson(url: string): Promise<FetchResult> {
  for (let attempt = 0; attempt < FETCH_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "comprel-ingest" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const text = await res.text();
        if (!text.trim()) return { kind: "empty" };
        try {
          return { kind: "event", item: JSON.parse(text) as RawCacheItem };
        } catch {
          return { kind: "failed" };
        }
      }
      if (res.status === 404) return { kind: "missing" };
      if (res.status !== 429 && res.status < 500) return { kind: "failed" };
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }
  return { kind: "failed" };
}

async function readUpstream(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "comprel-ingest" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.trim() ? text : null;
  } catch {
    return null;
  }
}

function cacheUrl(sourcePath: string): string {
  const parts = sourcePath.split("/").map((part) => encodeURIComponent(part));
  return `https://raw.githubusercontent.com/fbettega/MTG_decklistcache/main/${parts.join("/")}`;
}

async function mapPool<T>(items: T[], worker: (item: T) => Promise<void>) {
  let cursor = 0;
  async function run() {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(POOL, items.length) }, () => run()));
}

function folderSpan(files: DiscoveredCacheFile[]): { newest: string | null; oldest: string | null } {
  const dates = files.map((file) => file.folderDate).sort();
  return { oldest: dates[0] ?? null, newest: dates[dates.length - 1] ?? null };
}

function publishedMtgoMisses(root: string): { reason: string }[] | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, "data", "published", "magic", "index.json"), "utf8")) as {
      coverage?: { mtgoMisses?: { reason: string }[] };
    };
    return parsed.coverage?.mtgoMisses;
  } catch {
    return undefined;
  }
}

function lagDays(newest: string | null, now: Date): number | null {
  if (!newest) return null;
  const then = Date.parse(`${newest}T00:00:00.000Z`);
  if (Number.isNaN(then)) return null;
  return Math.floor((now.getTime() - then) / 86_400_000);
}

async function main() {
  const args = new Set(process.argv.slice(2).map((arg) => arg.split("=")[0]));
  const incremental = args.has("--incremental");
  const days = Number(flag("days")) || (incremental ? 5 : 790);
  const yearsToScan = Math.max(2, Math.ceil(days / 365) + 1);
  const noMtgo = args.has("--no-mtgo");
  const noScryfall = args.has("--no-scryfall");
  const noBans = args.has("--no-bans");
  const noPrune = args.has("--no-prune");
  const allowIncompleteMtgo = args.has("--allow-incomplete-mtgo");
  // `--out`, not `--dir`: pnpm treats `--dir` as its own workspace option.
  const root = flag("out") || process.cwd();
  const store = new FactStore(root);
  const allow = new Set<Format>(FORMATS);
  const log = (message: string) => console.log(message);

  if (args.has("--premier-dry-run")) {
    const report = await importPremierEvents({ store, days: PREMIER_LOOKBACK_DAYS, dryRun: true, log });
    for (const event of report.events) {
      log(`  ${event.name} [${event.format}] ${event.decks} decks, ${event.matches} matches, kept ${event.kept}`);
      for (const row of event.top) log(`    ${row.rank ?? "-"}. ${row.player} — ${row.archetype}`);
    }
    if (report.misses.length) log(`  misses: ${report.misses.map((miss) => `${miss.reason} ${miss.ref}`).join("; ")}`);
    return 0;
  }
  const failed: string[] = [];
  let emptyFiles = 0;
  const shortLists: { ref: string; dropped: number }[] = [];
  const draftLookup = createPremierDraftLookup(readUpstream);
  const draftNumbersFor = async (item: RawCacheItem, stableId: string): Promise<Set<number> | null> => {
    const fromItem = draftNumbersFromCacheItem(item);
    if (fromItem) return fromItem;
    const label = `${item.Tournament?.Name ?? ""} ${stableId}`;
    if (!isPremierName(label)) return null;
    try {
      return await draftLookup(label);
    } catch {
      return null;
    }
  };
  const noteDropped = (ref: string, dropped: number) => {
    if (dropped > 0) shortLists.push({ ref, dropped });
  };

  const code = await withPublishLock(store, async () => {
    log("→ Checking MTGOFormatData rules…");
    const rulesSync = await syncUpstreamRules({ root, log });
    const version = classifierVersion();
    const done = loadDone(store, version);
    log(`→ Discovering ${days} cache day(s) across ${yearsToScan} year(s)…`);
    const files = await discoverRecentCacheFiles(days, yearsToScan);
    const span = folderSpan(files);
    log(`  ${files.length} files, folders ${span.oldest ?? "none"} → ${span.newest ?? "none"}`);
    let written = 0;
    let skipped = 0;
    let finished = 0;
    const mtgoLists = new Set<string>();
    const started = Date.now();

    await mapPool(files, async (file) => {
      if (!incremental && done.has(file.fullPath)) {
        skipped++;
        finished++;
        return;
      }
      const fetched = await fetchJson(file.rawUrl);
      if (fetched.kind === "failed" || fetched.kind === "missing") {
        failed.push(file.fullPath);
        finished++;
        return;
      }
      if (fetched.kind === "empty") {
        emptyFiles++;
        done.add(file.fullPath);
        skipped++;
        finished++;
        return;
      }
      const item = fetched.item;
      const stableId = file.fullPath.split("/").pop()!.replace(/\.json$/i, "");
      const draftNumbers = await draftNumbersFor(item, stableId);
      const normalized = normalizeCacheItem(file.label, stableId, item, allow, version, file.fullPath, undefined, draftNumbers);
      if (normalized) noteDropped(file.fullPath, normalized.droppedLists ?? 0);
      if (normalized && file.label === "mtgo.com" && Object.values(normalized.boards).some(boardUseful)) {
        mtgoLists.add(stableId);
      }
      if (normalized) {
        const put = store.putEvent(normalized.event);
        if (put.changed) written++;
        else skipped++;
      } else {
        skipped++;
      }
      done.add(file.fullPath);
      finished++;
      if (finished % 25 === 0) saveDone(store, version, done);
      if (finished % 100 === 0 || finished === files.length) {
        const elapsed = (Date.now() - started) / 1000;
        log(`  ${finished}/${files.length} in ${elapsed.toFixed(0)}s (wrote ${written}, skipped ${skipped}, failed ${failed.length})`);
      }
    });
    saveDone(store, version, done);
    log(`  cache events changed ${written}, unchanged or untracked ${skipped}, failed ${failed.length}`);

    let premierMisses: DiagnosticEvent[] = [];
    let premierUnattempted: DiagnosticEvent[] = [];
    log("→ Premier events from magic.gg (Melee pairings when the tournament id is public)…");
    const premier = await importPremierEvents({ store, days: PREMIER_LOOKBACK_DAYS, log });
    premierMisses = premier.misses.map((miss) => ({ ref: miss.ref, reason: miss.reason, detail: miss.detail }));
    premierUnattempted = premier.unattempted.map((miss) => ({ ref: miss.ref, reason: miss.reason, detail: miss.detail }));
    for (const row of premier.droppedLists) noteDropped(row.ref, row.dropped);
    const unmatchedNames = premier.unmatchedNames.map((row) => ({ ref: row.ref, reason: "unmatched-name", detail: row.name }));

    let mtgo: SnapshotCoverage["mtgo"] = noMtgo ? "skipped" : "ok";
    let mtgoMissed = 0;
    let mtgoUnattempted = 0;
    let mtgoMisses: SnapshotCoverage["mtgoMisses"];
    let mtgoUnattemptedEvents: SnapshotCoverage["mtgoUnattemptedEvents"];
    let mtgoDiagnosticMisses: DiagnosticEvent[] = [];
    let scrapedResult: MtgoImportResult | null = null;
    if (!noMtgo && failed.length === 0) {
      log("→ Scraping MTGO for same-day events…");
      const known = (slug: string): MtgoKnowledge => {
        if (mtgoLists.has(slug)) return "lists";
        const event = store.readEvent(`mtgo.com:${slug}`);
        if (!event) return "absent";
        const boards = store.readBoards(event.id);
        if (boards && Object.values(boards).some(boardUseful)) return "lists";
        const named = event.decks.some((deck) => deck.archetype && !deck.archetype.endsWith("Unknown"));
        return event.deckCount > 0 && named ? "lists" : "empty";
      };
      const retryFile = mtgoRetryPath(store.factDir);
      const loadedQueue = loadMtgoRetryQueue(retryFile);
      if (loadedQueue.warning) log(`  ! MTGO retry queue ${loadedQueue.warning}`);
      const mtgoUrls = process.argv
        .filter((arg) => arg.startsWith("--mtgo-url="))
        .map((arg) => arg.split("=").slice(1).join("="));
      const scraped = await importMtgo({
        days: Math.min(days, 4),
        log,
        known,
        priorEmptyListings: listingEmptyPersisted(publishedMtgoMisses(root)) ? 1 : 0,
        retryQueue: loadedQueue.entries,
        seedUrls: [...loadMtgoSeedUrls(mtgoSeedPath(store.factDir)), ...mtgoUrls],
        onItem: async (item, slug, format) => {
          const draftNumbers = await draftNumbersFor(item, slug);
          applyScrapedMtgoEvent({
            store,
            item,
            slug,
            format,
            classifierVersion: version,
            allow,
            draftNumbers,
            onDropped: noteDropped,
          });
        },
      });
      saveMtgoRetryQueue(retryFile, scraped.retryQueue);
      scrapedResult = scraped;
      const assessed = assessMtgoImport(scraped);
      mtgo = assessed.mtgo;
      mtgoMissed = assessed.mtgoMissed;
      mtgoUnattempted = assessed.mtgoUnattempted;
      mtgoMisses = assessed.mtgoMisses;
      mtgoUnattemptedEvents = assessed.mtgoUnattemptedEvents;
      mtgoDiagnosticMisses = assessed.diagnosticMisses;
    }

    const decision = decidePublish({
      discovered: files.length,
      failed: failed.length,
      mtgo,
      allowIncompleteMtgo,
    });
    const emitMagicSummary = (publish: boolean, clock: Date) => {
      const lag = lagDays(span.newest, clock);
      const mtgoLine =
        failed.length > 0 && !noMtgo
          ? "MTGO was not scraped because cache files failed."
          : `MTGO ${mtgo}.`;
      const lagLine =
        lag == null
          ? "No cache folder date was discovered."
          : `Newest cache day ${span.newest}, ${lag} day(s) behind the publish clock.`;
      const droppedLine = shortListStatus(shortListTotal(shortLists));
      reportIngestDiagnostic(
        "magic",
        {
          game: "Magic",
          status: `${publish ? "Publish allowed." : "Publish held."} ${decision.reason} ${mtgoLine} ${lagLine} ${droppedLine}`,
          sections: [
            {
              title: "Missed events",
              events: mtgoDiagnosticMisses,
            },
            {
              title: "MTGO retries",
              events: (scrapedResult?.retryLog ?? []).map((row) => ({
                ref: row.url,
                reason: row.outcome,
                detail: row.detail,
              })),
            },
            {
              title: "Unattempted events",
              events: (scrapedResult?.unattempted ?? []).map((event) => ({
                ref: event.url,
                reason: event.reason,
              })),
            },
            {
              title: "Failed cache files",
              events: failed.map((file) => ({ ref: file, reason: "failed" })),
            },
            {
              title: "Premier misses",
              events: premierMisses,
            },
            {
              title: "Premier unattempted",
              events: premierUnattempted,
            },
            {
              title: "Dropped short lists",
              events: shortListEvents(shortLists),
            },
            {
              title: "Unmatched names",
              events: unmatchedNames,
            },
            {
              title: "Rules sync",
              events: rulesSyncEvents(rulesSync),
            },
          ],
        },
        log,
      );
    };
    if (!decision.publish) {
      log(`→ Holding previous snapshot: ${decision.reason}`);
      if (failed.length) log(`  first failures: ${failed.slice(0, 8).join(", ")}`);
      emitMagicSummary(false, new Date());
      return 1;
    }

    if (!noPrune) {
      const { deleted } = store.pruneToHorizon(store.allEvents());
      log(`  pruned ${deleted.length} event(s) older than the trend horizon`);
    }

    if (!noBans) {
      log("→ Syncing ban lists into the extras sidecar…");
      store.writeExtras(await syncBansToExtras(store.readExtras(), log));
    }

    const now = new Date();
    let videosState: VideosState = process.env.YOUTUBE_API_KEY ? "current" : "no-key";
    try {
      const extrasNow = store.readExtras();
      const preview = buildSnapshotBody(store.allEvents(), new Map(), { videos: [], banEvents: [], cards: {} }, version);
      const today = now.toISOString().slice(0, 10);
      const refreshed = await refreshVideoState(
        {
          videos: extrasNow.videos,
          refreshedOn: extrasNow.videoRefreshedOn ?? {},
          attemptedOn: extrasNow.videoAttemptedOn ?? {},
        },
        selectVideoTargets(preview.formats),
        today,
        Boolean(process.env.YOUTUBE_API_KEY),
        async (target) => {
          try {
            const hits = await searchYoutube(target.format, target.archetype, VIDEO_MAX_RESULTS, videoHorizonStart(today));
            return { ok: true, videos: hits };
          } catch (error) {
            const message = (error as Error).message;
            const quota = /quotaExceeded|dailyLimitExceeded|rateLimitExceeded|\b429\b/.test(message);
            log(`  ! videos ${target.format}/${target.archetype}: ${quota ? "quota" : "upstream error"}`);
            return { ok: false, reason: quota ? "quota" : "error" };
          }
        },
      );
      videosState = refreshed.videosState;
      const datesChanged =
        JSON.stringify(refreshed.refreshedOn) !== JSON.stringify(extrasNow.videoRefreshedOn ?? {}) ||
        JSON.stringify(refreshed.attemptedOn) !== JSON.stringify(extrasNow.videoAttemptedOn ?? {});
      if (refreshed.changed || datesChanged) {
        store.writeExtras({
          ...extrasNow,
          videos: refreshed.videos,
          videoRefreshedOn: refreshed.refreshedOn,
          videoAttemptedOn: refreshed.attemptedOn,
        });
      }
      log(
        `  videos: ${refreshed.videosState}, ${refreshed.videos.length} saved link(s)${refreshed.changed ? ", list changed" : ", list unchanged"}`,
      );
    } catch (error) {
      videosState = "degraded";
      log(`  ! video refresh kept the previous list: ${(error as Error).message}`);
    }

    const coverage: SnapshotCoverage = {
      complete: true,
      requestedDays: days,
      discovered: files.length,
      ingested: files.length - failed.length,
      failed: failed.length,
      emptyFiles,
      newestFolderDate: span.newest,
      oldestFolderDate: span.oldest,
      cacheLagDays: lagDays(span.newest, now),
      mtgo,
    };
    if (mtgo === "partial") {
      coverage.mtgoMissed = mtgoMissed;
      coverage.mtgoUnattempted = mtgoUnattempted;
      if (mtgoMisses) coverage.mtgoMisses = mtgoMisses;
      if (mtgoUnattemptedEvents) coverage.mtgoUnattemptedEvents = mtgoUnattemptedEvents;
    }
    if (coverage.cacheLagDays != null && coverage.cacheLagDays > 2) {
      log(`  ! newest cache folder is ${coverage.cacheLagDays} days behind ${now.toISOString().slice(0, 10)}`);
    }

    emitMagicSummary(true, now);
    log("→ Publishing snapshot…");
    const published = await publishSnapshot(store, {
      classifierVersion: version,
      coverage,
      videosState,
      log,
      prepareCards: noScryfall
        ? undefined
        : (boards, previous) => enrichCardSnaps(cardNamesFromBoards(boards), previous, log),
      fetchNormalized: async (sourcePath) => {
        const folder = sourcePath.split("/")[1];
        const label = SOURCE_LABELS[folder];
        if (!label) return { ok: false, reason: "empty" };
        const fetched = await fetchJson(cacheUrl(sourcePath));
        if (fetched.kind === "missing" || fetched.kind === "empty") return { ok: false, reason: "empty" };
        if (fetched.kind !== "event") return { ok: false, reason: "network" };
        const stableId = sourcePath.split("/").pop()!.replace(/\.json$/i, "");
        const draftNumbers = await draftNumbersFor(fetched.item, stableId);
        const normalized = normalizeCacheItem(label, stableId, fetched.item, allow, version, sourcePath, undefined, draftNumbers);
        return normalized ? { ok: true, normalized } : { ok: false, reason: "empty" };
      },
    });
    log(published.changed ? `  snapshot updated (${decision.reason})` : "  snapshot unchanged");
    return 0;
  });

  return code;
}

const game = flag("game") ?? "magic";

async function run(): Promise<number> {
  if (game === "riftbound") {
    const { publishRiftbound } = await import("./backfill-riftbound");
    return publishRiftbound(process.argv.slice(2));
  }
  if (game === "both") {
    const { publishRiftbound } = await import("./backfill-riftbound");
    const magic = await main().catch((error) => {
      console.error(error);
      return 1;
    });
    const riftbound = await publishRiftbound(process.argv.slice(2)).catch((error) => {
      console.error(error);
      return 1;
    });
    if (magic !== 0) console.error(`Magic publish exited ${magic}; Riftbound was still attempted.`);
    if (riftbound !== 0) console.error(`Riftbound publish exited ${riftbound}; Magic was still attempted.`);
    return magic === 0 || riftbound === 0 ? 0 : 1;
  }
  if (game !== "magic") {
    console.error(`Unknown --game=${game}. Use magic, riftbound, or both.`);
    return 1;
  }
  return main();
}

run()
  .then((code) => {
    if (code !== 0) process.exit(code);
    if (game === "magic" && !process.argv.includes("--premier-dry-run")) console.log("✓ Publish finished.");
    else if (game !== "both") console.log("✓ Riftbound publish finished.");
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
