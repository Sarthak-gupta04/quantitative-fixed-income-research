"use client";

import { useEffect, useRef, useState } from "react";
import type { SiteData, Asset } from "@/lib/site-data";
import { CHAPTER_LABEL, Chapter, COLOR, FUND_NAME, INK, ModeToggle, ThemeToggle, Txt, longDate, monthYear, pct, spct, useMode, type Copy } from "./ui";
import { HeroChart } from "./HeroChart";

const ASSETS: Asset[] = ["SHY", "IEF", "TLT"];

export const NAV = ["bonds", "rule", "race", "crises", "worth", "evidence", "game", "curve", "lab"].map(id => ({ id, label: CHAPTER_LABEL[id] }));

/** Masthead: brand, chapter links with the current one marked, reading progress, detail level and theme. */
export function TopBar() {
  const bar = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState<{ id: string; label: string } | null>(null);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    // The chapter crossing the middle of the screen is the one being read.
    const sections = Array.from(document.querySelectorAll<HTMLElement>("main section[id]"));
    const observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        setActive(el.dataset.chapter ? { id: el.id, label: `${el.dataset.chapter} · ${el.dataset.label}` } : null);
      }
    }, { rootMargin: "-45% 0px -54% 0px" });
    sections.forEach(el => observer.observe(el));
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return (
    <header className="topbar">
      <div className="wrap topbar-inner">
        <a className="brand" href="#top">Bond rule, <em>tested</em></a>
        <nav aria-label="Chapters" className="topnav">
          {NAV.map(item => <a key={item.id} href={`#${item.id}`} aria-current={active?.id === item.id ? "true" : undefined}>{item.label}</a>)}
        </nav>
        <span className="now-reading" aria-hidden="true">{active?.label ?? ""}</span>
        <ModeToggle />
        <ThemeToggle />
      </div>
      <span className="progress" aria-hidden="true"><span ref={bar} /></span>
    </header>
  );
}

export function Hero({ data }: { data: SiteData }) {
  const { hero, person } = data.copy;
  const { dates } = data.alternatives;
  return (
    <section className="hero" id="top">
      <div className="wrap">
        <p className="kicker hero-kicker"><span>{hero.eyebrow}</span><span>U.S. Treasuries, {data.meta.start.slice(0, 4)}–{data.meta.end.slice(0, 4)}</span></p>
        <Txt as="h1" c={hero.headline} className="hero-title" />
        <div className="hero-deck">
          <Txt c={hero.sub} className="hero-sub" />
          <p className="byline">By <strong>{person.name}</strong><span>{person.degree}, {person.university}</span><span>Data through {longDate(data.meta.end)}</span></p>
        </div>
        <figure className="hero-figure">
          <figcaption className="figure-head">
            <strong>What $10,000 became</strong>
            <span>Invested at the end of {dates[0].slice(0, 4)}, shown monthly to {monthYear(dates[dates.length - 1])}, after trading costs. Point at the chart, or focus it and use the arrow keys, to read any month.</span>
          </figcaption>
          <HeroChart data={data} />
        </figure>
        <ul className="proof">
          {hero.proof.map(p => (
            <li key={p.label}><span className="stat-label">{p.label}</span><strong>{p.value}</strong><span className="stat-note">{p.context}</span></li>
          ))}
        </ul>
        <div className="hero-actions">
          <a className="button primary" href="#bonds">Start reading <span aria-hidden="true">↓</span></a>
          <a className="text-link" href="#lab">Skip to the lab <span aria-hidden="true">→</span></a>
          <a className="text-link" href="#game">Play “Beat the model” <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </section>
  );
}

function Steps({ steps }: { steps: Copy[] }) {
  return <ol className="steps">{steps.map((s, i) => <li key={i}><span className="step-n">{i + 1}</span><Txt c={s} /></li>)}</ol>;
}

// ---------------------------------------------------------------------------
// Bonds in 60 seconds — rates/price seesaw
// ---------------------------------------------------------------------------
export function Bonds({ data }: { data: SiteData }) {
  const { bonds } = data.copy.chapters;
  const mode = useMode();
  const [shift, setShift] = useState(1);
  const y2022 = data.episodes.find(e => e.id === "2022")!;
  const angle = Math.max(-14, Math.min(14, shift * 4.5));
  const maxLoss = 15 * 3; // widest bar: TLT duration × 3 pp
  return (
    <Chapter id="bonds" n="01" title={bonds.title}>
      <div className="split">
        <Steps steps={bonds.steps} />
        <div className="panel" aria-labelledby="seesaw-title">
          <h3 id="seesaw-title" className="panel-title">Move interest rates, watch bond prices</h3>
          <svg className="seesaw" viewBox="0 0 320 120" role="img" aria-label={`Rates ${shift >= 0 ? "up" : "down"} ${Math.abs(shift)} points: bond prices move the other way`}>
            <polygon points="150,104 170,104 160,84" className="seesaw-pivot" />
            <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "160px 84px", transition: "transform .35s ease" }}>
              <rect x="20" y="80" width="280" height="6" rx="3" className="seesaw-beam" />
              <circle cx="40" cy="66" r="14" className="seesaw-weight rates" />
              <text x="40" y="70" textAnchor="middle" className="seesaw-label">%</text>
              <circle cx="280" cy="66" r="14" className="seesaw-weight prices" />
              <text x="280" y="70" textAnchor="middle" className="seesaw-label">$</text>
            </g>
            <text x="40" y="18" textAnchor="middle" className="seesaw-caption">Rates {shift > 0 ? "↑" : shift < 0 ? "↓" : "–"}</text>
            <text x="280" y="18" textAnchor="middle" className="seesaw-caption">Prices {shift > 0 ? "↓" : shift < 0 ? "↑" : "–"}</text>
          </svg>
          <label className="slider-label" htmlFor="rate-shift">
            Interest rates change by <strong>{shift > 0 ? "+" : shift < 0 ? "−" : ""}{Math.abs(shift).toFixed(2)} percentage points</strong>
          </label>
          <input id="rate-shift" type="range" min={-3} max={3} step={0.25} value={shift} onChange={e => setShift(Number(e.target.value))} />
          <div className="chip-row">
            <button type="button" className="chip" onClick={() => setShift(y2022.ten_year_yield.change_pp)}>Try 2022 ({spct(y2022.ten_year_yield.change_pp / 100, 2).replace("%", " pts")})</button>
            <button type="button" className="chip" onClick={() => setShift(-1)}>Rates fall 1 pt</button>
          </div>
          <ul className="impact" aria-live="polite">
            {ASSETS.map(a => {
              const d = data.funds[a].duration;
              const change = -d * shift / 100;
              const width = Math.min(50, Math.abs(change * 100) / maxLoss * 50);
              return (
                <li key={a}>
                  <span className="impact-name">{FUND_NAME[a]} <small>{a} · {mode === "expert" ? `D = ${d.toFixed(2)}y` : `${data.funds[a].plainName}`}</small></span>
                  <span className="impact-track" aria-hidden="true">
                    <span className={`impact-bar ${change < 0 ? "loss" : "gain"}`} style={{ width: `${width}%`, left: change < 0 ? `${50 - width}%` : "50%" }} />
                    <span className="impact-zero" />
                  </span>
                  <strong className="impact-value">{spct(change, 1)}</strong>
                </li>
              );
            })}
          </ul>
          <p className="fine">{mode === "expert" ? "First-order estimate −duration × Δy using iShares effective durations; ignores convexity, carry and curve shape." : "A rough estimate: longer bonds swing more. Real-world moves also depend on interest earned along the way."}</p>
        </div>
      </div>
    </Chapter>
  );
}

// ---------------------------------------------------------------------------
// The rule — a stepper through the latest real decision
// ---------------------------------------------------------------------------
export function Rule({ data }: { data: SiteData }) {
  const { rule } = data.copy.chapters;
  const mode = useMode();
  const [step, setStep] = useState(0);
  const L = data.latest;
  const inv = ASSETS.map(a => (L.eligible[a] ? 1 / L.volatility[a] : 0));
  const maxVol = Math.max(...ASSETS.map(a => L.volatility[a]));
  return (
    <Chapter id="rule" n="02" title={rule.title}>
      <div className="split">
        <ol className="steps interactive">
          {rule.steps.map((s, i) => (
            <li key={i} className={i === step ? "active" : undefined}>
              <button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}>
                <span className="step-n">{i + 1}</span><Txt c={s} as="span" />
              </button>
            </li>
          ))}
        </ol>
        <div className="panel">
          <h3 className="panel-title">The real decision on {longDateShort(L.date)}</h3>
          <div className="table-scroll flat"><table className="decision">
            <thead><tr><th scope="col">Fund</th><th scope="col">Trend</th><th scope="col">Allowed?</th><th scope="col">Jumpiness</th><th scope="col">Money</th></tr></thead>
            <tbody>
              {ASSETS.map((a, i) => (
                <tr key={a}>
                  <th scope="row"><span className="dot" style={{ background: COLOR[a] }} />{FUND_NAME[a]} <small>{a}</small></th>
                  <td className={step >= 0 ? "on" : ""}>{L.momentum[a] > 0 ? "▲ rising" : "▼ falling"}{mode === "expert" && <small> {spct(L.momentum[a], 2)}</small>}</td>
                  <td className={step >= 1 ? "on" : "dim"}>{a === "SHY" ? "Always" : L.eligible[a] ? "Yes" : "No"}</td>
                  <td className={step >= 2 ? "on" : "dim"}>
                    <span className="mini-bar"><span style={{ width: `${(L.volatility[a] / maxVol) * 100}%` }} /></span>
                    {mode === "expert" && <small> σ {pct(L.volatility[a], 1)}</small>}
                  </td>
                  <td className={step >= 2 ? "on strong" : "dim"}>{step >= 2 ? pct(L.weights[a], 0) : "?"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="alloc-bar" aria-label="Resulting allocation">
            {ASSETS.map(a => L.weights[a] > 0 && <span key={a} style={{ flexGrow: step >= 2 ? L.weights[a] : 1, background: COLOR[a], color: INK[a] }} title={`${FUND_NAME[a]} ${pct(L.weights[a], 0)}`}>{step >= 2 && L.weights[a] > 0.08 ? `${FUND_NAME[a]} ${pct(L.weights[a], 0)}` : ""}</span>)}
          </div>
          <p className="fine">
            {step === 0 && "Step 1: each fund's trend over roughly the last three months."}
            {step === 1 && "Step 2: falling medium and long funds are not allowed; the short fund always is."}
            {step === 2 && (inv.slice(1).some(Boolean)
              ? `Step 3: calmer funds get more. The short fund is about ${Math.round(inv[0] / Math.max(...inv.slice(1)))}× calmer than the next allowed fund, so it gets the most.`
              : "Step 3: only the short fund is allowed, so it gets everything.")}
            {step === 3 && "Step 4: the trade happens on the next trading day, after a small cost."}
          </p>
          <div className="chip-row">
            <button type="button" className="chip" disabled={step === 0} onClick={() => setStep(s => s - 1)}>← Back</button>
            <button type="button" className="chip" disabled={step === 3} onClick={() => setStep(s => s + 1)}>Next step →</button>
          </div>
        </div>
      </div>
    </Chapter>
  );
}

const longDateShort = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

// ---------------------------------------------------------------------------
// Guess first: 2022
// ---------------------------------------------------------------------------
export function GuessFirst({ data }: { data: SiteData }) {
  const ep = data.episodes.find(e => e.id === "2022")!;
  const [guess, setGuess] = useState(-5);
  const [revealed, setRevealed] = useState(false);
  const actual = ep.returns.agg * 100;
  const off = Math.abs(guess - actual);
  const scale = (v: number) => `${Math.min(100, (Math.abs(v) / 20) * 100)}%`;
  return (
    <section className="guess" aria-labelledby="guess-title">
      <div className="wrap guess-inner">
        <p className="eyebrow">Before you see the results</p>
        <h2 id="guess-title">2022 was the worst year for U.S. bonds on record. How much do you think the bond market lost?</h2>
        {!revealed ? (
          <form className="guess-form" onSubmit={e => { e.preventDefault(); setRevealed(true); }}>
            <label htmlFor="guess" className="slider-label">My guess: <strong>{guess === 0 ? "0%" : `−${Math.abs(guess)}%`}</strong></label>
            <input id="guess" type="range" min={-30} max={0} step={1} value={guess} onChange={e => setGuess(Number(e.target.value))} />
            <button className="button primary" type="submit">Reveal</button>
          </form>
        ) : (
          <div className="guess-result" aria-live="polite">
            {[
              { label: "Your guess", value: guess / 100, cls: "you" },
              { label: "Bond market (AGG)", value: ep.returns.agg, cls: "agg" },
              { label: "The rule", value: ep.returns.strategy, cls: "strategy" },
            ].map(row => (
              <div className="guess-row" key={row.label}>
                <span>{row.label}</span>
                <span className="guess-track"><span className={`guess-bar ${row.cls}`} style={{ width: scale(row.value * 100) }} /></span>
                <strong>{spct(row.value, 1)}</strong>
              </div>
            ))}
            <p className="guess-verdict">
              {off < 2 ? "Spot on. " : off < 5 ? "Close. " : "Most people are surprised. "}
              Bonds are supposed to be the safe part of a portfolio, yet the bond market lost {pct(Math.abs(ep.returns.agg), 1)}. The rule lost {pct(Math.abs(ep.returns.strategy), 1)}, because it had already moved into the short, safe fund. Here is how it got there.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
