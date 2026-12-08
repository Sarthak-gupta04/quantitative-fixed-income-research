"use client";

import { useState, type CSSProperties } from "react";
import type { SiteData, Asset } from "@/lib/site-data";
import { AnimatedNumber, Chapter, COLOR, FUND_NAME, INK, Txt, longDate, pct, spct, usd, useMode } from "./ui";

const ASSETS: Asset[] = ["SHY", "IEF", "TLT"];
const ROUNDS = 5;

interface Round {
  signal_date: string; effective_date: string; holding_end_date: string; holding_days: number; complete: boolean;
  clues: Record<Asset, { momentum: number; trend: "up" | "down"; volatility: number; mood: "calm" | "choppy" }>;
  model_weights: Record<Asset, number>;
  returns: Record<Asset | "AGG", number>;
}
type Weights = Record<Asset, number>; // whole percentages summing to 100

const periodReturn = (w: Record<Asset, number>, r: Round["returns"], scale = 1) => ASSETS.reduce((s, a) => s + (w[a] / scale) * r[a], 0);

/** Change one weight and rescale the others so the total stays 100. */
function rebalance(weights: Weights, asset: Asset, value: number): Weights {
  const others = ASSETS.filter(a => a !== asset);
  const rest = 100 - value;
  const sum = others.reduce((s, a) => s + weights[a], 0);
  const next = { ...weights, [asset]: value } as Weights;
  others.forEach(a => { next[a] = sum === 0 ? rest / others.length : (weights[a] / sum) * rest; });
  const rounded = Object.fromEntries(ASSETS.map(a => [a, Math.round(next[a])])) as Weights;
  const drift = 100 - ASSETS.reduce((s, a) => s + rounded[a], 0);
  rounded[others[0]] += drift;
  return rounded;
}

export function Game({ data }: { data: SiteData }) {
  const { game } = data.copy.chapters;
  const mode = useMode();
  const [rounds, setRounds] = useState<Round[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [deck, setDeck] = useState<Round[]>([]);
  const [i, setI] = useState(0);
  const [weights, setWeights] = useState<Weights>({ SHY: 34, IEF: 33, TLT: 33 });
  const [revealed, setRevealed] = useState(false);
  const [log, setLog] = useState<{ you: number; model: number; agg: number }[]>([]);

  const start = async () => {
    let pool = rounds;
    if (!pool) {
      setStatus("loading");
      try {
        const res = await fetch("/data/site/game.json");
        const json = await res.json();
        pool = (json.rounds as Round[]).filter(r => r.complete);
        setRounds(pool);
        setStatus("idle");
      } catch {
        setStatus("error");
        return;
      }
    }
    const picks = new Set<number>();
    while (picks.size < ROUNDS) picks.add(Math.floor(Math.random() * pool.length));
    setDeck([...picks].sort((a, b) => a - b).map(k => pool![k]));
    setI(0); setLog([]); setRevealed(false); setWeights({ SHY: 34, IEF: 33, TLT: 33 });
  };

  const round = deck[i];
  const finished = deck.length > 0 && log.length === ROUNDS && revealed && i === ROUNDS - 1;

  const lockIn = () => {
    const you = periodReturn(weights, round.returns, 100);
    const model = periodReturn(round.model_weights, round.returns);
    setLog(l => [...l, { you, model, agg: round.returns.AGG }]);
    setRevealed(true);
  };
  const next = () => { setI(k => k + 1); setRevealed(false); setWeights({ SHY: 34, IEF: 33, TLT: 33 }); };
  const growth = (key: "you" | "model" | "agg") => log.reduce((v, r) => v * (1 + r[key]), 10000);
  const wins = log.filter(r => r.you > r.model + 1e-12).length;

  const presets: { label: string; w: () => Weights }[] = [
    { label: "All short", w: () => ({ SHY: 100, IEF: 0, TLT: 0 }) },
    { label: "Equal", w: () => ({ SHY: 34, IEF: 33, TLT: 33 }) },
    { label: "All long", w: () => ({ SHY: 0, IEF: 0, TLT: 100 }) },
    { label: "Only rising funds", w: () => {
      const up = ASSETS.filter(a => round.clues[a].trend === "up" || a === "SHY");
      const base = Math.floor(100 / up.length);
      const w = { SHY: 0, IEF: 0, TLT: 0 } as Weights;
      up.forEach((a, k) => { w[a] = base + (k === 0 ? 100 - base * up.length : 0); });
      return w;
    } },
  ];

  const outcome = (r: { you: number; model: number }) => (r.you > r.model + 1e-12 ? "win" : r.you < r.model - 1e-12 ? "loss" : "tie");
  const last = log[log.length - 1];
  const finals = finished ? [
    { key: "you", label: "You", v: growth("you"), color: "var(--series-7)" },
    { key: "model", label: "The model", v: growth("model"), color: COLOR.strategy },
    { key: "agg", label: "Bond market", v: growth("agg"), color: COLOR.agg },
  ] : [];
  const swing = finals.length ? Math.max(1, ...finals.map(f => Math.abs(f.v - 10000))) : 1;

  return (
    <Chapter id="game" n="09" title={game.title}>
      <Txt c={game.intro} className="lede" />
      <div className="panel game">
        {deck.length === 0 ? (
          <div className="game-start">
            <ol className="round-preview" aria-hidden="true">{Array.from({ length: ROUNDS }, (_, k) => <li key={k} style={{ "--i": k } as CSSProperties}><span>?</span></li>)}</ol>
            <p>{ROUNDS} real months, picked at random from {data.meta.start.slice(0, 4)}–{data.meta.end.slice(0, 4)}. You see the same clues the rule saw; the date stays hidden until you lock in.</p>
            <button type="button" className="button primary" onClick={start} disabled={status === "loading"}>{status === "loading" ? "Loading…" : "Start the game"}</button>
            {status === "error" && <p className="fine" role="alert">The game data could not be loaded. Please try again.</p>}
          </div>
        ) : (
          <>
            <div className="game-top">
              <div className="game-progress">
                <span className="stat-label">Round {i + 1} of {ROUNDS}</span>
                <ol className="round-dots" aria-label="Results so far">
                  {Array.from({ length: ROUNDS }, (_, k) => {
                    const r = log[k];
                    const state = r ? outcome(r) : k === i ? "now" : "todo";
                    return <li key={k} className={state} aria-label={`Round ${k + 1}: ${r ? (state === "win" ? "you won" : state === "loss" ? "the model won" : "a tie") : k === i ? "playing" : "to come"}`} />;
                  })}
                </ol>
              </div>
              <div className="game-tally" aria-live="polite">
                <span><span className="dot" style={{ background: "var(--series-7)" }} />You <strong><AnimatedNumber value={growth("you")} format={usd} /></strong></span>
                <span><span className="dot" style={{ background: COLOR.strategy }} />Model <strong><AnimatedNumber value={growth("model")} format={usd} /></strong></span>
                <span className="score">{wins}–{log.filter(r => r.model > r.you + 1e-12).length}</span>
              </div>
            </div>
            <div className="game-grid">
              <div className="table-scroll flat"><table className={`decision clues${revealed ? " revealed" : ""}`}>
                <caption className="fine">{revealed ? `${longDate(round.effective_date)} → ${longDate(round.holding_end_date)}` : "A hidden month"}</caption>
                <thead><tr><th scope="col">Fund</th><th scope="col">Recent trend</th><th scope="col">Mood</th>{revealed && <th scope="col">What happened</th>}</tr></thead>
                <tbody>
                  {ASSETS.map((a, k) => (
                    <tr key={a}>
                      <th scope="row"><span className="dot" style={{ background: COLOR[a] }} />{FUND_NAME[a]} <small>{a}</small></th>
                      <td><span className={round.clues[a].trend === "up" ? "trend up" : "trend down"}>{round.clues[a].trend === "up" ? "▲ rising" : "▼ falling"}</span>{mode === "expert" && <small> {spct(round.clues[a].momentum, 2)}</small>}</td>
                      <td>{round.clues[a].mood === "calm" ? "calm" : "choppy"}{mode === "expert" && <small> σ {pct(round.clues[a].volatility, 1)}</small>}</td>
                      {revealed && <td className={`strong outcome ${round.returns[a] >= 0 ? "tone-good" : "tone-bad"}`} style={{ "--i": k } as CSSProperties}>{spct(round.returns[a], 2)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <div className="allocator">
                <span className="stat-label">Your split</span>
                <div className="alloc-bar small live" aria-hidden="true">{ASSETS.map(a => weights[a] > 0 && <span key={a} style={{ flexGrow: weights[a], background: COLOR[a], color: INK[a] }}>{weights[a] >= 18 ? `${weights[a]}%` : ""}</span>)}</div>
                {ASSETS.map(a => (
                  <label key={a} className="alloc-slider">
                    <span>{FUND_NAME[a]}</span>
                    <input type="range" min={0} max={100} step={1} value={weights[a]} disabled={revealed} aria-label={`${FUND_NAME[a]} fund, percent`}
                      onChange={e => setWeights(w => rebalance(w, a, Number(e.target.value)))} />
                    <strong>{weights[a]}%</strong>
                  </label>
                ))}
                <div className="chip-row">{presets.map(p => <button key={p.label} type="button" className="chip" disabled={revealed} onClick={() => setWeights(p.w())}>{p.label}</button>)}</div>
                {!revealed && <button type="button" className="button primary" onClick={lockIn}>Lock in my split</button>}
              </div>
            </div>
            {revealed && last && (
              <div className="reveal" aria-live="polite">
                <div className="reveal-row">
                  {[
                    { label: "You", v: last.you, w: weights, scale: 100 },
                    { label: "The model", v: last.model, w: round.model_weights, scale: 1 },
                  ].map(x => (
                    <div key={x.label} className="reveal-card">
                      <span className="stat-label">{x.label}</span>
                      <strong className={x.v >= 0 ? "tone-good" : "tone-bad"}><AnimatedNumber value={x.v} start={0} duration={900} format={v => spct(v, 2)} /></strong>
                      <div className="alloc-bar small">{ASSETS.map(a => x.w[a] / x.scale > 0.001 && <span key={a} style={{ flexGrow: x.w[a] / x.scale, background: COLOR[a] }} title={`${FUND_NAME[a]} ${pct(x.w[a] / x.scale, 0)}`} />)}</div>
                      <span className="fine">{ASSETS.map(a => `${FUND_NAME[a]} ${pct(x.w[a] / x.scale, 0)}`).join(" · ")}</span>
                    </div>
                  ))}
                  <div className="reveal-card"><span className="stat-label">Bond market</span><strong className={round.returns.AGG >= 0 ? "tone-good" : "tone-bad"}><AnimatedNumber value={round.returns.AGG} start={0} duration={900} format={v => spct(v, 2)} /></strong></div>
                </div>
                <p className={`verdict ${outcome(last)}`}>{outcome(last) === "win" ? "You beat the model this month." : outcome(last) === "loss" ? "The model won this month." : "A tie."}</p>
                {i < ROUNDS - 1 ? <button type="button" className="button primary" onClick={next}>Next month →</button> : null}
              </div>
            )}
            {finished && (
              <div className="game-end">
                <h3>{wins > ROUNDS / 2 ? "You beat the model." : wins === ROUNDS / 2 ? "A draw." : "The model won."}</h3>
                <div className="final-bars" role="list" aria-label="What $10,000 became over the five months">
                  {finals.map((f, k) => {
                    const w = (Math.abs(f.v - 10000) / swing) * 50;
                    return (
                      <div key={f.key} className="final-row" role="listitem" style={{ "--i": k } as CSSProperties}>
                        <span>{f.label}</span>
                        <span className="bar-track"><span className={`bar-fill grow ${f.v < 10000 ? "neg" : "pos"}`} style={{ width: `${w}%`, left: f.v < 10000 ? `${50 - w}%` : "50%", background: f.color, animationDelay: `${200 + k * 150}ms` }} /><span className="impact-zero" /></span>
                        <strong>{usd(f.v)} <small>{spct(f.v / 10000 - 1, 1)}</small></strong>
                      </div>
                    );
                  })}
                </div>
                <p>Bars show the gain or loss on $10,000 over your five months. Over five months anyone can win: the rule’s point is to be steady over hundreds of them.</p>
                <button type="button" className="button" onClick={start}>Play again with new months</button>
              </div>
            )}
          </>
        )}
      </div>
      <p className="fine">{mode === "expert" ? "Returns are buy-and-hold total returns over each holding period, applied to fixed weights; the model uses its saved target weights the same way (costs excluded for both)." : "Returns include interest. Trading costs are left out for both you and the model."}</p>
    </Chapter>
  );
}
