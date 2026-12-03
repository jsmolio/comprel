import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { classify } from "../src/lib/archetype/classify";
import { readAliases } from "../src/lib/formatdata";
import { ARCHETYPE_SLUG_RENAMES, archetypeSlugRedirects } from "../src/lib/routing";
import { slugify } from "../src/lib/slug";
import type { BoardCard } from "../src/lib/types";

interface GapList {
  id: string;
  format: string;
  player: string;
  was: string;
  expect: string;
  mainboard: BoardCard[];
  sideboard: BoardCard[];
}

const LISTS = JSON.parse(fs.readFileSync(path.join("tests", "fixtures", "archetype-gap-lists.json"), "utf8")) as GapList[];

function cards(names: Record<string, number>): BoardCard[] {
  return Object.entries(names).map(([name, count]) => ({ name, count }));
}

test("alias files are flat maps and do not chain", () => {
  for (const format of ["Standard", "Modern"]) {
    const aliases = readAliases(format);
    assert.equal(Array.isArray(aliases), false);
    for (const [key, value] of Object.entries(aliases)) {
      assert.equal(typeof value, "string");
      assert.ok(value.trim().length > 0, key);
      assert.equal(Object.prototype.hasOwnProperty.call(aliases, value), false, `${key} -> ${value}`);
    }
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "comprel-aliases-"));
  const file = path.join(root, "data", "rule-overrides", "Standard", "aliases.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ Aggro: "Midrange", Midrange: "Control" }));
  assert.throws(() => readAliases("Standard", root), /chain/);
  fs.writeFileSync(file, JSON.stringify({ Aggro: "" }));
  assert.throws(() => readAliases("Standard", root), /non-empty/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("stored lists move onto the Goldfish archetype names", () => {
  assert.ok(LISTS.length >= 14);
  for (const list of LISTS) {
    const got = classify(list.format, list.mainboard, list.sideboard).archetype;
    assert.equal(got, list.expect, `${list.id} ${list.player} was ${list.was}`);
  }
});

test("Cudibunda's Sultai shell without Terror of the Peaks stays Sultai Reanimator", () => {
  const list = LISTS.find((row) => row.id === "cudibunda-4c");
  assert.ok(list);
  const main = list.mainboard.filter((card) => card.name !== "Terror of the Peaks");
  assert.equal(classify("Standard", main, list.sideboard).archetype, "Sultai Reanimator");
});

test("a mono-red Slickshot deck without blue prowess spells is not Prowess", () => {
  const got = classify(
    "Standard",
    cards({
      Mountain: 20,
      "Slickshot Show-Off": 4,
      "Emberheart Challenger": 4,
      "Monastery Swiftspear": 4,
      "Monstrous Rage": 4,
      "Burst Lightning": 4,
      "Hired Claw": 4,
      "Rockface Village": 4,
      "Stadium Headliner": 4,
      "Nova Hellkite": 4,
    }),
    [],
  );
  assert.equal(got.archetype.includes("Prowess"), false, got.archetype);
});

test("renamed archetype slugs redirect to the new names", () => {
  const redirects = archetypeSlugRedirects();
  assert.ok(redirects.every((redirect) => redirect.permanent));
  const modern = redirects.find((redirect) => redirect.source === "/magic/modern/broodscale");
  const pixie = redirects.find((redirect) => redirect.source === "/magic/standard/boros-pixie");
  const michelangelo = redirects.find((redirect) => redirect.source === "/standard/selesnya-michelangelo");
  assert.equal(modern?.destination, "/magic/modern/eldrazi-ramp");
  assert.equal(pixie?.destination, "/magic/standard/boros-momo");
  assert.equal(michelangelo?.destination, "/magic/standard/selesnya-aggro");
  assert.equal(slugify("Goryo's Vengeance"), "goryo-s-vengeance");
  assert.ok(ARCHETYPE_SLUG_RENAMES.some((row) => row.from === "goryoreanimator" && row.to === "goryo-s-vengeance"));
  assert.equal(
    redirects.find((redirect) => redirect.source === "/magic/modern/azorius-control")?.destination,
    "/magic/modern/azorius-unknown",
  );
  assert.equal(
    redirects.some((redirect) => redirect.source === "/magic/standard/azorius-control"),
    false,
  );
});
