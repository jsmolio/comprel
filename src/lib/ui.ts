// Small presentation helpers shared across components.

/** A neutral midpoint keeps even matchups distinct from wins and losses. */
export function winrateColor(p: number, alpha = 1): string {
  const strength = Math.min(1, Math.abs(p - 0.5) * 5);
  const high = p > 0.5 ? [10, 113, 95] : [155, 47, 79];
  const rgb = [64, 65, 86].map((v, i) => Math.round(v + (high[i] - v) * strength));
  return `rgb(${rgb.join(" ")} / ${alpha})`;
}

export function winrateText(p: number): string {
  return p > 0.5 ? "#5ce5bd" : p < 0.5 ? "#ff8da4" : "inherit";
}

export function pct(p: number, digits = 0): string {
  return `${(p * 100).toFixed(digits)}%`;
}

/**
 * Conversion rate (e.g. Top-8) from a numerator/denominator, or null when the
 * eligible sample is too small to be meaningful (so callers can render "—").
 */
export function conversionRate(top: number | undefined, elig: number | undefined, minSample = 20): number | null {
  if (!elig || elig < minSample) return null;
  return (top ?? 0) / elig;
}

/** Build the page query string that carries the window, source, and any extra filters. */
export function pageQuery(windowDays: number, source: string, extra?: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  params.set("window", String(windowDays));
  params.set("source", source);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Display name for an archetype. The upstream MTGOFormatData rules spell some
 * archetypes in CamelCase ("GoryoReanimator", "AmuletTitan"); split those into
 * words for display. Purely cosmetic — the raw name still drives slugs/lookups.
 */
export function formatArchetype(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2") // word→Word ("DomainZoo" → "Domain Zoo")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2"); // ACRONYM→Word ("UWControl" → "UW Control")
}

export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toISOString().slice(0, 10);
}

/** Coarse "x ago" for a timestamp (used for the data-refresh indicator). */
export function timeAgo(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  const mins = Math.max(0, Math.round((Date.now() - dt.getTime()) / 60000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Coarse card category from a Scryfall type line, for grouping decklists. */
export function cardCategory(typeLine: string | null | undefined): string {
  const t = typeLine ?? "";
  if (/\bLand\b/.test(t)) return "Lands";
  if (/\bCreature\b/.test(t)) return "Creatures";
  if (/\bPlaneswalker\b/.test(t)) return "Planeswalkers";
  if (/\b(Instant|Sorcery)\b/.test(t)) return "Spells";
  if (/\b(Artifact|Enchantment|Battle)\b/.test(t)) return "Artifacts & Enchantments";
  return "Other";
}

export const CATEGORY_ORDER = [
  "Creatures",
  "Planeswalkers",
  "Spells",
  "Artifacts & Enchantments",
  "Lands",
  "Other",
];
