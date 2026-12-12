import Link from "next/link";
import { SOURCE_FILTERS, SOURCE_LABELS } from "@/lib/types";
import { pageQuery } from "@/lib/ui";

/** Segmented control switching the metagame data source. Magic defaults to All / Paper / MTGO. */
export function SourceToggle({
  basePath,
  windowDays,
  source,
  extra,
  filters = SOURCE_FILTERS,
  labels = SOURCE_LABELS as Record<string, string>,
}: {
  basePath: string;
  windowDays: number;
  source: string;
  extra?: Record<string, string | undefined>;
  filters?: readonly string[];
  labels?: Record<string, string>;
}) {
  return (
    <nav className="filter-group" aria-label="Event source">
      {filters.map((s) => {
        const on = s === source;
        return (
          <Link
            key={s}
            href={`${basePath}${pageQuery(windowDays, s, extra)}`}
            aria-current={on ? "true" : undefined}
            title={`${labels[s] ?? s} events`}
          >
            {labels[s] ?? s}
          </Link>
        );
      })}
    </nav>
  );
}
