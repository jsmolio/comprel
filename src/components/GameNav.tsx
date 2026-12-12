"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function GameNav() {
  const path = usePathname();
  return (
    <nav className="game-nav" aria-label="Games">
      {(["Magic", "Riftbound"] as const).map((name) => {
        const game = name.toLowerCase();
        return (
          <Link key={game} href={`/${game}`} aria-current={path.split("/")[1] === game ? "location" : undefined}>
            <span className={`game-symbol ${game}`} aria-hidden />
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
