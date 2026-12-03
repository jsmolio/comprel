import { mergeStoredLists, preserveArchetypes } from "./boards";
import { normalizeCacheItem } from "./normalize";
import type { FactStore } from "./store";
import type { Format, RawCacheItem } from "../types";

/**
 * Write one scraped MTGO event the same way scheduled backfill does:
 * classify the fetched lists, keep a previous label when the new list is empty,
 * and do not replace a stored list with an empty scrape.
 */
export function applyScrapedMtgoEvent(args: {
  store: FactStore;
  item: RawCacheItem;
  slug: string;
  format: Format;
  classifierVersion: string;
  allow: Set<Format>;
  draftNumbers?: ReadonlySet<number> | null;
  onDropped?: (ref: string, dropped: number) => void;
}): boolean {
  const inSlug = args.slug.match(/(\d{4})-(\d{2})-(\d{2})/);
  const date = new Date(args.item.Tournament.Date);
  const year = inSlug?.[1] ?? String(date.getUTCFullYear());
  const month = inSlug?.[2] ?? String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = inSlug?.[3] ?? String(date.getUTCDate()).padStart(2, "0");
  const sourcePath = `Tournaments/MTGO/${year}/${month}/${day}/${args.slug}.json`;
  const normalized = normalizeCacheItem(
    "mtgo.com",
    args.slug,
    args.item,
    args.allow,
    args.classifierVersion,
    sourcePath,
    args.format,
    args.draftNumbers,
  );
  if (!normalized) return false;
  args.onDropped?.(`mtgo.com:${args.slug}`, normalized.droppedLists ?? 0);
  const kept = preserveArchetypes(args.store.readEvent(normalized.event.id), normalized);
  args.store.putEvent(kept.event);
  args.store.writeBoards(kept.event.id, mergeStoredLists(args.store.readBoards(kept.event.id), kept.boards));
  return true;
}
