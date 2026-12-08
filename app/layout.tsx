import type { Metadata } from "next";
import { Geist, Geist_Mono, IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";

// Story site (/): editorial serif for reading, a plain sans for interface and charts, a mono for small labels.
const serif = Newsreader({ subsets: ["latin"], variable: "--font-serif", axes: ["opsz"], style: ["normal", "italic"], display: "swap" });
const ui = IBM_Plex_Sans({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const data = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-data", weight: ["400", "500"], display: "swap", preload: false });
// Full research dashboard (/research) keeps its original faces; not preloaded on the story page.
const geist = Geist({ subsets: ["latin"], variable: "--font-sans", preload: false });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", preload: false });

const TITLE = "A bond rule, tested honestly — Sarthak Gupta";
const DESCRIPTION = "An interactive look at a monthly U.S. Treasury rule: what it did in every crisis since 2004, what it did not do, and a lab to test it yourself.";

export const metadata: Metadata = {
  metadataBase: new URL("https://quantitative-fixed-income-research.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, type: "article", url: "/", siteName: "Bond rule, tested" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

// Before the first paint: the saved light/dark choice (none = follow the system), and the reading
// level from ?mode=expert|plain or the saved choice (default Plain English).
const HEAD_SCRIPT = `(function(){var d=document.documentElement,m="simple";try{var t=localStorage.getItem("qfi-theme");if(t==="light"||t==="dark")d.setAttribute("data-theme",t)}catch(e){}try{var q=new URLSearchParams(location.search).get("mode");if(q==="expert"||q==="plain"||q==="simple"){m=q==="expert"?"expert":"simple";localStorage.setItem("qfi-mode",m)}else if(localStorage.getItem("qfi-mode")==="expert"){m="expert"}}catch(e){}d.setAttribute("data-mode",m)})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning
      className={`${serif.variable} ${ui.variable} ${data.variable} ${geist.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
