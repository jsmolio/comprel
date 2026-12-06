import assert from "node:assert/strict";
import test from "node:test";
import { classify } from "../src/lib/archetype/classify";
import { archetypeSlugRedirects } from "../src/lib/routing";
import type { BoardCard } from "../src/lib/types";

function cards(names: Record<string, number>): BoardCard[] {
  return Object.entries(names).map(([name, count]) => ({ name, count }));
}

function archetype(main: Record<string, number>, side: Record<string, number> = {}): string {
  return classify("Modern", cards(main), cards(side)).archetype;
}

const urza = {
  "Urza's Tower": 4,
  "Urza's Mine": 4,
  "Urza's Power Plant": 4,
  "Expedition Map": 4,
};

test("Tron-land Eldrazi lists are Eldrazi Tron, including lists without Eldrazi Temple", () => {
  assert.equal(
    archetype({
      ...urza,
      "Eldrazi Temple": 4,
      "Ugin's Labyrinth": 4,
      "Thought-Knot Seer": 4,
      "Kozilek's Command": 4,
      "Ugin, Eye of the Storms": 4,
      "Karn, the Great Creator": 3,
      "Devourer of Destiny": 3,
    }),
    "Eldrazi Tron",
  );
  assert.equal(
    archetype({
      ...urza,
      Island: 4,
      "Ugin's Labyrinth": 4,
      "Kozilek's Command": 4,
      "Ugin, Eye of the Storms": 4,
      "Emrakul, the Promised End": 2,
      "Nulldrifter": 3,
      "Force of Negation": 3,
    }),
    "Eldrazi Tron",
  );
});

test("green Karn Tron stays Tron when it only splashes Eldrazi payoffs", () => {
  assert.equal(
    archetype({
      ...urza,
      Forest: 3,
      "Ancient Stirrings": 4,
      "Sylvan Scrying": 3,
      "Karn, the Great Creator": 4,
      "Devourer of Destiny": 3,
      "Sowing Mycospawn": 4,
      "Kozilek's Command": 4,
      "Ugin, Eye of the Storms": 2,
      "Chromatic Star": 4,
    }),
    "Tron",
  );
  assert.equal(
    archetype({
      ...urza,
      Forest: 2,
      "Deep Space 9": 4,
      "Karn, the Great Creator": 4,
      "Ugin, Eye of the Storms": 4,
      "Kozilek's Command": 4,
      "Devourer of Destiny": 4,
      "Ugin's Labyrinth": 4,
    }),
    "Tron",
  );
});

test("non-Tron Eldrazi ramp keeps Goldfish's Eldrazi Ramp and Mono-Green Eldrazi names", () => {
  assert.equal(
    archetype({
      Forest: 6,
      "Eldrazi Temple": 4,
      "Ugin's Labyrinth": 4,
      "Urza's Saga": 4,
      "Basking Broodscale": 4,
      "Sowing Mycospawn": 4,
      "Emrakul, the Promised End": 4,
      "Kozilek's Command": 4,
      "Ancient Stirrings": 4,
      "Malevolent Rumble": 4,
      "Blade of the Bloodchief": 3,
    }),
    "Eldrazi Ramp",
  );
  assert.equal(
    archetype({
      Forest: 6,
      "Eldrazi Temple": 4,
      "Ugin's Labyrinth": 4,
      "Icetill Explorer": 2,
      "Utopia Sprawl": 4,
      "Sowing Mycospawn": 4,
      "Emrakul, the Promised End": 3,
      "Kozilek's Command": 3,
      "Talisman of Resilience": 4,
    }),
    "Eldrazi Ramp",
  );
  assert.equal(
    archetype({
      Forest: 4,
      "Eldrazi Temple": 4,
      "Ugin's Labyrinth": 4,
      "Green Sun's Zenith": 4,
      "Fanatic of Rhonas": 2,
      "Fight Rigging": 2,
      "Emrakul, the Promised End": 4,
      "Kozilek's Command": 4,
      "Sowing Mycospawn": 4,
    }),
    "Mono-Green Eldrazi",
  );
});

test("Azorius Terminus lists are Miracles and the Narset / Day's Undoing shell is Azorius Control", () => {
  assert.equal(
    archetype({
      Island: 4,
      Plains: 4,
      "Hallowed Fountain": 4,
      "Teferi, Time Raveler": 4,
      "Jace, the Mind Sculptor": 2,
      Terminus: 3,
      Brainsurge: 4,
      "Orim's Chant": 3,
      "Prismatic Ending": 3,
    }),
    "Miracles",
  );
  assert.equal(
    archetype({
      Island: 4,
      Plains: 4,
      "Hallowed Fountain": 4,
      "Teferi, Time Raveler": 4,
      Solitude: 4,
      "Day's Undoing": 4,
      "Orim's Chant": 3,
      "Narset, Parter of Veils": 4,
      "Isochron Scepter": 2,
      "Wrath of the Skies": 4,
      "Supreme Verdict": 2,
    }),
    "Azorius Control",
  );
  assert.equal(
    archetype({
      Island: 3,
      Plains: 3,
      "Hallowed Fountain": 4,
      "Teferi, Time Raveler": 3,
      Solitude: 4,
      "Ocelot Pride": 4,
      "Quantum Riddler": 4,
      Ephemerate: 4,
      "Guide of Souls": 4,
      "Wrath of the Skies": 2,
    }),
    "Azorius Unknown",
  );
});

test("existing Modern slug redirects stay in place", () => {
  const redirects = archetypeSlugRedirects();
  assert.equal(
    redirects.find((redirect) => redirect.source === "/magic/modern/broodscale")?.destination,
    "/magic/modern/eldrazi-ramp",
  );
  assert.equal(
    redirects.find((redirect) => redirect.source === "/magic/modern/azorius-control"),
    undefined,
  );
  assert.equal(
    redirects.find((redirect) => redirect.source === "/modern/azorius-control"),
    undefined,
  );
  assert.equal(
    redirects.some((redirect) => redirect.destination === "/magic/modern/miracles"),
    false,
  );
});
