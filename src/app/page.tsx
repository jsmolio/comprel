import Image from "next/image";
import Link from "next/link";
import styles from "./home.module.css";

export default function ChooseGame() {
  return (
    <div className={styles.home}>
      <div className={styles.intro}>
        <p className={styles.eyebrow}>Competitive TCG analytics</p>
        <h1>Choose your <span>game</span></h1>
        <p className={styles.subtitle}>
          Tournament decklists, meta&nbsp;share, and matchup win&nbsp;rates.
        </p>
      </div>
      <section aria-label="Games" className={styles.games}>
        <GameCard game="magic" art="chandra" publisher="Wizards of the Coast" title="Magic: The Gathering">
          Six formats across paper and MTGO.
        </GameCard>
        <GameCard game="riftbound" art="ahri" publisher="Riot Games" title="Riftbound">
          Constructed results by legend and set era.
        </GameCard>
      </section>
    </div>
  );
}

function GameCard({ game, art, publisher, title, children }: {
  game: "magic" | "riftbound";
  art: string;
  publisher: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={`/${game}`} className={`${styles.card} ${styles[game]}`}>
      <div className={styles.art}>
        <Image src={`/art/${art}.jpg`} fill alt="" unoptimized preload />
      </div>
      <div className={styles.copy}>
        <div className={styles.publisher}>
          <span className={`game-symbol ${game}`} aria-hidden />
          {publisher}
        </div>
        <h2>{title}</h2>
        <p>{children}</p>
        <span className={styles.action}>
          View metagame
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12h17m-7-7 7 7-7 7" />
          </svg>
        </span>
      </div>
    </Link>
  );
}
