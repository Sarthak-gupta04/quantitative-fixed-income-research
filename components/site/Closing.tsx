"use client";

import { useRef, useState } from "react";
import type { SiteData, Asset } from "@/lib/site-data";
import { Chapter, COLOR, FUND_NAME, INK, Segmented, Txt, longDate, pct, useInView, useMode, useMotion } from "./ui";

const ASSETS: Asset[] = ["SHY", "IEF", "TLT"];

export function Now({ data }: { data: SiteData }) {
  const { current } = data.copy.chapters;
  const L = data.latest;
  const motion = useMotion();
  const [bar, seen] = useInView<HTMLDivElement>(0.6);
  return (
    <Chapter id="now" n="12" title={current.title}>
      <div className="panel now">
        <Txt c={current.text} />
        <div className={`alloc-bar large${seen || !motion ? " in" : ""}`} ref={bar} aria-label="Latest allocation">
          {ASSETS.map(a => L.weights[a] > 0.001 && <span key={a} style={{ flexGrow: L.weights[a], background: COLOR[a], color: INK[a] }}>{L.weights[a] > 0.08 ? `${FUND_NAME[a]} ${pct(L.weights[a], 0)}` : ""}</span>)}
        </div>
        <p className="fine">Next decision: the last trading day of the month after {longDate(L.date)}. Data through {longDate(data.meta.end)}.</p>
      </div>
    </Chapter>
  );
}

type Stance = "all" | "supports" | "challenges" | "related" | "method";
const STANCE_LABEL: Record<Exclude<Stance, "all">, string> = { supports: "Supports", challenges: "Challenges", related: "Related", method: "Method used" };

export function Research({ data }: { data: SiteData }) {
  const { research } = data.copy;
  const [stance, setStance] = useState<Stance>("all");
  const papers = research.papers.filter(p => stance === "all" || p.stance === stance);
  return (
    <Chapter id="research" n="13" title={research.title}>
      <Txt c={research.intro} className="lede" />
      <Segmented label="Filter papers" value={stance} onChange={setStance}
        options={[{ value: "all", label: "All" }, ...(Object.keys(STANCE_LABEL) as Exclude<Stance, "all">[]).map(k => ({ value: k, label: STANCE_LABEL[k] }))]} />
      <ul className="papers">
        {papers.map(p => (
          <li key={p.cite} className={`paper stance-${p.stance}`}>
            <span className="badge">{STANCE_LABEL[p.stance as Exclude<Stance, "all">]}</span>
            <cite>{p.cite}</cite>
            <p>{p.finding}</p>
            <p className="fine">Here: {p.relation}</p>
          </li>
        ))}
      </ul>
    </Chapter>
  );
}

export function GlossaryList({ data }: { data: SiteData }) {
  const mode = useMode();
  const [q, setQ] = useState("");
  const items = data.copy.glossary.filter(g => `${g.term} ${g.simple} ${g.expert}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="glossary">
      <input type="search" placeholder="Search terms…" aria-label="Search the glossary" value={q} onChange={e => setQ(e.target.value)} />
      <dl tabIndex={0} aria-label="Glossary terms">
        {items.map(g => <div key={g.term}><dt>{g.term}</dt><dd>{mode === "expert" ? g.expert : g.simple}</dd></div>)}
        {!items.length && <p className="fine">No matching term.</p>}
      </dl>
    </div>
  );
}

export function GlossaryButton({ data }: { data: SiteData }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="glossary-fab" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog"><span className="q" aria-hidden="true">?</span>Glossary</button>
      <dialog ref={dialog} className="glossary-dialog" aria-labelledby="glossary-title" onClick={e => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <div className="dialog-head"><h2 id="glossary-title">Glossary</h2><button type="button" className="chip" onClick={() => dialog.current?.close()}>Close</button></div>
        <GlossaryList data={data} />
      </dialog>
    </>
  );
}

const SOURCES = [
  { name: "Fund prices (SHY, IEF, TLT, AGG, SPY), adjusted for dividends", by: "Yahoo Finance", url: "https://finance.yahoo.com/" },
  { name: "Treasury bill rate, inflation (CPI), recessions, fed funds", by: "FRED, Federal Reserve Bank of St. Louis", url: "https://fred.stlouisfed.org/" },
  { name: "Daily Treasury par yield curve", by: "U.S. Department of the Treasury", url: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates" },
  { name: "Fund facts (duration, fees, holdings)", by: "iShares by BlackRock", url: "https://www.ishares.com/" },
];

export function Sources({ data }: { data: SiteData }) {
  return (
    <Chapter id="sources" n="14" title="Glossary, sources and method">
      <div className="cols-2">
        <div className="panel"><h3 className="panel-title">Glossary</h3><GlossaryList data={data} /></div>
        <div className="panel">
          <h3 className="panel-title">Where the data comes from</h3>
          <ul className="sources">{SOURCES.map(s => <li key={s.name}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.by} ↗</a><span>{s.name}</span></li>)}</ul>
          <h3 className="panel-title">Facts from outside this project</h3>
          <ul className="sources">{data.copy.externalFacts.map(f => <li key={f.id}><span>{f.text}</span>{f.sources.map(u => <a key={u} href={u} target="_blank" rel="noopener noreferrer">{new URL(u).hostname.replace("www.", "")} ↗</a>)}</li>)}</ul>
          <h3 className="panel-title">How it was checked</h3>
          <p className="fine">Every number on this page is read from the saved research output; every sentence that depends on the data is re-checked by an automated test whenever the data changes. The lab’s browser engine is tested to match the research code to nine decimal places. A look-ahead audit confirms that no decision uses information from after its date.</p>
          <div className="chip-row">
            <a className="button small" href="/technical/appendix">Appendix: research dashboard</a>
            <a className="button small" href="/research-brief" target="_blank" rel="noopener noreferrer">Printable research brief ↗</a>
            <a className="button small" href={data.copy.person.repository} target="_blank" rel="noopener noreferrer">Source code ↗</a>
          </div>
        </div>
      </div>
    </Chapter>
  );
}

export function Footer({ data }: { data: SiteData }) {
  const p = data.copy.person;
  return (
    <footer className="footer" id="about" aria-labelledby="about-title">
      <div className="wrap">
        <div className="about">
          <div>
            <p className="kicker"><span>About the author</span></p>
            <h2 id="about-title" className="about-name">{p.name}</h2>
            <p className="about-meta">{p.degree}<br />{p.university}</p>
          </div>
          <div>
            <p className="about-copy">I built this project on my own, from start to finish: the data pipeline, the backtest, the statistical tests and this site. Every number here comes from code you can read and tests you can run.</p>
            <ul className="about-skills" aria-label="Skills used">{p.skills.map(s => <li key={s}>{s}</li>)}</ul>
            <div className="chip-row">
              <a className="button small primary" href={p.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
              <a className="button small" href={p.github} target="_blank" rel="noopener noreferrer">GitHub ↗</a>
              <a className="button small" href={p.repository} target="_blank" rel="noopener noreferrer">Source code ↗</a>
            </div>
          </div>
        </div>
        <p className="fine footer-note">Historical research, not investment advice. Data through {longDate(data.meta.end)}.</p>
      </div>
    </footer>
  );
}
