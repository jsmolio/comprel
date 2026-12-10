import assert from "node:assert/strict";
import test from "node:test";
import { classify } from "../src/lib/archetype/classify";
import { FactStore } from "../src/lib/facts/store";
import type { BoardCard } from "../src/lib/types";
import type { PlayerBoard } from "../src/lib/facts/types";

function copies(cards: BoardCard[] | undefined, name: string): number {
  return (cards ?? []).filter((card) => card.name === name).reduce((sum, card) => sum + card.count, 0);
}

function has(cards: BoardCard[] | undefined, name: string): boolean {
  return (cards ?? []).some((card) => card.name === name);
}

function stored(id: string, player: string): PlayerBoard {
  const board = new FactStore(process.cwd()).readBoards(id)?.[player];
  assert.ok(board?.mainboard?.length, `${player} list in ${id}`);
  return board;
}

const MR_TREECAT = [
  "mtgo.com:standard-challenge-32-2026-12-0712860553",
  "mtgo.com:standard-challenge-32-2026-12-0812860562",
  "mtgo.com:standard-challenge-16-2026-12-0912860566",
] as const;

test("MrTreeCat and bugzbugs Leyline shells with only Callous Sell-Sword are Gruul Leyline Aggro", () => {
  const lists = [
    ...MR_TREECAT.map((id) => stored(id, "MrTreeCat")),
    stored("mtgo.com:standard-challenge-32-2026-12-0412860523", "bugzbugs"),
    stored("mtgo.com:standard-challenge-16-2026-12-0512860538", "MrTreeCat"),
  ];
  for (const list of lists) {
    assert.equal(copies(list.mainboard, "Leyline of Resonance"), 4);
    assert.ok(copies(list.mainboard, "Slickshot Show-Off") >= 4);
    assert.ok(copies(list.mainboard, "Callous Sell-Sword") >= 3);
    assert.equal(has(list.mainboard, "Stomping Ground"), true);
    assert.equal(has(list.mainboard, "Thornspire Verge"), true);
    assert.equal(has(list.mainboard, "Blood Crypt"), false);
    assert.equal(has(list.mainboard, "Duress"), false);
    assert.equal(classify("Standard", list.mainboard, list.sideboard).archetype, "Gruul Leyline Aggro");
  }
  // bugzbugs keeps Emberheart Challenger; MrTreeCat's Challenge lists do not.
  assert.ok(copies(lists[0].mainboard, "Emberheart Challenger") === 0);
  assert.ok(copies(lists[3].mainboard, "Emberheart Challenger") >= 4);
});

test("stored Jund lists with real black stay Jund Aggro", () => {
  const humbaba = stored(
    "melee.gg:magic-spotlight-fracture-scg-con-hartford-saturday-900-am-standard-440878-2026-10-24",
    "Humbaba",
  );
  assert.equal(copies(humbaba.mainboard, "Leyline of Resonance"), 0);
  assert.equal(copies(humbaba.mainboard, "Callous Sell-Sword"), 0);
  for (const card of ["Duress", "Dead Weight", "Desolation Prowler", "Nighthowl Pursuer", "Swamp", "Blood Crypt"]) {
    assert.ok(copies(humbaba.mainboard, card) > 0, card);
  }
  assert.equal(classify("Standard", humbaba.mainboard, humbaba.sideboard).archetype, "Jund Aggro");

  const ericwang = stored("melee.gg:magic-spotlight-fracture-standard-457663-2026-10-31", "Ericwang");
  assert.equal(copies(ericwang.mainboard, "Leyline of Resonance"), 0);
  assert.equal(copies(ericwang.mainboard, "Callous Sell-Sword"), 4);
  assert.equal(copies(ericwang.mainboard, "Blood Crypt"), 4);
  assert.equal(classify("Standard", ericwang.mainboard, ericwang.sideboard).archetype, "Jund Aggro");
});

test("MrTreeCat's shell without Leyline of Resonance is Gruul Aggro", () => {
  const list = stored("mtgo.com:standard-challenge-16-2026-12-0912860566", "MrTreeCat");
  const main = list.mainboard.filter((card) => card.name !== "Leyline of Resonance");
  assert.equal(copies(main, "Leyline of Resonance"), 0);
  assert.ok(copies(main, "Callous Sell-Sword") >= 3);
  assert.equal(has(main, "Slickshot Show-Off"), true);
  assert.equal(classify("Standard", main, list.sideboard).archetype, "Gruul Aggro");
});

test("a Gruul aggro list without the Leyline shell stays Gruul Aggro", () => {
  const shea = stored("melee.gg:nrg-series-magic-25k-standard-trial-477106-2026-11-22", "Shea Strausman");
  assert.equal(copies(shea.mainboard, "Leyline of Resonance"), 0);
  assert.equal(copies(shea.mainboard, "Slickshot Show-Off"), 0);
  assert.equal(copies(shea.mainboard, "Callous Sell-Sword"), 0);
  assert.equal(classify("Standard", shea.mainboard, shea.sideboard).archetype, "Gruul Aggro");
});

test("Izzet Leyline Aggro and Standard Temur Prowess stay on their names", () => {
  const izzet = stored("melee.gg:world-championship-32-in-atlanta-usa-standard-471980-2026-11-13", "Cyprien Tron");
  assert.equal(copies(izzet.mainboard, "Leyline of Resonance"), 4);
  assert.equal(has(izzet.mainboard, "Elusive Otter"), true);
  assert.equal(has(izzet.mainboard, "Callous Sell-Sword"), false);
  assert.equal(has(izzet.mainboard, "Stomping Ground"), false);
  assert.equal(classify("Standard", izzet.mainboard, izzet.sideboard).archetype, "Izzet Leyline Aggro");

  const otterLeyline = stored("mtgo.com:standard-challenge-32-2026-11-1312858100", "bugzbugs");
  assert.equal(classify("Standard", otterLeyline.mainboard, otterLeyline.sideboard).archetype, "Izzet Leyline Aggro");

  const prowess = stored("mtgo.com:standard-challenge-16-2026-12-0912860566", "Grogore");
  assert.equal(classify("Standard", prowess.mainboard, prowess.sideboard).archetype, "Temur Prowess");

  const splash = stored("melee.gg:magic-spotlight-fracture-standard-457663-2026-10-31", "jiadi");
  assert.equal(copies(splash.mainboard, "Leyline of Resonance"), 1);
  assert.equal(has(splash.mainboard, "Elusive Otter"), true);
  assert.equal(classify("Standard", splash.mainboard, splash.sideboard).archetype, "Temur Prowess");
});

test("Molten-Core Maestro control lists are Izzet Maestro and other Izzet Control stays", () => {
  const maestros = [
    stored("mtgo.com:standard-challenge-32-2026-12-0712860553", "jbl2311"),
    stored("mtgo.com:standard-challenge-16-2026-12-0612860546", "Perssonas"),
    stored("mtgo.com:standard-league-2026-12-0811361", "bayjen_"),
  ];
  for (const list of maestros) {
    assert.equal(copies(list.mainboard, "Molten-Core Maestro"), 4);
    assert.ok(copies(list.mainboard, "Ashling's Command") >= 1);
    assert.ok(copies(list.mainboard, "Tablet of Discovery") >= 1);
    assert.equal(has(list.mainboard, "Boomerang Basics"), false);
    assert.equal(has(list.mainboard, "Three Steps Ahead") || copies(list.mainboard, "Stock Up") > 0, true);
    assert.equal(classify("Standard", list.mainboard, list.sideboard).archetype, "Izzet Maestro");
  }
  // Perssonas does not play Three Steps Ahead. The split is the Maestro package.
  assert.equal(copies(maestros[1].mainboard, "Three Steps Ahead"), 0);
  assert.equal(copies(maestros[1].mainboard, "Stock Up"), 4);

  const control = stored("mtgo.com:standard-challenge-32-2026-11-1612858130", "auzzie51");
  assert.equal(has(control.mainboard, "Molten-Core Maestro"), false);
  assert.equal(has(control.mainboard, "Consult the Star Charts"), true);
  assert.equal(classify("Standard", control.mainboard, control.sideboard).archetype, "Izzet Control");

  const midrange = stored(
    "melee.gg:lcq-standard-scg-con-washington-dc-friday-1000-am-421339-2026-05-29",
    "Drew Weissmann",
  );
  assert.equal(has(midrange.mainboard, "Molten-Core Maestro"), true);
  assert.equal(has(midrange.mainboard, "Boomerang Basics"), true);
  assert.equal(has(midrange.mainboard, "Stormchaser's Talent"), true);
  assert.equal(classify("Standard", midrange.mainboard, midrange.sideboard).archetype, "Izzet Midrange");
});

test("every stored 4x Leyline red-green shell is Gruul Leyline Aggro and Maestro lists stay distinct", () => {
  const store = new FactStore(process.cwd());
  let leyline = 0;
  let maestro = 0;
  let plainGruul = 0;
  for (const event of store.allEvents()) {
    if (event.format !== "Standard") continue;
    const boards = store.readBoards(event.id);
    if (!boards) continue;
    for (const board of Object.values(boards)) {
      if (!board.mainboard?.length) continue;
      const got = classify("Standard", board.mainboard, board.sideboard).archetype;
      const ley = copies(board.mainboard, "Leyline of Resonance");
      const shell =
        ley >= 1 &&
        has(board.mainboard, "Slickshot Show-Off") &&
        has(board.mainboard, "Stomping Ground") &&
        has(board.mainboard, "Thornspire Verge") &&
        !has(board.mainboard, "Elusive Otter") &&
        !has(board.mainboard, "Sacred Foundry") &&
        !has(board.mainboard, "Voice of Victory") &&
        !has(board.mainboard, "Blood Crypt") &&
        !has(board.mainboard, "Swamp");
      if (shell) {
        assert.equal(ley, 4, `${event.id} Leyline copies`);
        assert.equal(got, "Gruul Leyline Aggro", event.id);
        leyline++;
      }
      if (got === "Gruul Leyline Aggro") {
        assert.equal(ley, 4);
        assert.equal(has(board.mainboard, "Slickshot Show-Off"), true);
      }
      if (
        has(board.mainboard, "Molten-Core Maestro") &&
        has(board.mainboard, "Ashling's Command") &&
        has(board.mainboard, "Tablet of Discovery") &&
        !has(board.mainboard, "Boomerang Basics") &&
        !has(board.mainboard, "Stormchaser's Talent")
      ) {
        assert.equal(got, "Izzet Maestro", event.id);
        maestro++;
      }
      if (got === "Izzet Maestro") {
        assert.equal(has(board.mainboard, "Molten-Core Maestro"), true);
        assert.equal(has(board.mainboard, "Boomerang Basics"), false);
      }
      if (got === "Gruul Aggro" && !has(board.mainboard, "Leyline of Resonance")) plainGruul++;
    }
  }
  assert.ok(leyline >= 25, `leyline shells ${leyline}`);
  assert.ok(maestro >= 15, `maestro lists ${maestro}`);
  assert.ok(plainGruul >= 1, "a non-Leyline Gruul Aggro list");
});
