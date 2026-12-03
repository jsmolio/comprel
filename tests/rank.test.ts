import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { rankFor, normalizeCacheItem } from "../src/lib/facts/normalize";
import { FORMATS, type RawDeck, type RawStanding } from "../src/lib/types";

function deck(result: string | null): RawDeck {
  return { Player: "Ada", Result: result, Mainboard: [], Sideboard: [] };
}

function standings(rank: number): Map<string, RawStanding> {
  return new Map([
    [
      "Ada",
      { Rank: rank, Player: "Ada", Points: 0, Wins: 0, Losses: 0, Draws: 0, OMWP: 0, GWP: 0, OGWP: 0 },
    ],
  ]);
}

test("rankFor prefers the final-place ordinal over the Swiss standing", () => {
  assert.equal(rankFor(deck("1st Place"), standings(4)), 1);
  assert.equal(rankFor(deck("21th Place"), standings(3)), 21);
  assert.equal(rankFor(deck(null), standings(7)), 7);
  assert.equal(rankFor(deck(null), standings(0)), null);
  assert.equal(rankFor(deck("Top 8"), new Map()), 8);
  assert.equal(rankFor(deck("4-1"), new Map()), null);
});

test("normalizeCacheItem keeps final Challenge places instead of Swiss ranks", () => {
  const island = [{ Count: 60, CardName: "Island" }];
  const normalized = normalizeCacheItem(
    "mtgo.com",
    "standard-challenge-32-rank",
    {
      Tournament: { Name: "Standard Challenge 32", Date: "2026-11-27T19:00:00.000Z", Formats: "Standard" },
      Decks: [
        { Player: "Ada", Result: "1st Place", Mainboard: island, Sideboard: [] },
        { Player: "Bea", Result: "2nd Place", Mainboard: island, Sideboard: [] },
        { Player: "Cid", Result: "3rd Place", Mainboard: island, Sideboard: [] },
      ],
      Standings: [
        { Rank: 4, Player: "Ada", Points: 9, Wins: 3, Losses: 1, Draws: 0, OMWP: 0, GWP: 0, OGWP: 0 },
        { Rank: 7, Player: "Bea", Points: 6, Wins: 2, Losses: 2, Draws: 0, OMWP: 0, GWP: 0, OGWP: 0 },
        { Rank: 1, Player: "Cid", Points: 12, Wins: 4, Losses: 0, Draws: 0, OMWP: 0, GWP: 0, OGWP: 0 },
      ],
    },
    new Set(FORMATS),
    "test",
    null,
  );
  assert.deepEqual(
    normalized?.event.decks.map((row) => [row.player, row.rank]),
    [
      ["Ada", 1],
      ["Bea", 2],
      ["Cid", 3],
    ],
  );
});

test("kthanakit26 is 1st in Standard Challenge 12859858", () => {
  const event = JSON.parse(
    fs.readFileSync(
      "data/published/magic/standard/tournaments/mtgo-com-standard-challenge-32-2026-11-2712859858.json",
      "utf8",
    ),
  ) as { finishes: { player: string; rank: number | null }[] };
  const finish = event.finishes.find((row) => row.player === "kthanakit26");
  assert.ok(finish);
  assert.equal(finish.rank, 1);
});
