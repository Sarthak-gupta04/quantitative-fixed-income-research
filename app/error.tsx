"use client";

import Link from "next/link";
import "./(site)/site.css";

export default function PageError({ reset }: { reset: () => void }) {
  return (
    <main className="site missing" id="top">
      <div className="wrap">
        <p className="kicker"><span>Something went wrong</span></p>
        <h1 className="hero-title">This page could not load.</h1>
        <p className="missing-text">Nothing was changed: every figure comes from saved research files. Try again, or start from the story.</p>
        <ul className="missing-links">
          <li><button type="button" className="button primary" onClick={reset}>Try again</button></li>
          <li><Link className="button" href="/">The story</Link></li>
        </ul>
      </div>
    </main>
  );
}
