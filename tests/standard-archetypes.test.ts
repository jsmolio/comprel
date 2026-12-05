import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { classify, conditionMatches, knownConditionType, unknownConditionTypes } from "../src/lib/archetype/classify";
import { FactStore } from "../src/lib/facts/store";
import { parseLenientJson } from "../src/lib/formatdata";
import type { BoardCard } from "../src/lib/types";

function cards(names: Record<string, number>): BoardCard[] {
  return Object.entries(names).map(([name, count]) => ({ name, count }));
}

function ruleFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) files.push(...ruleFiles(full));
    else if (name.endsWith(".json") && name !== "card_colors.json" && name !== "metas.json" && !name.startsWith("color_")) {
      files.push(full);
    }
  }
  return files;
}

test("condition types match case-insensitively and every rule file uses a known type", () => {
  assert.equal(knownConditionType("OneOrMoreInMainboard"), true);
  assert.equal(knownConditionType("OneorMoreInMainboard"), true);
  assert.equal(knownConditionType("ExactlyThreeInMainboard"), false);
  assert.equal(
    conditionMatches("OneorMoreInMainboard", ["Haliya, Guided by Light", "Abandoned Air Temple"], ["Abandoned Air Temple"]),
    true,
  );
  assert.equal(conditionMatches("OneorMoreInMainboard", ["Haliya, Guided by Light"], []), false);

  const unknown: string[] = [];
  for (const file of [
    ...ruleFiles(path.join("data", "mtgoformatdata", "Formats")),
    ...ruleFiles(path.join("data", "rule-overrides")),
  ]) {
    const parsed = parseLenientJson(fs.readFileSync(file, "utf8"));
    for (const type of unknownConditionTypes(parsed)) unknown.push(`${file}: ${type}`);
  }
  assert.deepEqual(unknown, []);
});

test("Standard rules name Worlds constructed decks and the Momo shells", () => {
  const mission = classify(
    "Standard",
    cards({
      "Steam Vents": 4,
      Island: 8,
      "Anthropological Mission": 4,
      Flashback: 4,
      "Ral, Crackling Wit": 4,
      "Sleight of Hand": 4,
      Opt: 4,
      "Spirebluff Canal": 4,
      "Into the Flood Maw": 4,
      "Torch the Tower": 4,
      "Spell Pierce": 4,
      "Spell Snare": 4,
      "Burst Lightning": 4,
      "Riverpyre Verge": 4,
      "Stormcarved Coast": 4,
    }),
    [],
  );
  assert.equal(mission.archetype, "Izzet Mission");

  const pixie = classify(
    "Standard",
    cards({
      "Sacred Foundry": 4,
      Plains: 4,
      Mountain: 4,
      "Nurturing Pixie": 4,
      "The Naked Time": 4,
      "Momo, Friendly Flier": 4,
      "Sage of the Skies": 4,
      "Starfield Shepherd": 4,
      "Abandoned Air Temple": 2,
      "Torch the Tower": 4,
      "Seam Rip": 4,
      "Inspiring Vantage": 4,
      "Sunbillow Verge": 4,
      "Starting Town": 4,
      "Guiding Hydra": 2,
      "Nova Hellkite": 4,
    }),
    [],
  );
  assert.equal(pixie.archetype, "Boros Momo");

  const momo = classify(
    "Standard",
    cards({
      "Hallowed Fountain": 4,
      Plains: 8,
      Island: 8,
      "Momo, Friendly Flier": 4,
      "Haliya, Guided by Light": 4,
      "Floodfarm Verge": 4,
      "Seam Rip": 4,
      "No More Lies": 4,
      "Get Lost": 4,
      "Rest in Peace": 4,
      "Day of Judgment": 4,
      "Consult the Star Charts": 4,
      "Three Steps Ahead": 4,
    }),
    [],
  );
  assert.equal(momo.archetype, "Azorius Momo");

  // The common shell has no Haliya and no Abandoned Air Temple.
  const shell = classify(
    "Standard",
    cards({
      "Hallowed Fountain": 4,
      Plains: 6,
      Island: 6,
      "Momo, Friendly Flier": 4,
      "Starfield Shepherd": 4,
      "Sage of the Skies": 4,
      "Quantum Riddler": 4,
      Daydream: 4,
      "Seam Rip": 4,
      "No More Lies": 4,
      "Get Lost": 2,
    }),
    [],
  );
  assert.equal(shell.archetype, "Azorius Momo");

  const riddlerOnly = classify(
    "Standard",
    cards({
      "Hallowed Fountain": 4,
      Plains: 8,
      Island: 8,
      "Momo, Friendly Flier": 4,
      "Quantum Riddler": 4,
      "No More Lies": 4,
    }),
    [],
  );
  assert.equal(riddlerOnly.archetype, "Azorius Momo");

  const control = classify(
    "Standard",
    cards({
      "Hallowed Fountain": 4,
      Plains: 6,
      Island: 8,
      "Get Lost": 4,
      "Day of Judgment": 4,
      "Consult the Star Charts": 4,
      "No More Lies": 4,
      "Three Steps Ahead": 4,
      "Stock Up": 4,
      "Beza, the Bounding Spring": 3,
    }),
    [],
  );
  assert.equal(control.archetype, "Azorius Control");

  const borosMomo = classify(
    "Standard",
    cards({
      "Sacred Foundry": 4,
      Plains: 6,
      Mountain: 6,
      "Momo, Friendly Flier": 4,
      "Sage of the Skies": 4,
      "Starfield Shepherd": 4,
      "Torch the Tower": 4,
      "Seam Rip": 4,
    }),
    [],
  );
  assert.equal(borosMomo.archetype, "Boros Momo");

  const michelangelo = classify(
    "Standard",
    cards({
      "Temple Garden": 4,
      Forest: 10,
      Plains: 4,
      "Michelangelo, Weirdness to 11": 4,
      Ouroboroid: 4,
      "Llanowar Elves": 4,
      "Gene Pollinator": 4,
      "Bejeweled Warg": 4,
      "Brightglass Gearhulk": 4,
      "Guiding Hydra": 4,
      "Surrak, Elusive Hunter": 4,
      "Pawpatch Recruit": 4,
      "Practiced Offense": 4,
      "Hushwood Verge": 2,
    }),
    [],
  );
  assert.equal(michelangelo.archetype, "Selesnya Aggro");

  const sacrifice = classify(
    "Standard",
    cards({
      "Blood Crypt": 4,
      "Stomping Ground": 4,
      "Overgrown Tomb": 4,
      "Obsessive Pursuit": 4,
      "Umbral Collar Zealot": 4,
      "Greedy Freebooter": 4,
      "Lively Dirge": 4,
      "Torch the Tower": 4,
      "Blooming Marsh": 4,
      "Starting Town": 4,
      "Gene Pollinator": 4,
      "The Sackville-Bagginses": 4,
      "Biotech Specialist": 4,
      Forest: 4,
      Swamp: 2,
      Mountain: 2,
    }),
    [],
  );
  assert.equal(sacrifice.archetype, "Jund Sacrifice");
});

const SHELL = ["Seasoned Cryomancer", "Superior Spider-Man", "Overlord of the Balemurk", "Uldaros Theorix"];
const ARIANNE = JSON.parse(
  fs.readFileSync(path.join("tests", "fixtures", "arianne-showcase.json"), "utf8"),
) as { mainboard: BoardCard[]; sideboard: BoardCard[] };
const DIMIR_CONTROL = JSON.parse(
  fs.readFileSync(path.join("tests", "fixtures", "malpy-dimir-control.json"), "utf8"),
) as { mainboard: BoardCard[]; sideboard: BoardCard[] };
// The 2026-11-21 league lists aged out of the published tournament file.
// These are the stored main decks and sideboards from that event.
const SORDYRRUM = {
  mainboard: [
    { count: 1, name: "Island" },
    { count: 4, name: "Swamp" },
    { count: 4, name: "Watery Grave" },
    { count: 2, name: "Cavern of Souls" },
    { count: 3, name: "Duress" },
    { count: 4, name: "Shipwreck Marsh" },
    { count: 3, name: "Bitter Triumph" },
    { count: 4, name: "Restless Reef" },
    { count: 1, name: "Deadly Cover-Up" },
    { count: 2, name: "Undercity Sewers" },
    { count: 3, name: "Overlord of the Balemurk" },
    { count: 4, name: "Gloomlake Verge" },
    { count: 2, name: "Winternight Stories" },
    { count: 4, name: "Kavaero, Mind-Bitten" },
    { count: 3, name: "Requiting Hex" },
    { count: 4, name: "Deceit" },
    { count: 1, name: "Emeritus of Ideation" },
    { count: 2, name: "The Theorist, Jace Beleren" },
    { count: 2, name: "Theorix Charm" },
    { count: 4, name: "Seasoned Cryomancer" },
    { count: 3, name: "Uldaros Theorix" },
  ],
  sideboard: [
    { count: 1, name: "Duress" },
    { count: 1, name: "Disdainful Stroke" },
    { count: 2, name: "Deadly Cover-Up" },
    { count: 1, name: "Ghost Vacuum" },
    { count: 2, name: "Doomsday Excruciator" },
    { count: 2, name: "Strategic Betrayal" },
    { count: 1, name: "Requiting Hex" },
    { count: 1, name: "Emeritus of Ideation" },
    { count: 1, name: "M.O.D.O.K." },
    { count: 2, name: "Georgiou, Terran Emperor" },
    { count: 1, name: "Armus, Skin of Evil" },
  ],
};
const KRITIK = {
  mainboard: [
    { count: 3, name: "Uldaros Theorix" },
    { count: 4, name: "Ashling, Rekindled" },
    { count: 2, name: "Bitter Triumph" },
    { count: 4, name: "Blazemire Verge" },
    { count: 4, name: "Blood Crypt" },
    { count: 4, name: "Deceit" },
    { count: 1, name: "Emeritus of Ideation" },
    { count: 3, name: "Gloomlake Verge" },
    { count: 1, name: "Duress" },
    { count: 2, name: "Multiversal Passage" },
    { count: 2, name: "Overlord of the Balemurk" },
    { count: 1, name: "Raucous Theater" },
    { count: 3, name: "Requiting Hex" },
    { count: 3, name: "The Theorist, Jace Beleren" },
    { count: 1, name: "Riverpyre Verge" },
    { count: 2, name: "Seasoned Cryomancer" },
    { count: 2, name: "Steam Vents" },
    { count: 4, name: "Superior Spider-Man" },
    { count: 1, name: "Undercity Sewers" },
    { count: 4, name: "Watery Grave" },
    { count: 2, name: "Winternight Stories" },
    { count: 1, name: "Cavern of Souls" },
    { count: 1, name: "Island" },
    { count: 1, name: "Swamp" },
    { count: 3, name: "Q, Stacking the Deck" },
    { count: 1, name: "Vraska's Final Mercy" },
  ],
  sideboard: [
    { count: 2, name: "Negate" },
    { count: 1, name: "Deadly Cover-Up" },
    { count: 2, name: "Duress" },
    { count: 1, name: "M.O.D.O.K." },
    { count: 1, name: "Day of Black Sun" },
    { count: 1, name: "Null Summoner" },
    { count: 2, name: "Spell Snare" },
    { count: 3, name: "Strategic Betrayal" },
    { count: 1, name: "Requiting Hex" },
    { count: 1, name: "Cavern of Souls" },
  ],
};

interface StoredList {
  player: string;
  rank: number | null;
  mainboard: BoardCard[];
  sideboard: BoardCard[];
  where: string;
}

function cardNames(board: BoardCard[]): Set<string> {
  return new Set(board.map((card) => card.name));
}

function copies(board: BoardCard[], name: string): number {
  return board.filter((card) => card.name === name).reduce((sum, card) => sum + card.count, 0);
}

function shellCount(board: BoardCard[]): number {
  const names = cardNames(board);
  return SHELL.filter((name) => names.has(name)).length;
}

function readMtgoSamples(): StoredList[] {
  const data = JSON.parse(fs.readFileSync(path.join("data", "published", "magic", "standard", "lists", "mtgo.json"), "utf8")) as {
    lists: Record<string, { player: string; rank: number | null; mainboard?: BoardCard[]; sideboard?: BoardCard[]; anchorUri?: string }[]>;
  };
  const lists: StoredList[] = [];
  for (const [archetype, rows] of Object.entries(data.lists)) {
    for (const row of rows) {
      lists.push({
        player: row.player,
        rank: row.rank,
        mainboard: row.mainboard ?? [],
        sideboard: row.sideboard ?? [],
        where: `${archetype} ${row.anchorUri ?? ""}`.trim(),
      });
    }
  }
  return lists;
}

test("Arianne's 11/21 Standard Showcase top 8 list is Dimir Reanimator", () => {
  assert.equal(cardNames(ARIANNE.mainboard).has("Deceit"), true);
  assert.ok(shellCount(ARIANNE.mainboard) >= 2);
  assert.equal(copies(ARIANNE.mainboard, "Doomsday Excruciator"), 0);
  assert.equal(classify("Standard", ARIANNE.mainboard, ARIANNE.sideboard).archetype, "Dimir Reanimator");
});

test("Sordyrrum's 11/21 Standard league list with Excruciator in the side is Dimir Reanimator", () => {
  assert.equal(copies(SORDYRRUM.sideboard, "Doomsday Excruciator"), 2);
  assert.equal(copies(SORDYRRUM.mainboard, "Doomsday Excruciator"), 0);
  assert.equal(cardNames(SORDYRRUM.mainboard).has("Deceit"), true);
  assert.ok(shellCount(SORDYRRUM.mainboard) >= 2);
  assert.equal(classify("Standard", SORDYRRUM.mainboard, SORDYRRUM.sideboard).archetype, "Dimir Reanimator");
});

test("Kritik's 11/21 Standard league list is Grixis Reanimator", () => {
  assert.equal(cardNames(KRITIK.mainboard).has("Deceit"), true);
  assert.ok(shellCount(KRITIK.mainboard) >= 2);
  assert.equal(classify("Standard", KRITIK.mainboard, KRITIK.sideboard).archetype, "Grixis Reanimator");
});

test("a stored Dimir Deceit list with Doomsday Excruciator in the main stays Dimir Excruciator", () => {
  const decks = readMtgoSamples().filter((row) => copies(row.mainboard, "Doomsday Excruciator") > 0 && cardNames(row.mainboard).has("Deceit"));
  const dimir = decks.filter((row) => classify("Standard", row.mainboard, row.sideboard).colorName === "Dimir");
  assert.ok(dimir.length > 0);
  for (const deck of dimir) {
    assert.equal(classify("Standard", deck.mainboard, deck.sideboard).archetype, "Dimir Excruciator", deck.where);
  }
});

test("a Dimir list with Consult, Countersculpt, and Three Steps Ahead stays Dimir Control", () => {
  const wanted = ["Consult the Star Charts", "Countersculpt", "Three Steps Ahead"];
  const names = cardNames(DIMIR_CONTROL.mainboard);
  assert.ok(wanted.every((card) => names.has(card)));
  assert.equal(names.has("Deceit"), false);
  const got = classify("Standard", DIMIR_CONTROL.mainboard, DIMIR_CONTROL.sideboard);
  assert.equal(got.colorName, "Dimir");
  assert.equal(got.archetype, "Dimir Control");
});

test("Deceit without the reanimator shell is not Reanimator", () => {
  const deck = readMtgoSamples().find(
    (row) => row.player === "-yursus-" && cardNames(row.mainboard).has("Deceit") && shellCount(row.mainboard) < 2,
  );
  assert.ok(deck, "stored -yursus- Deceit list");
  const archetype = classify("Standard", deck.mainboard, deck.sideboard).archetype;
  assert.equal(archetype === "Reanimator" || archetype.endsWith(" Reanimator"), false, archetype);
});

interface StoredFinish {
  player: string;
  mainboard?: BoardCard[];
  sideboard?: BoardCard[];
}

function storedFinish(file: string, player: string): StoredFinish {
  const event = JSON.parse(fs.readFileSync(file, "utf8")) as { finishes: StoredFinish[] };
  const row = event.finishes.find((finish) => finish.player === player);
  assert.ok(row?.mainboard, `${player} in ${path.basename(file)}`);
  return row;
}

test("recent Challenge lists follow the Dimir Control, Izzet Mission, and 4c Sacrifice shells", () => {
  const challenge16 = path.join(
    "data",
    "published",
    "magic",
    "standard",
    "tournaments",
    "mtgo-com-standard-challenge-16-2026-12-0312860508.json",
  );
  const challenge16Later = path.join(
    "data",
    "published",
    "magic",
    "standard",
    "tournaments",
    "mtgo-com-standard-challenge-16-2026-12-0312860510.json",
  );
  const challenge32Morning = path.join(
    "data",
    "published",
    "magic",
    "standard",
    "tournaments",
    "mtgo-com-standard-challenge-32-2026-12-0412860518.json",
  );
  const challenge32Evening = path.join(
    "data",
    "published",
    "magic",
    "standard",
    "tournaments",
    "mtgo-com-standard-challenge-32-2026-12-0412860523.json",
  );

  const arianne = storedFinish(challenge32Morning, "Arianne");
  assert.equal(cardNames(arianne.mainboard ?? []).has("Deceit"), true);
  assert.equal(cardNames(arianne.mainboard ?? []).has("Three Steps Ahead"), true);
  assert.equal(cardNames(arianne.mainboard ?? []).has("Overlord of the Balemurk"), false);
  assert.equal(classify("Standard", arianne.mainboard ?? [], arianne.sideboard ?? []).archetype, "Dimir Control");

  const vitor = storedFinish(challenge32Evening, "VitorCarvalho01");
  assert.equal(classify("Standard", vitor.mainboard ?? [], vitor.sideboard ?? []).archetype, "Dimir Control");

  const digdude = storedFinish(challenge32Evening, "digdude13");
  assert.equal(cardNames(digdude.mainboard ?? []).has("Overlord of the Balemurk"), true);
  assert.equal(cardNames(digdude.mainboard ?? []).has("Three Steps Ahead"), false);
  assert.equal(classify("Standard", digdude.mainboard ?? [], digdude.sideboard ?? []).archetype, "Dimir Reanimator");

  const banana = storedFinish(challenge16, "bananadisaster");
  assert.equal(cardNames([...(banana.mainboard ?? []), ...(banana.sideboard ?? [])]).has("Storm, Windrider"), true);
  assert.equal(classify("Standard", banana.mainboard ?? [], banana.sideboard ?? []).archetype, "4c Sacrifice");

  const morris = storedFinish(challenge16Later, "morris");
  assert.equal(classify("Standard", morris.mainboard ?? [], morris.sideboard ?? []).archetype, "4c Sacrifice");
  const nick = storedFinish(challenge16Later, "NickBolas90");
  assert.equal(classify("Standard", nick.mainboard ?? [], nick.sideboard ?? []).archetype, "4c Sacrifice");

  const duan = storedFinish(challenge16Later, "duanceyao");
  assert.equal(cardNames([...(duan.mainboard ?? []), ...(duan.sideboard ?? [])]).has("Storm, Windrider"), false);
  assert.equal(classify("Standard", duan.mainboard ?? [], duan.sideboard ?? []).archetype, "Jund Sacrifice");
  const spock = storedFinish(challenge32Morning, "SpockVidaLoka");
  assert.equal(classify("Standard", spock.mainboard ?? [], spock.sideboard ?? []).archetype, "Jund Sacrifice");

  // Khan plus the sacrifice shell is the unlabeled four-color list, not the Storm splash.
  const cake = storedFinish(challenge16, "Cake363");
  assert.equal(cardNames([...(cake.mainboard ?? []), ...(cake.sideboard ?? [])]).has("Khan, Vengeful Heart"), true);
  assert.equal(cardNames([...(cake.mainboard ?? []), ...(cake.sideboard ?? [])]).has("Storm, Windrider"), true);
  assert.equal(classify("Standard", cake.mainboard ?? [], cake.sideboard ?? []).archetype, "Jund Sacrifice");

  const spell = storedFinish(challenge16Later, "mw_94gA");
  assert.equal(classify("Standard", spell.mainboard ?? [], spell.sideboard ?? []).archetype, "Izzet Spellementals");

  const boards = new FactStore(process.cwd()).readBoards("mtgo.com:standard-challenge-32-2026-11-2012858930");
  const jtl = boards?.jtl005;
  assert.ok(jtl, "stored jtl005 list");
  const jtlNames = cardNames([...jtl.mainboard, ...jtl.sideboard]);
  assert.equal(jtlNames.has("Anthropological Mission"), true);
  assert.equal(jtlNames.has("Flashback"), true);
  assert.equal(jtlNames.has("Quantum Riddler"), true);
  assert.equal(classify("Standard", jtl.mainboard, jtl.sideboard).archetype, "Izzet Mission");
});
