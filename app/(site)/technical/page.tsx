import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { loadSiteData } from "@/lib/site-data";
import { ModeProvider } from "@/components/site/ui";
import { Bonds, Rule, TopBar } from "@/components/site/Opening";
import { Crises, Race } from "@/components/site/Results";
import { Worth } from "@/components/site/Worth";
import { Evidence, Honesty } from "@/components/site/Evidence";
import { History } from "@/components/site/History";
import { Lab } from "@/components/site/Lab";
import { Footer, GlossaryButton, Now, Research, Sources } from "@/components/site/Closing";
import { TECHNICAL_NUMBERS, TECHNICAL_TITLES, TechnicalHero } from "@/components/site/Technical";

const TITLE = "Technical report — A bond rule, tested honestly";
const DESCRIPTION = "The full detail behind the story: the rule as formulas, results net of costs, tests against simpler alternatives, Deflated Sharpe and overfitting checks, and a rebuilt history back to 1962.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/technical" },
  openGraph: { title: TITLE, description: DESCRIPTION, type: "article", url: "/technical", siteName: "Bond rule, tested" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const Part = ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense>;

// The same chapters as the story, at the expert reading level, in the order of a research paper.
// Every figure comes from the same saved research output, so the two pages cannot disagree.
export default async function TechnicalPage() {
  const data = await loadSiteData();
  return (
    <ModeProvider mode="expert" numbers={TECHNICAL_NUMBERS} titles={TECHNICAL_TITLES}>
      <div className="site technical">
        <a className="skip" href="#rule">Skip to the report</a>
        <TopBar technical />
        <main>
          <TechnicalHero data={data} />
          <Part><Rule data={data} /></Part>
          <Part><Bonds data={data} /></Part>
          <Part><Race data={data} /></Part>
          <Part><Crises data={data} /></Part>
          <Part><Worth data={data} /></Part>
          <Part><Evidence data={data} /></Part>
          <Part><History data={data} /></Part>
          <Part><Honesty data={data} /></Part>
          <Part><Now data={data} /></Part>
          <Part><Lab data={data} /></Part>
          <Part><Research data={data} /></Part>
          <Part><Sources data={data} /></Part>
        </main>
        <Footer data={data} />
        <GlossaryButton data={data} />
      </div>
    </ModeProvider>
  );
}
