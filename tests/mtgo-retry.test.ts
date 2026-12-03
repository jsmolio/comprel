import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { importMtgo, mtgoEventUrl, type MtgoPageFetch } from "../src/lib/sources/mtgo";
import {
  loadMtgoRetryQueue,
  loadMtgoSeedUrls,
  mergeMtgoRetrySeeds,
  mtgoRetryAgeReason,
  MTGO_RETRY_MAX_ATTEMPTS,
  saveMtgoRetryQueue,
  type MtgoRetryEntry,
} from "../src/lib/sources/mtgo-retry";

const TODAY = "2026-11-30";
const NOW = Date.parse(`${TODAY}T18:00:00.000Z`);
const CHALLENGE = "standard-challenge-32-2026-11-3012859893";
const LAST_CHANCE = "standard-last-chance-2026-11-3012859913";

function indexHtml(slugs: string[]): string {
  return slugs.map((slug) => `<a href="/decklist/${slug}">event</a>`).join("");
}

function decksPage(player = "Ada"): string {
  return `<script>window.MTGO.decklists.data = ${JSON.stringify({
    description: "Standard Challenge 32",
    starttime: `${TODAY} 21:00:00.0`,
    decklists: [{ player, loginid: "1", main_deck: [{ qty: "4", card_attributes: { card_name: "Lightning Bolt" } }], sideboard_deck: [] }],
  })};</script>`;
}

function emptyPage(): string {
  return `<script>window.MTGO.decklists.data = ${JSON.stringify({ description: "Standard Challenge 32", decklists: [] })};</script>`;
}

function entry(slug: string, overrides: Partial<MtgoRetryEntry> = {}): MtgoRetryEntry {
  return {
    slug,
    url: mtgoEventUrl(slug),
    firstSeen: new Date(NOW).toISOString(),
    attempts: 1,
    reason: "empty-decklists",
    ...overrides,
  };
}

test("an empty, unparsed, or timed-out event is queued once and a later direct fetch imports it", async () => {
  const empty = CHALLENGE;
  const unparsed = `modern-challenge-32-${TODAY}12859800`;
  const timedOut = `legacy-challenge-32-${TODAY}12859801`;
  const http = `pioneer-challenge-32-${TODAY}12859802`;
  const lines: string[] = [];
  const first = await importMtgo({
    days: 4,
    today: TODAY,
    now: () => NOW,
    sleep: async () => {},
    log: (line) => lines.push(line),
    onItem: () => {},
    fetchPage: async (url): Promise<MtgoPageFetch> => {
      if (url.endsWith("/decklists")) return { kind: "ok", status: 200, html: indexHtml([empty, unparsed, timedOut, http]) };
      if (url.endsWith(empty)) return { kind: "ok", status: 200, html: emptyPage() };
      if (url.endsWith(unparsed)) return { kind: "ok", status: 200, html: "<html>no embed</html>" };
      if (url.endsWith(timedOut)) return { kind: "timeout" };
      return { kind: "http", status: 503 };
    },
  });
  assert.deepEqual(
    first.retryQueue.map((row) => `${row.reason} ${row.slug} ${row.attempts}`).sort(),
    [
      `empty-decklists ${empty} 1`,
      `parse ${unparsed} 1`,
      `timeout ${timedOut} 1`,
    ].sort(),
  );
  assert.equal(first.retryQueue.some((row) => row.slug === http), false);
  const queued = first.retryQueue.find((row) => row.slug === empty);
  assert.ok(queued);
  assert.equal(queued.url, mtgoEventUrl(empty));
  assert.equal(queued.firstSeen, new Date(NOW).toISOString());
  assert.ok(lines.some((line) => line === `  MTGO retry ${mtgoEventUrl(empty)} still empty (empty-decklists, attempt 1)`));

  const imported: string[] = [];
  const fetched: string[] = [];
  const secondLines: string[] = [];
  const second = await importMtgo({
    days: 4,
    today: TODAY,
    now: () => NOW,
    sleep: async () => {},
    log: (line) => secondLines.push(line),
    retryQueue: [queued],
    onItem: (_item, slug) => {
      imported.push(slug);
    },
    fetchPage: async (url): Promise<MtgoPageFetch> => {
      fetched.push(url);
      if (url.split("?")[0].endsWith("/decklists")) return { kind: "ok", status: 200, html: indexHtml(["premodern-showcase-2026-11-301111"]) };
      assert.equal(url, mtgoEventUrl(empty));
      return { kind: "ok", status: 200, html: decksPage() };
    },
  });
  assert.deepEqual(imported, [empty]);
  assert.equal(second.retryQueue.some((row) => row.slug === empty), false);
  assert.equal(fetched.filter((url) => url === mtgoEventUrl(empty)).length, 1);
  assert.ok(secondLines.some((line) => line === `  MTGO retry ${mtgoEventUrl(empty)} imported`));
  assert.equal(secondLines.some((line) => line.includes(mtgoEventUrl(empty)) && line.includes("still empty")), false);
});

test("queued events age out after seven days or the attempt bound without another fetch", async () => {
  const oldSlug = `modern-challenge-32-${TODAY}12859700`;
  const capped = `legacy-challenge-32-${TODAY}12859701`;
  const fetched: string[] = [];
  const lines: string[] = [];
  const result = await importMtgo({
    days: 4,
    today: TODAY,
    now: () => NOW,
    sleep: async () => {},
    log: (line) => lines.push(line),
    onItem: () => {},
    retryQueue: [
      entry(oldSlug, { firstSeen: new Date(NOW - 8 * 86_400_000).toISOString(), attempts: 2 }),
      entry(capped, { attempts: MTGO_RETRY_MAX_ATTEMPTS }),
    ],
    fetchPage: async (url): Promise<MtgoPageFetch> => {
      fetched.push(url);
      if (url.endsWith("/decklists")) return { kind: "ok", status: 200, html: indexHtml([`vintage-league-${TODAY}11111`]) };
      return { kind: "ok", status: 200, html: decksPage() };
    },
  });
  assert.equal(fetched.some((url) => url.includes(oldSlug) || url.includes(capped)), false);
  assert.deepEqual(result.retryQueue, []);
  assert.ok(lines.some((line) => line.startsWith(`  MTGO retry ${mtgoEventUrl(oldSlug)} aged out`)));
  assert.ok(lines.some((line) => line.startsWith(`  MTGO retry ${mtgoEventUrl(capped)} aged out`) && line.includes("attempts")));
});

test("a queued event that is already stored is not fetched again", async () => {
  const stored = `pioneer-challenge-32-${TODAY}12859600`;
  const fresh = `modern-league-${TODAY}11161`;
  const fetched: string[] = [];
  const lines: string[] = [];
  const result = await importMtgo({
    days: 4,
    today: TODAY,
    now: () => NOW,
    sleep: async () => {},
    log: (line) => lines.push(line),
    onItem: () => {},
    known: (slug) => (slug === stored ? "lists" : "absent"),
    retryQueue: [entry(stored)],
    fetchPage: async (url): Promise<MtgoPageFetch> => {
      if (url.endsWith("/decklists")) return { kind: "ok", status: 200, html: indexHtml([stored, fresh]) };
      fetched.push(url);
      return { kind: "ok", status: 200, html: decksPage() };
    },
  });
  assert.deepEqual(fetched, [mtgoEventUrl(fresh)]);
  assert.equal(result.retryQueue.some((row) => row.slug === stored), false);
  assert.ok(lines.some((line) => line === `  MTGO retry ${mtgoEventUrl(stored)} imported (already stored)`));
});

test("queued URLs are fetched before new front-page events and share the request cap", async () => {
  const queued = LAST_CHANCE;
  const fresh = `modern-challenge-32-${TODAY}12859500`;
  const fetched: string[] = [];
  const lines: string[] = [];
  const result = await importMtgo({
    days: 4,
    today: TODAY,
    now: () => NOW,
    sleep: async () => {},
    maxEventRequests: 1,
    log: (line) => lines.push(line),
    onItem: () => {},
    retryQueue: [entry(queued, { reason: "timeout", attempts: 1 })],
    fetchPage: async (url): Promise<MtgoPageFetch> => {
      if (url.endsWith("/decklists")) return { kind: "ok", status: 200, html: indexHtml([fresh]) };
      fetched.push(url);
      return { kind: "ok", status: 200, html: decksPage("duke12") };
    },
  });
  assert.deepEqual(fetched, [mtgoEventUrl(queued)]);
  assert.deepEqual(
    result.unattempted.map((item) => item.slug),
    [fresh],
  );
  const retryAt = lines.findIndex((line) => line.includes(`MTGO retry ${mtgoEventUrl(queued)} imported`));
  const skippedAt = lines.findIndex((line) => line.includes(mtgoEventUrl(fresh)) && line.includes("unattempted"));
  assert.ok(retryAt >= 0 && skippedAt > retryAt);
});

test("a seed URL is imported directly when the front page no longer lists it", async () => {
  const imported: string[] = [];
  const result = await importMtgo({
    days: 4,
    today: TODAY,
    now: () => NOW,
    sleep: async () => {},
    onItem: (_item, slug) => {
      imported.push(slug);
    },
    seedUrls: [`https://www.mtgo.com/decklist/${CHALLENGE}`],
    fetchPage: async (url): Promise<MtgoPageFetch> => {
      if (url.split("?")[0].endsWith("/decklists")) return { kind: "ok", status: 200, html: indexHtml(["premodern-showcase-2026-11-301111"]) };
      assert.equal(url, mtgoEventUrl(CHALLENGE));
      return { kind: "ok", status: 200, html: decksPage() };
    },
  });
  assert.deepEqual(imported, [CHALLENGE]);
  assert.equal(result.retryQueue.length, 0);
});

test("the queue file round-trips and a seed does not reset a row that is already queued", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mtgo-retry-"));
  const file = path.join(dir, "mtgo-retry.json");
  const row = entry(CHALLENGE, { attempts: 3, reason: "timeout" });
  saveMtgoRetryQueue(file, [row, row]);
  const loaded = loadMtgoRetryQueue(file);
  assert.equal(loaded.warning, undefined);
  assert.deepEqual(loaded.entries, [row]);
  fs.writeFileSync(file, "{");
  assert.equal(loadMtgoRetryQueue(file).warning, "ignored (not JSON)");
  assert.deepEqual(loadMtgoRetryQueue(path.join(dir, "missing.json")).entries, []);

  const merged = mergeMtgoRetrySeeds(
    loaded.entries,
    [{ slug: CHALLENGE, url: mtgoEventUrl(CHALLENGE) }, { slug: LAST_CHANCE, url: mtgoEventUrl(LAST_CHANCE) }],
    new Date(NOW).toISOString(),
  );
  assert.equal(merged.find((item) => item.slug === CHALLENGE)?.attempts, 3);
  assert.equal(merged.find((item) => item.slug === CHALLENGE)?.firstSeen, row.firstSeen);
  assert.equal(merged.find((item) => item.slug === LAST_CHANCE)?.attempts, 0);
  assert.equal(merged.find((item) => item.slug === LAST_CHANCE)?.reason, "seed");
  assert.equal(mtgoRetryAgeReason(entry(CHALLENGE, { attempts: 1 }), NOW), null);
  assert.match(mtgoRetryAgeReason(entry(CHALLENGE, { firstSeen: new Date(NOW - 7 * 86_400_000).toISOString() }), NOW) ?? "", /days/);
});

test("the committed seed lists the two missing Nov 30 events and backfill persists the queue", () => {
  const seed = fs.readFileSync("data/facts/v1/mtgo-seed.json", "utf8");
  const urls = loadMtgoSeedUrls("data/facts/v1/mtgo-seed.json");
  assert.match(seed, new RegExp(CHALLENGE));
  assert.match(seed, new RegExp(LAST_CHANCE));
  assert.deepEqual(urls, [mtgoEventUrl(CHALLENGE), mtgoEventUrl(LAST_CHANCE)]);
  const backfill = fs.readFileSync("scripts/backfill.ts", "utf8");
  assert.match(backfill, /loadMtgoRetryQueue/);
  assert.match(backfill, /saveMtgoRetryQueue/);
  assert.match(backfill, /loadMtgoSeedUrls/);
  assert.match(backfill, /--mtgo-url=/);
  assert.match(backfill, /applyScrapedMtgoEvent/);
  const workflow = fs.readFileSync(".github/workflows/ingest.yml", "utf8");
  assert.match(workflow, /cron: "0 \*\/2 \* \* \*"/);
});
