"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { SiteData, Asset } from "@/lib/site-data";
import { AnimatedNumber, CHAPTER_LABEL, Chapter, COLOR, CountUp, FUND_NAME, INK, ModeToggle, ThemeToggle, Txt, longDate, monthYear, pct, setMode, spct, useInView, useMode, useMotion, usd, type Copy } from "./ui";
import { HeroChart } from "./HeroChart";

const ASSETS: Asset[] = ["SHY", "IEF", "TLT"];

export const NAV = ["bonds", "rule", "race", "crises", "worth", "evidence", "history", "game", "curve", "lab"].map(id => ({ id, label: CHAPTER_LABEL[id] }));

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

/**
 * Says which reading level is on and how to change it. Both versions are in the page and CSS shows
 * one, so an expert link never shows the plain invitation first.
 */
function LevelNote({ repository }: { repository: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?mode=expert`;
    try { await navigator.clipboard.writeText(url); setCopied("Link copied"); }
    catch { setCopied(url); } // No clipboard access: show the link to copy by hand.
  };
  return (
    <>
      <p className="level-note only-plain">
        <span className="level-tag">Plain English</span>
        Written for everyone. <strong>Work in finance?</strong> <button type="button" className="link-button" onClick={() => setMode("expert")}>Switch to Expert</button> for the rule as formulas, exact figures and the statistical tests, without animation.
      </p>
      <p className="level-note only-expert">
        <span className="level-tag">Expert</span>
        Exact figures, the rule as formulas, statistical tests and open tables; no animation.{" "}
        <button type="button" className="link-button" onClick={copyLink}>Copy a link to this view</button>
        {copied && <span className="copied" role="status"> {copied}</span>}
        <span className="sep" aria-hidden="true">·</span><a href="/research">Research dashboard</a>
        <span className="sep" aria-hidden="true">·</span><a href="/research-brief" target="_blank" rel="noopener noreferrer">Brief&nbsp;↗</a>
        <span className="sep" aria-hidden="true">·</span><a href={repository} target="_blank" rel="noopener noreferrer">Code and tests&nbsp;↗</a>
        <span className="sep" aria-hidden="true">·</span><button type="button" className="link-button" onClick={() => setMode("simple")}>Back to Plain English</button>
      </p>
    </>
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
          <div>
            <Txt c={hero.sub} className="hero-sub" />
            <LevelNote repository={person.repository} />
          </div>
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
            <li key={p.label}><span className="stat-label">{p.label}</span><strong><CountUp text={p.value} duration={1600} /></strong><span className="stat-note">{p.context}</span></li>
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
  const motion = useMotion();
  const y2022 = data.episodes.find(e => e.id === "2022")!;
  const rise2022 = y2022.ten_year_yield.change_pp;
  const [shift, setShift] = useState(1);
  const [demo, setDemo] = useState(false);
  const touched = useRef(false);
  const [panel, seen] = useInView<HTMLDivElement>(0.55);

  // Plain English: the panel waits level, and the first time it is seen rates climb by their
  // 2022 rise while the seesaw tips and the price bars grow. Any touch hands control to the reader.
  useEffect(() => {
    if (!motion || touched.current) return;
    if (!seen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShift(0);
      return;
    }
    let raf = 0;
    let t0: number | null = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDemo(true);
    const tick = (now: number) => {
      if (touched.current) { setDemo(false); return; }
      t0 ??= now + 400;
      const p = Math.min(1, Math.max(0, (now - t0) / 2400));
      const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
      setShift(Math.round(rise2022 * e * 100) / 100);
      if (p < 1) raf = requestAnimationFrame(tick);
      else { touched.current = true; setDemo(false); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [motion, seen, rise2022]);
  const choose = (v: number) => { touched.current = true; setDemo(false); setShift(v); };

  const angle = Math.max(-14, Math.min(14, shift * 4.5));
  const maxLoss = 15 * 3; // widest bar: TLT duration × 3 pp
  const is2022 = Math.abs(shift - rise2022) < 0.005;
  return (
    <Chapter id="bonds" n="01" title={bonds.title}>
      <div className="split">
        <Steps steps={bonds.steps} />
        <div className="panel" aria-labelledby="seesaw-title" ref={panel}>
          <h3 id="seesaw-title" className="panel-title">Move interest rates, watch bond prices</h3>
          <svg className="seesaw" viewBox="0 0 320 124" role="img" aria-label={`Rates ${shift >= 0 ? "up" : "down"} ${Math.abs(shift)} points: bond prices move the other way`}>
            <polygon points="150,108 170,108 160,86" className="seesaw-pivot" />
            <line x1="120" x2="200" y1="108.5" y2="108.5" className="seesaw-ground" />
            <g className="seesaw-arm" style={{ transform: `rotate(${angle}deg)` }}>
              <rect x="20" y="81" width="280" height="6" rx="3" className="seesaw-beam" />
              <circle cx="42" cy="64" r="16" className="seesaw-weight rates" />
              <text x="42" y="69" textAnchor="middle" className="seesaw-label">%</text>
              <circle cx="278" cy="64" r="16" className="seesaw-weight prices" />
              <text x="278" y="69" textAnchor="middle" className="seesaw-label">$</text>
            </g>
            <text x="42" y="16" textAnchor="middle" className="seesaw-caption">Rates <tspan className={shift > 0 ? "up" : shift < 0 ? "down" : ""}>{shift > 0 ? "▲" : shift < 0 ? "▼" : "–"}</tspan></text>
            <text x="278" y="16" textAnchor="middle" className="seesaw-caption">Prices <tspan className={shift > 0 ? "down" : shift < 0 ? "up" : ""}>{shift > 0 ? "▼" : shift < 0 ? "▲" : "–"}</tspan></text>
          </svg>
          <label className="slider-label" htmlFor="rate-shift">
            Interest rates change by <strong>{shift > 0 ? "+" : shift < 0 ? "−" : ""}{Math.abs(shift).toFixed(2)} percentage points</strong>
            {is2022 && <span className="label-note"> · what happened in 2022</span>}
          </label>
          <input id="rate-shift" type="range" min={-3} max={3} step={0.25} value={shift} onChange={e => choose(Number(e.target.value))} />
          <div className="chip-row">
            <button type="button" className="chip" aria-pressed={is2022} onClick={() => choose(rise2022)}>Try 2022 ({spct(rise2022 / 100, 2).replace("%", " pts")})</button>
            <button type="button" className="chip" aria-pressed={shift === -1} onClick={() => choose(-1)}>Rates fall 1 pt</button>
            <button type="button" className="chip" aria-pressed={shift === 0} onClick={() => choose(0)}>No change</button>
          </div>
          <ul className={`impact${demo ? " demo" : ""}`} aria-live={demo ? "off" : "polite"}>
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
  const motion = useMotion();
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(false);
  const touched = useRef(false);
  const [panel, seen] = useInView<HTMLDivElement>(0.5);
  const STEP_MS = 2800;

  // Plain English: the first time the decision is on screen it plays through its four steps by itself.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!motion) { setAuto(false); return; }
    if (seen && !touched.current) { touched.current = true; setStep(0); setAuto(true); }
  }, [motion, seen]);
  useEffect(() => {
    if (!auto) return;
    if (step >= 3) { setAuto(false); return; }
    const timer = window.setTimeout(() => setStep(k => k + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [auto, step]);
  const choose = (i: number) => { touched.current = true; setAuto(false); setStep(i); };
  const L = data.latest;
  const inv = ASSETS.map(a => (L.eligible[a] ? 1 / L.volatility[a] : 0));
  const maxVol = Math.max(...ASSETS.map(a => L.volatility[a]));
  return (
    <Chapter id="rule" n="02" title={rule.title}>
      <div className="split">
        <ol className="steps interactive" style={{ "--step-ms": `${STEP_MS}ms` } as CSSProperties}>
          {rule.steps.map((s, i) => (
            <li key={i} className={i === step ? `active${auto && i < 3 ? " auto" : ""}` : i < step ? "done" : undefined}>
              <button type="button" onClick={() => choose(i)} aria-current={i === step ? "step" : undefined}>
                <span className="step-n">{i + 1}</span><Txt c={s} as="span" />
              </button>
            </li>
          ))}
        </ol>
        <div className="panel" ref={panel}>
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
                  <td className={step >= 2 ? "on strong" : "dim"}>{step >= 2 ? <AnimatedNumber value={L.weights[a]} start={0} duration={900} format={v => pct(v, 0)} /> : "?"}</td>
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
            <button type="button" className="chip" disabled={step === 0} onClick={() => choose(step - 1)}>← Back</button>
            <button type="button" className="chip" disabled={step === 3} onClick={() => choose(step + 1)}>Next step →</button>
            {motion && <button type="button" className="chip" onClick={() => { touched.current = true; setStep(0); setAuto(true); }} disabled={auto}>{auto ? "Playing…" : "▶ Play the steps"}</button>}
          </div>
        </div>
      </div>
    </Chapter>
  );
}

const longDateShort = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

// ---------------------------------------------------------------------------
// Guess first: 2022, in $100 squares
// ---------------------------------------------------------------------------
/** $10,000 as 100 squares of $100. Lost squares fall away (Plain English) or show as empty slots (Expert). */
function Waffle({ title, lost, guess, tone, delay = 0, value }: { title: string; lost: number | null; guess?: number | null; tone: "agg" | "strategy"; delay?: number; value?: string }) {
  return (
    <div className={`waffle-box ${tone}`}>
      <span className="waffle-title">{title}</span>
      <div className={`waffle${lost != null ? " done" : ""}`} role="img" aria-label={lost == null ? `${title}: $10,000; your guess, ${usd(10000 - (guess ?? 0) * 100)} left` : `${title}: $10,000 became ${value} in 2022`}>
        {Array.from({ length: 100 }, (_, k) => {
          const isLost = lost != null && k < lost;
          const isGuess = guess != null && k < guess;
          return (
            <span key={k} className={`slot${isGuess ? " guessed" : ""}${isLost ? " lost" : ""}`} style={isLost ? ({ "--d": `${delay + k * 70}ms` } as CSSProperties) : undefined}>
              <span className="sq" />
            </span>
          );
        })}
      </div>
      {value && <strong className="waffle-value">{value}</strong>}
    </div>
  );
}

export function GuessFirst({ data }: { data: SiteData }) {
  const ep = data.episodes.find(e => e.id === "2022")!;
  const expert = useMode() === "expert";
  const [guess, setGuess] = useState(-5);
  const [revealed, setRevealed] = useState(false);
  const show = revealed || expert; // Expert readers get the answer straight away.
  const { agg, strategy, spy, cash } = ep.returns;
  const off = Math.abs(guess - agg * 100);
  const squares = (r: number) => Math.max(0, Math.min(100, Math.round(-r * 100)));
  const after = (r: number) => usd(10000 * (1 + r));
  return (
    <section className="guess" aria-labelledby="guess-title">
      <div className="wrap guess-inner">
        <div className="guess-copy">
          <p className="eyebrow">{expert ? "2022 in one picture" : "Before you see the results"}</p>
          <h2 id="guess-title">{expert ? "2022: the worst calendar year for U.S. bonds on record." : "2022 was the worst year for U.S. bonds on record. How much do you think the bond market lost?"}</h2>
          {!show ? (
            <form className="guess-form" onSubmit={e => { e.preventDefault(); setRevealed(true); }}>
              <label htmlFor="guess" className="slider-label">My guess: <strong>{guess === 0 ? "0%" : `−${Math.abs(guess)}%`}</strong> <span className="label-note">· $10,000 would become {usd(10000 * (1 + guess / 100))}</span></label>
              <input id="guess" type="range" min={-30} max={0} step={1} value={guess} onChange={e => setGuess(Number(e.target.value))} />
              <button className="button primary" type="submit">Reveal</button>
            </form>
          ) : (
            <div className="guess-result" aria-live="polite">
              <dl className="guess-stats">
                {!expert && <div><dt>Your guess</dt><dd>{spct(guess / 100, 1)}</dd></div>}
                <div className="agg"><dt>Bond market (AGG)</dt><dd>{spct(agg, 1)}</dd></div>
                <div className="strategy"><dt>The rule</dt><dd>{spct(strategy, 1)}</dd></div>
                {expert && <div><dt>Stocks (S&amp;P 500)</dt><dd>{spct(spy, 1)}</dd></div>}
                {expert && <div><dt>T-bills</dt><dd>{spct(cash, 1)}</dd></div>}
              </dl>
              {expert ? (
                <p className="guess-verdict small">10-year yield {ep.ten_year_yield.start.toFixed(2)}% → {ep.ten_year_yield.end.toFixed(2)}% ({spct(ep.ten_year_yield.change_pp / 100, 2).replace("%", " pp")}). Average weight in SHY {pct(ep.average_allocation.SHY, 0)}: the momentum filter had moved the rule almost entirely into 1–3 year Treasuries, whose short duration limited the loss. {longDate(ep.start_date)} to {longDate(ep.end_date)}, total returns.</p>
              ) : (
                <p className="guess-verdict">
                  {off < 2 ? "Spot on. " : off < 5 ? "Close. " : "Most people are surprised. "}
                  Bonds are supposed to be the safe part of a portfolio, yet the bond market lost {pct(Math.abs(agg), 1)}. The rule lost {pct(Math.abs(strategy), 1)}, because it had already moved into the short, safe fund. Here is how it got there.
                </p>
              )}
            </div>
          )}
        </div>
        <figure className="guess-figure">
          <div className="waffles">
            <Waffle title="Bond market" tone="agg" lost={show ? squares(agg) : null} guess={expert ? null : squares(guess / 100)} value={show ? after(agg) : undefined} />
            {show && <Waffle title="The rule" tone="strategy" lost={squares(strategy)} delay={500} value={after(strategy)} />}
          </div>
          <figcaption>{show ? `$10,000 at the start of 2022; each square is $100. ${expert ? "Empty slots" : "Fallen squares"}: money lost during the year.${expert ? "" : " Outlined: your guess."}` : "$10,000 at the start of 2022; each square is $100. Move the slider: the faded squares are what you think was lost."}</figcaption>
        </figure>
      </div>
    </section>
  );
}
