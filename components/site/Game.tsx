"use client";

import { useState } from "react";
import type { SiteData, Asset } from "@/lib/site-data";
import { Chapter, COLOR, FUND_NAME, Txt, longDate, pct, spct, usd, useMode } from "./ui";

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

  return (
    <Chapter id="game" n="08" title={game.title}>
      <Txt c={game.intro} className="lede" />
      <div className="panel game">
        {deck.length === 0 ? (
          <div className="game-start">
            <p>{ROUNDS} real months, picked at random from {data.meta.start.slice(0, 4)}–{data.meta.end.slice(0, 4)}. You see the same clues the rule saw; the date stays hidden until you lock in.</p>
            <button type="button" className="button primary" onClick={start} disabled={status === "loading"}>{status === "loading" ? "Loading…" : "Start the game"}</button>
            {status === "error" && <p className="fine" role="alert">The game data could not be loaded. Please try again.</p>}
          </div>
        ) : (
          <>
            <div className="game-top">
              <span className="stat-label">Round {i + 1} of {ROUNDS}</span>
              <span className="score">You {wins} · Model {log.filter(r => r.model > r.you + 1e-12).length}</span>
            </div>
            <div className="game-grid">
              <div className="table-scroll flat"><table className="decision">
                <caption className="fine">{revealed ? `${longDate(round.effective_date)} → ${longDate(round.holding_end_date)}` : "A hidden month"}</caption>
                <thead><tr><th scope="col">Fund</th><th scope="col">Recent trend</th><th scope="col">Mood</th>{revealed && <th scope="col">What happened</th>}</tr></thead>
                <tbody>
                  {ASSETS.map(a => (
                    <tr key={a}>
                      <th scope="row"><span className="dot" style={{ background: COLOR[a] }} />{FUND_NAME[a]} <small>{a}</small></th>
                      <td>{round.clues[a].trend === "up" ? "▲ rising" : "▼ falling"}{mode === "expert" && <small> {spct(round.clues[a].momentum, 2)}</small>}</td>
                      <td>{round.clues[a].mood}{mode === "expert" && <small> σ {pct(round.clues[a].volatility, 1)}</small>}</td>
                      {revealed && <td className="strong">{spct(round.returns[a], 2)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <div className="allocator">
                <span className="stat-label">Your split</span>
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
            {revealed && (
              <div className="reveal" aria-live="polite">
                <div className="reveal-row">
                  {[
                    { label: "You", v: log[log.length - 1].you, w: weights, scale: 100 },
                    { label: "The model", v: log[log.length - 1].model, w: round.model_weights, scale: 1 },
                  ].map(x => (
                    <div key={x.label} className="reveal-card">
                      <span className="stat-label">{x.label}</span>
                      <strong className={x.v >= 0 ? "tone-good" : "tone-bad"}>{spct(x.v, 2)}</strong>
                      <div className="alloc-bar small">{ASSETS.map(a => x.w[a] / x.scale > 0.001 && <span key={a} style={{ flexGrow: x.w[a] / x.scale, background: COLOR[a] }} title={`${FUND_NAME[a]} ${pct(x.w[a] / x.scale, 0)}`} />)}</div>
                      <span className="fine">{ASSETS.map(a => `${FUND_NAME[a]} ${pct(x.w[a] / x.scale, 0)}`).join(" · ")}</span>
                    </div>
                  ))}
                  <div className="reveal-card"><span className="stat-label">Bond market</span><strong className={round.returns.AGG >= 0 ? "tone-good" : "tone-bad"}>{spct(round.returns.AGG, 2)}</strong></div>
                </div>
                <p className="verdict">{log[log.length - 1].you > log[log.length - 1].model + 1e-12 ? "You beat the model this month." : log[log.length - 1].you < log[log.length - 1].model - 1e-12 ? "The model won this month." : "A tie."}</p>
                {i < ROUNDS - 1 ? <button type="button" className="button primary" onClick={next}>Next month →</button> : null}
              </div>
            )}
            {finished && (
              <div className="game-end">
                <h3>{wins > ROUNDS / 2 ? "You beat the model." : wins === ROUNDS / 2 ? "A draw." : "The model won."}</h3>
                <p>Your $10,000 became <strong>{usd(growth("you"))}</strong>; the model’s became <strong>{usd(growth("model"))}</strong>; the bond market’s <strong>{usd(growth("agg"))}</strong>. Over five months anyone can win: the rule’s point is to be steady over hundreds of them.</p>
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
