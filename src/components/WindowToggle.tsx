import Link from "next/link";
import { WINDOW_CHOICES } from "@/lib/types";
import { pageQuery } from "@/lib/ui";

/** Segmented control linking to the same page with a different rolling window. */
export function WindowToggle({
  basePath,
  windowDays,
  source,
  extra,
}: {
  basePath: string;
  windowDays: number;
  source: string;
  extra?: Record<string, string | undefined>;
}) {
  return (
    <nav className="filter-group" aria-label="Time window">
      {WINDOW_CHOICES.map((w) => {
        const on = w === windowDays;
        return (
          <Link
            key={w}
            href={`${basePath}${pageQuery(w, source, extra)}`}
            aria-current={on ? "true" : undefined}
            title={`Last ${w} days of data`}
          >
            {w}d
          </Link>
        );
      })}
    </nav>
  );
}
