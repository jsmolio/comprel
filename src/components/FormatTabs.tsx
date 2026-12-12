import Link from "next/link";
import { FORMATS } from "@/lib/types";
import { pageQuery } from "@/lib/ui";

export function FormatTabs({ active, windowDays, source }: { active?: string; windowDays: number; source: string }) {
  return (
    <nav className="filter-tabs" aria-label="Format">
      {FORMATS.map((f) => {
        const slug = f.toLowerCase();
        const on = active?.toLowerCase() === slug;
        return (
          <Link
            key={f}
            href={`/magic/${slug}${pageQuery(windowDays, source)}`}
            aria-current={on ? "true" : undefined}
          >
            {f}
          </Link>
        );
      })}
    </nav>
  );
}
