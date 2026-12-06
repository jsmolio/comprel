import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { classify } from "../src/lib/archetype/classify";
import { isMetaTail } from "../src/lib/meta-rows";
import { archetypeSlugRedirects } from "../src/lib/routing";
import type { BoardCard } from "../src/lib/types";

interface StoredList {
  id: string;
  player: string;
  date: string;
  was: string;
  expect: string;
  mainboard: BoardCard[];
  sideboard: BoardCard[];
}

const LISTS = JSON.parse(
  fs.readFileSync(path.join("tests", "fixtures", "modern-azorius-control-lists.json"), "utf8"),
) as StoredList[];

test("stored Modern lists on the Narset / Day's Undoing shell are Azorius Control", () => {
  assert.ok(LISTS.length >= 15);
  const shell = LISTS.filter((list) =>
    ["shell-chant-narset-days", "shell-narset-days-no-chant", "shell-no-solitude", "shell-jeskai-splash", "shell-bant-splash", "shell-esper-splash", "shell-ink-splash"].includes(
      list.id,
    ),
  );
  assert.equal(shell.length, 7);
  for (const list of shell) {
    const got = classify("Modern", list.mainboard, list.sideboard);
    assert.equal(got.archetype, "Azorius Control", `${list.id} ${list.player} ${list.date} was ${list.was}`);
  }
});

test("stored UW lists outside the shell stay Unknown, and other shells keep their names", () => {
  for (const list of LISTS) {
    const got = classify("Modern", list.mainboard, list.sideboard).archetype;
    assert.equal(got, list.expect, `${list.id} ${list.player} ${list.date} was ${list.was}`);
  }
  const shellNames = new Set(
    LISTS.filter((list) => list.id.startsWith("shell-") || list.id === "existing-wan-shi-tong").map((list) => list.expect),
  );
  assert.deepEqual([...shellNames], ["Azorius Control"]);
});

test("Azorius Control resolves as a live archetype and is not an Other bucket", () => {
  const redirects = archetypeSlugRedirects();
  assert.equal(
    redirects.find((redirect) => redirect.source === "/magic/modern/azorius-control"),
    undefined,
  );
  assert.equal(
    redirects.find((redirect) => redirect.source === "/modern/azorius-control"),
    undefined,
  );
  assert.equal(
    redirects.some((redirect) => redirect.source === "/magic/standard/azorius-control"),
    false,
  );
  assert.equal(isMetaTail({ archetype: "Azorius Control", metaShare: 0.06 }), false);
  assert.equal(isMetaTail({ archetype: "Azorius Unknown", metaShare: 0.06 }), true);
});
