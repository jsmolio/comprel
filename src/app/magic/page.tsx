import Link from "next/link";
import { summariesFromHome } from "@/lib/queries";
import { ColorPips } from "@/components/ColorPips";
import { MissingSnapshot } from "@/components/MissingSnapshot";
import { TrendBadge } from "@/components/TrendBadge";
import { colorNameToId } from "@/lib/archetype/colors";
import { loadMagicIndex } from "@/lib/published/magic";
import { fmtDate, formatArchetype, pct, timeAgo } from "@/lib/ui";

export default async function Home() {
  const loaded = loadMagicIndex();
  if (!loaded.ok) return <MissingSnapshot reason={loaded.reason} />;
  const summaries = summariesFromHome(loaded.snapshot.home);
  const lastRefresh = loaded.snapshot.publishedAt ? new Date(loaded.snapshot.publishedAt) : null;
  const refreshed = lastRefresh && !Number.isNaN(lastRefresh.getTime()) ? lastRefresh : null;

  return (
    <div className="space-y-6">
      <section className="game-banner magic-banner">
        <h1>Magic: The Gathering</h1>
        <p>Top decks by meta share. Arrows show changes in percentage points.</p>
        {refreshed && (
          <p className="refresh">Tournament data last refreshed {timeAgo(refreshed)} · Updates every ~2 hours</p>
        )}
      </section>

      <section aria-label="Formats" className="grid gap-4 min-[720px]:grid-cols-2 min-[1100px]:grid-cols-3">
        {summaries.map((s) => (
          <Link key={s.format} href={`/magic/${s.format.toLowerCase()}`} className="format-card">
            <div className="flex items-center justify-between">
              <h2>{s.format}</h2>
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 19 19 5M6 5h13v13" />
              </svg>
            </div>
            <p className="mt-1 mb-3 text-xs text-neutral-500">
              {s.decks > 0 ? `${s.decks.toLocaleString("en-US")} decks` : "No data"} · Latest event {fmtDate(s.latest)}
            </p>
            {s.top.length > 0 ? (
              <ul>
                {s.top.map((t) => (
                  <li key={t.archetype}>
                    <span className="min-w-0 flex-1">{formatArchetype(t.archetype)}</span>
                    <ColorPips colorId={colorNameToId(t.colorName)} size={12} />
                    <span className="w-12 text-right font-medium text-neutral-100">{pct(t.metaShare, 1)}</span>
                    <span className="w-11 text-right text-xs">
                      <TrendBadge current={t.metaShare} prev={t.prevShare} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-600">No tournament results yet.</p>
            )}
          </Link>
        ))}
      </section>
    </div>
  );
}
