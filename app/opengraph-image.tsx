import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadSiteData } from "@/lib/site-data";

// The card shown when the site is shared (LinkedIn, Slack, WhatsApp, X).
// It is drawn from the same data and copy as the page, in the page's editorial type.
export const alt = "Bond rule, tested: a monthly rule for U.S. government bonds, tested on 2004–2026 data. Chart of what $10,000 became with the rule, the bond market and short-term bonds.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (file: string) => readFile(join(process.cwd(), "assets/og-fonts", file));
const [serif, serifItalic, sans, sansMedium, mono] = await Promise.all([
  font("newsreader-latin-400-normal.woff"),
  font("newsreader-latin-400-italic.woff"),
  font("ibm-plex-sans-latin-400-normal.woff"),
  font("ibm-plex-sans-latin-500-normal.woff"),
  font("ibm-plex-mono-latin-400-normal.woff"),
]);

const PAPER = "#f7f3ec", INK = "#1a1814", MUTED = "#565046", FAINT = "#716a5d", LINE = "#dcd4c6";
const LINES = [
  { key: "shy", label: "Short bonds", color: "#8a8275", width: 2 },
  { key: "agg", label: "Bond market", color: "#d4561c", width: 2.5 },
  { key: "strategy", label: "The rule", color: "#1d5fb0", width: 4 },
] as const;

const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const text = (c: unknown): string => (typeof c === "string" ? c : (c as { simple: string }).simple);

export default async function Image() {
  const data = await loadSiteData();
  const { hero, person } = data.copy;
  const { series, dates } = data.alternatives;

  // Chart geometry: a 360 x 300 plot with room on the right for end labels.
  const W = 360, H = 300;
  const values = Object.fromEntries(LINES.map(l => [l.key, series.find(s => s.key === l.key)!.growth])) as Record<string, number[]>;
  const all = Object.values(values).flat();
  const lo = Math.floor(Math.min(...all) / 1000) * 1000, hi = Math.ceil(Math.max(...all) / 2000) * 2000;
  const x = (i: number) => (i / (dates.length - 1)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const ends = LINES.map(l => ({ ...l, end: values[l.key][values[l.key].length - 1] }))
    .sort((a, b) => b.end - a.end);
  // Spread end labels so they never overlap.
  const labelY: number[] = [];
  ends.forEach((e, i) => { const want = y(e.end) - 11; labelY.push(i ? Math.max(want, labelY[i - 1] + 40) : want); });
  const startYear = data.meta.start.slice(0, 4), endYear = data.meta.end.slice(0, 4);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK, padding: "44px 60px 40px", fontFamily: "Plex Sans" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", borderBottom: `2px solid ${INK}`, paddingBottom: 14 }}>
          <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 34, letterSpacing: -0.5 }}>
            <span>Bond rule,&nbsp;</span><span style={{ fontStyle: "italic" }}>tested</span>
          </div>
          <div style={{ display: "flex", fontFamily: "Plex Mono", fontSize: 16, letterSpacing: 2, color: MUTED }}>
            U.S. TREASURIES · {startYear}–{endYear}
          </div>
        </div>

        <div style={{ display: "flex", flex: 1, marginTop: 30, gap: 44 }}>
          <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
            <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 50, lineHeight: 1.06, letterSpacing: -1 }}>{text(hero.headline)}</div>
            <div style={{ display: "flex", marginTop: "auto", gap: 16 }}>
              {hero.proof.map((p, i) => (
                <div key={p.label} style={{ display: "flex", flexDirection: "column", borderTop: `1px solid ${LINE}`, paddingTop: 10, width: [184, 150, 210][i] }}>
                  <span style={{ fontFamily: "Plex Mono", fontSize: 12, letterSpacing: 1, color: FAINT, textTransform: "uppercase" }}>{p.label}</span>
                  <span style={{ fontFamily: "Newsreader", fontSize: 40, lineHeight: 1.1, marginTop: 4 }}>{p.value}</span>
                  <span style={{ fontSize: 15, color: MUTED, marginTop: 2 }}>{p.context}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <span style={{ fontFamily: "Plex Sans", fontWeight: 500, fontSize: 18 }}>What $10,000 became</span>
            <span style={{ fontSize: 14, color: FAINT, marginTop: 2 }}>Monthly, {startYear}–{endYear}, after trading costs</span>
            <div style={{ display: "flex", position: "relative", width: W + 116, height: H, marginTop: 22 }}>
              <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
                <path d={`M0 ${y(10000).toFixed(1)} H${W}`} stroke={FAINT} strokeWidth={1} strokeDasharray="2 5" />
                <path d={`M0 ${H - 0.5} H${W}`} stroke={LINE} strokeWidth={1} />
                {LINES.map(l => <path key={l.key} d={path(values[l.key])} fill="none" stroke={l.color} strokeWidth={l.width} strokeLinejoin="round" strokeLinecap="round" />)}
              </svg>
              {ends.map((e, i) => (
                <div key={e.key} style={{ position: "absolute", left: W + 12, top: labelY[i], display: "flex", flexDirection: "column" }}>
                  <span style={{ fontFamily: "Plex Mono", fontSize: 17, color: INK }}>{usd(e.end)}</span>
                  <span style={{ fontSize: 13, color: e.key === "shy" ? FAINT : e.color }}>{e.label}</span>
                </div>
              ))}
              <span style={{ position: "absolute", left: 0, top: y(10000) + 4, fontFamily: "Plex Mono", fontSize: 12, color: FAINT }}>$10,000</span>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 26, fontSize: 17, color: MUTED }}>
          <span>By {person.name}</span>
          <span>Interactive research · Plain English and Expert readings · Historical, not advice</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Newsreader", data: serif, style: "normal", weight: 400 },
        { name: "Newsreader", data: serifItalic, style: "italic", weight: 400 },
        { name: "Plex Sans", data: sans, style: "normal", weight: 400 },
        { name: "Plex Sans", data: sansMedium, style: "normal", weight: 500 },
        { name: "Plex Mono", data: mono, style: "normal", weight: 400 },
      ],
    },
  );
}
