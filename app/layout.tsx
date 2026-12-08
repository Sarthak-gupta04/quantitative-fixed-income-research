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

// Applies a saved light/dark choice before the first paint. With no saved choice the page follows the system setting.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("qfi-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning
      className={`${serif.variable} ${ui.variable} ${data.variable} ${geist.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
