import type { Metadata } from "next";
import localFont from "next/font/local";
import { GameNav } from "@/components/GameNav";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { BrandMark } from "@/components/BrandMark";
import "./globals.css";

const geist = localFont({ src: "./fonts/geist.woff2", variable: "--font-geist", weight: "100 900" });
const sora = localFont({ src: "./fonts/sora.woff2", variable: "--font-sora", weight: "100 800" });

export const metadata: Metadata = {
  title: "compREL — competitive TCG metagame",
  description: "Metagame share, decklists, and head-to-head win rates for Magic: the Gathering and Riftbound.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geist.variable} ${sora.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="site-header sticky top-0 z-40">
          <div className="container-shell flex items-center justify-between">
            <Link href="/" className="wordmark">
              <BrandMark />
              <span>comp<span className="text-brand">REL</span></span>
            </Link>
            <GameNav />
          </div>
        </header>
        <main className="container-shell flex-1 py-8">{children}</main>
        <footer className="site-footer">
          <div className="container-shell">
            <div className="flex flex-wrap justify-center gap-x-10 gap-y-3">
              <p>
                <strong>Magic</strong>
                <a href="https://github.com/fbettega/MTG_decklistcache" target="_blank" rel="noreferrer">MTG_decklistcache</a>
                <a href="https://github.com/Badaro/MTGOFormatData" target="_blank" rel="noreferrer">MTGOFormatData</a>
                <a href="https://scryfall.com" target="_blank" rel="noreferrer">Scryfall</a>
              </p>
              <p>
                <strong>Riftbound</strong>
                <a href="https://boundrift.com" target="_blank" rel="noreferrer">BoundRift</a>
                <a href="https://openrift.app/developers" target="_blank" rel="noreferrer">OpenRift</a>
              </p>
            </div>
            <p className="mx-auto mt-4 max-w-4xl text-center text-neutral-600">
              compREL is an unofficial fan project. Magic: The Gathering and its artwork are © Wizards of the Coast.
              Riftbound and League of Legends artwork are © Riot Games. compREL isn&apos;t endorsed by Riot Games and
              doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or
              managing Riftbound. Riftbound and Riot Games are trademarks or registered trademarks of Riot Games, Inc.
            </p>
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
