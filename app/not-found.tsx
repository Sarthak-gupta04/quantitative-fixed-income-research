import type { Metadata } from "next";
import Link from "next/link";
import "./(site)/site.css";

export const metadata: Metadata = { title: "Page not found — Bond rule, tested", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="site missing" id="top">
      <div className="wrap">
        <p className="kicker"><span className="chapter-n">404</span><span>Page not found</span></p>
        <h1 className="hero-title">There is no page at this address.</h1>
        <p className="missing-text">
          It may be an old link: the research dashboard now lives in the technical report’s appendix. Everything else is on two pages.
        </p>
        <ul className="missing-links">
          <li><Link className="button primary" href="/">The story, in plain English</Link></li>
          <li><Link className="button" href="/technical">The technical report</Link></li>
          <li><Link className="button" href="/technical/appendix">Appendix: research dashboard</Link></li>
        </ul>
      </div>
    </main>
  );
}
