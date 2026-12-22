"use client";

import Link from "next/link";
import type { SiteData } from "@/lib/site-data";
import { longDate } from "./ui";

/** The technical report's sections, in reading order, with the headings they carry there. */
export const TECHNICAL_ORDER: { id: string; title: string }[] = [
  { id: "rule", title: "The rule" },
  { id: "bonds", title: "Duration and rate sensitivity of the three funds" },
  { id: "race", title: "Full-sample results, net of costs" },
  { id: "crises", title: "Stress episodes" },
  { id: "worth", title: "Against simpler alternatives, carry and constant duration" },
  { id: "evidence", title: "Luck or skill: the statistical tests" },
  { id: "history", title: "Out of sample: rebuilt history back to 1962" },
  { id: "honesty", title: "Limitations" },
  { id: "now", title: "Current signal and live record" },
  { id: "lab", title: "Strategy lab" },
  { id: "research", title: "Related literature" },
  { id: "sources", title: "Glossary, data sources and method" },
];

export const TECHNICAL_NUMBERS = Object.fromEntries(TECHNICAL_ORDER.map((s, i) => [s.id, String(i + 1).padStart(2, "0")]));
export const TECHNICAL_TITLES = Object.fromEntries(TECHNICAL_ORDER.map(s => [s.id, s.title]));

/** Opening of the technical report: title, abstract, headline figures and contents. */
export function TechnicalHero({ data }: { data: SiteData }) {
  const { hero, person } = data.copy;
  return (
    <section className="hero tech-hero" id="top">
      <div className="wrap">
        <p className="kicker hero-kicker"><span>Technical report</span><span>U.S. Treasuries, {data.meta.start.slice(0, 4)}–{data.meta.end.slice(0, 4)}</span></p>
        <h1 className="hero-title tech-title">{hero.headline.expert}</h1>
        <div className="hero-deck">
          <div>
            <p className="tech-abstract-label">Abstract</p>
            <p className="hero-sub">{hero.sub.expert}</p>
            <p className="level-note">
              <span className="level-tag">Technical</span>
              The full detail behind <Link href="/">the plain-English story</Link>: exact figures, the rule as formulas, the statistical tests and open tables, without animation.
            </p>
          </div>
          <p className="byline">By <strong>{person.name}</strong><span>{person.degree}, {person.university}</span><span>Data through {longDate(data.meta.end)}</span></p>
        </div>
        <ul className="proof">
          {hero.proof.map(p => (
            <li key={p.label}><span className="stat-label">{p.label}</span><strong>{p.value}</strong><span className="stat-note">{p.context}</span></li>
          ))}
        </ul>
        <nav className="tech-contents" aria-labelledby="contents-title">
          <h2 id="contents-title" className="panel-title">Contents</h2>
          <ol>
            {TECHNICAL_ORDER.map((s, i) => (
              <li key={s.id}><a href={`#${s.id}`}><span className="chapter-n">{String(i + 1).padStart(2, "0")}</span>{s.title}</a></li>
            ))}
            <li><a href="/technical/appendix"><span className="chapter-n">A</span>Appendix: every saved table and chart (research dashboard)</a></li>
          </ol>
          <p className="fine">
            <a href="/research-brief" target="_blank" rel="noopener noreferrer">Printable research brief ↗</a>
            <span className="sep" aria-hidden="true"> · </span>
            <a href={person.repository} target="_blank" rel="noopener noreferrer">Code and tests ↗</a>
          </p>
        </nav>
      </div>
    </section>
  );
}

