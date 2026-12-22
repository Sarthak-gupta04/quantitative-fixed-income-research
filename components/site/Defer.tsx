"use client";

import { startTransition, useEffect, useRef, useState, type ReactNode } from "react";

/** Fired on the wrapper when its chapter has been rendered in the browser (see MotionLayer). */
export const LIVE_EVENT = "site:chapter-live";

/**
 * A chapter that is sent as finished HTML but only made interactive when the reader nears it.
 *
 * On the server the chapter renders normally, so its text and figures are in the page from the
 * first paint. In the browser the wrapper first hydrates empty (React keeps the server HTML as is
 * and skips the chapter's components), and renders the chapter once it is within a screen or two
 * of view, or as soon as the reader touches or focuses it. Hydrating every chapter on load was
 * the main cost on phones: one long burst of script while the page could not respond. A chapter
 * that wakes by scrolling renders as a transition, in slices the browser can interrupt.
 *
 * After a client-side navigation there is no server HTML to keep, so the chapter renders at once.
 */
export function Defer({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(() => typeof window === "undefined" || !document.querySelector(`[data-defer="${id}"]`)?.firstChild);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (live) { el.dispatchEvent(new CustomEvent(LIVE_EVENT, { bubbles: true })); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); startTransition(() => setLive(true)); }
    }, { rootMargin: "600px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [live]);

  const wake = live ? undefined : () => setLive(true);
  if (live) return <div ref={ref} className="defer" data-defer={id}>{children}</div>;
  return <div ref={ref} className="defer" data-defer={id} onPointerDown={wake} onFocus={wake} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />;
}
