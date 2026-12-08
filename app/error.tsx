"use client";

export default function ResearchError({ reset }: { reset: () => void }) {
  return <main style={{ maxWidth: 640, margin: "0 auto", padding: "100px 24px", fontFamily: "var(--font-sans), sans-serif" }}><p>QFI / Research</p><h1>This page couldn’t load.</h1><p>Try loading the saved snapshot again. No research calculations or data have been changed.</p><button type="button" onClick={reset}>Try again</button></main>;
}
