import assert from "node:assert/strict";
import test from "node:test";
import { syncBansToExtras, withScryfallCacheBust } from "../src/lib/facts/bans";
import { FORMATS } from "../src/lib/types";
import type { FactExtras } from "../src/lib/facts/types";

function extras(snapshot: FactExtras["banSnapshot"] = {}, events: FactExtras["banEvents"] = []): FactExtras {
  return { schemaVersion: 1, videos: [], banEvents: events, banSnapshot: snapshot };
}

function emptyLists(): FactExtras["banSnapshot"] {
  return Object.fromEntries(FORMATS.map((format) => [format, { banned: [] as string[], restricted: [] as string[] }]));
}

function jsonResponse(names: string[], nextPage?: string): Response {
  return new Response(JSON.stringify({ data: names.map((name) => ({ name })), has_more: Boolean(nextPage), next_page: nextPage }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

test("withScryfallCacheBust adds a unique cache-buster and keeps the encoded query", () => {
  const url = withScryfallCacheBust("https://api.scryfall.com/cards/search?q=banned%3Apioneer&unique=cards", 1796064000000);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("q"), "banned:pioneer");
  assert.equal(parsed.searchParams.get("unique"), "cards");
  assert.equal(parsed.searchParams.get("_"), "1796064000000");
});

test("syncBansToExtras cache-busts every Scryfall request and records list diffs", async () => {
  const lists: Record<string, string[]> = {
    "banned:pioneer": ["Academic Dispute", "Badgermole Cub", "Monstrous Rage", "Wildgrowth Walker"],
    "banned:modern": ["Basking Broodscale", "Malevolent Rumble"],
  };
  const calls: { url: string; cacheControl: string | null }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, cacheControl: new Headers(init?.headers).get("Cache-Control") });
    const query = new URL(url).searchParams.get("q") ?? "";
    return jsonResponse(lists[query] ?? []);
  }) as typeof fetch;
  try {
    const previous = extras({
      ...emptyLists(),
      Pioneer: { banned: ["Amalia Benavides Aguirre"], restricted: [] },
      Modern: { banned: [], restricted: [] },
    });
    const logs: string[] = [];
    const next = await syncBansToExtras(previous, (message) => logs.push(message));
    assert.equal(calls.length, FORMATS.length * 2);
    for (const call of calls) {
      const parsed = new URL(call.url);
      assert.ok(parsed.searchParams.get("_"), `missing cache bust: ${call.url}`);
      assert.equal(call.cacheControl, "no-cache");
    }
    assert.ok(calls.some((call) => new URL(call.url).searchParams.get("q") === "banned:pioneer"));
    const events = next.banEvents.map((event) => `${event.format}|${event.card}|${event.action}`).sort();
    assert.deepEqual(events, [
      "Modern|Basking Broodscale|banned",
      "Modern|Malevolent Rumble|banned",
      "Pioneer|Academic Dispute|banned",
      "Pioneer|Amalia Benavides Aguirre|unbanned",
      "Pioneer|Badgermole Cub|banned",
      "Pioneer|Monstrous Rage|banned",
      "Pioneer|Wildgrowth Walker|banned",
    ]);
    assert.equal(next.banEvents.every((event) => event.date === new Date().toISOString().slice(0, 10)), true);
    assert.equal(next.banSnapshot.Pioneer?.banned.includes("Academic Dispute"), true);
    assert.equal(next.banSnapshot.Pioneer?.banned.includes("Amalia Benavides Aguirre"), false);
    assert.ok(logs.some((line) => /Pioneer: 5 ban change\(s\)/.test(line)));
    assert.ok(logs.some((line) => /Modern: 2 ban change\(s\)/.test(line)));
    assert.ok(logs.some((line) => /Standard: no changes/.test(line)));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("syncBansToExtras cache-busts Scryfall pagination URLs", async () => {
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const parsed = new URL(url);
    const query = parsed.searchParams.get("q") ?? "";
    if (query === "banned:pioneer" && !parsed.searchParams.has("page")) {
      return jsonResponse(["Academic Dispute"], "https://api.scryfall.com/cards/search?q=banned%3Apioneer&unique=cards&page=2");
    }
    return jsonResponse([]);
  }) as typeof fetch;
  try {
    await syncBansToExtras(extras(emptyLists()));
    const pageTwo = calls.find((url) => new URL(url).searchParams.get("page") === "2");
    assert.ok(pageTwo);
    assert.ok(new URL(pageTwo).searchParams.get("_"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a failed Scryfall fetch leaves extras unchanged", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("nope", { status: 503 })) as typeof fetch;
  try {
    const previous = extras({ Pioneer: { banned: ["Amalia Benavides Aguirre"], restricted: [] } });
    const logs: string[] = [];
    const next = await syncBansToExtras(previous, (message) => logs.push(message));
    assert.equal(next, previous);
    assert.ok(logs.some((line) => /ban sync unchanged: scryfall 503/.test(line)));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the first observation of a format records a baseline and no events", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const query = new URL(String(input)).searchParams.get("q") ?? "";
    return jsonResponse(query === "banned:pioneer" ? ["Academic Dispute"] : []);
  }) as typeof fetch;
  try {
    const next = await syncBansToExtras(extras());
    assert.deepEqual(next.banEvents, []);
    assert.deepEqual(next.banSnapshot.Pioneer?.banned, ["Academic Dispute"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
