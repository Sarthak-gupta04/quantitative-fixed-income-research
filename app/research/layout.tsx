import type { Metadata } from "next";
import "../globals.css";
import "../research-experience.css";
import "../research-editorial.css";

export const metadata: Metadata = {
  title: "Full research dashboard — Fixed-Income Strategy & Risk Research",
  description: "Every saved table, chart and diagnostic behind the fixed-income momentum and volatility research.",
};

export default function ResearchLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
