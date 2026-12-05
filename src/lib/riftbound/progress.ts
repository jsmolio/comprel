/** Counters for one Riftbound ingest pass. Already-stored events are not ingested. */
export interface IngestCounts {
  newlyIngested: number;
  alreadyStored: number;
  /** Soft skips remembered from an earlier run and not fetched again. */
  negativeSkipped: number;
  skips: { date: string; name: string; reason: string }[];
}

const SOFT_SKIP_REASONS = ["not constructed", "field too small", "too few legends", "no standings", "no rounds"] as const;

export function emptyIngestCounts(): IngestCounts {
  return { newlyIngested: 0, alreadyStored: 0, negativeSkipped: 0, skips: [] };
}

export function isSoftSkip(reason: string): boolean {
  return (SOFT_SKIP_REASONS as readonly string[]).includes(reason);
}

export function recordAlreadyStored(counts: IngestCounts): void {
  counts.alreadyStored += 1;
}

export function recordIngested(counts: IngestCounts): void {
  counts.newlyIngested += 1;
}

export function recordNegativeSkip(counts: IngestCounts): void {
  counts.negativeSkipped += 1;
}

export function recordSkip(
  counts: IngestCounts,
  event: { startDatetime: string | null; name: string },
  reason: string,
): void {
  const date = event.startDatetime?.slice(0, 10) || "undated";
  counts.skips.push({ date, name: event.name, reason });
}

export function ingestCountLine(counts: IngestCounts): string {
  const base = `${counts.newlyIngested} new, ${counts.alreadyStored} already stored`;
  if (counts.negativeSkipped <= 0) return base;
  return `${base}, ${counts.negativeSkipped} negative-cache skips`;
}

/** Status sentence for the private ingest summary. The site does not show it. */
export function riftboundIngestStatus(input: {
  publish: boolean;
  reason: string;
  boundrift: string;
  negativeSkipped: number;
}): string {
  const head = `${input.publish ? "Publish allowed." : "Publish held."} ${input.reason} BoundRift ${input.boundrift}.`;
  if (input.negativeSkipped <= 0) return head;
  return `${head} ${input.negativeSkipped} negative-cache skips.`;
}

export function skipLine(skip: { date: string; name: string; reason: string }): string {
  return `${skip.date} ${skip.name}: ${skip.reason}`;
}
