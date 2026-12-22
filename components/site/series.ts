"use client";

import { useEffect, useState } from "react";
import type { ChapterSeries, SeriesName } from "@/lib/site-data";

const pending = new Map<SeriesName, Promise<unknown>>();
const ready = new Map<SeriesName, unknown>();

function load(name: SeriesName) {
  let p = pending.get(name);
  if (!p) {
    p = fetch(`/series/${name}`)
      .then(r => { if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.json(); })
      .then(v => { ready.set(name, v); return v; })
      .catch(err => { pending.delete(name); throw err; });
    pending.set(name, p);
  }
  return p;
}

/**
 * A chapter's chart series (see ChapterSeries in lib/site-data.ts), fetched once and shared.
 * Null until it arrives: chapters draw their charts only in the browser, so nothing else waits on it.
 */
export function useSeries<K extends SeriesName>(name: K): ChapterSeries[K] | null {
  const [value, setValue] = useState(() => (ready.get(name) as ChapterSeries[K] | undefined) ?? null);
  useEffect(() => {
    if (value) return;
    let on = true;
    load(name).then(v => { if (on) setValue(v as ChapterSeries[K]); }, () => {});
    return () => { on = false; };
  }, [name, value]);
  return value;
}
