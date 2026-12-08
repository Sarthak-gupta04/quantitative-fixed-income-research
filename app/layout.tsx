import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL("https://quantitative-fixed-income-research.vercel.app"),
  title: "A bond rule, tested honestly — Sarthak Gupta",
  description: "An interactive look at a monthly U.S. Treasury rule: what it did in every crisis since 2004, what it did not do, and a lab to test it yourself.",
  openGraph: {
    title: "Fixed-Income Strategy & Risk Research — Sarthak Gupta",
    description: "Explore historical Treasury allocations, model decisions, risk and evidence in an interactive research experience.",
    type: "website",
    url: "/",
    siteName: "QFI / Research",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
