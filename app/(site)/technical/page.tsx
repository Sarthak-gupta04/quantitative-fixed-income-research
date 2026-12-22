import type { ReactNode } from "react";
import type { Metadata } from "next";
import { loadSiteData } from "@/lib/site-data";
import { ModeProvider } from "@/components/site/ui";
import { Bonds, Rule, TopBar } from "@/components/site/Opening";
import { Crises, Race } from "@/components/site/Results";
import { Worth } from "@/components/site/Worth";
import { Evidence, Honesty } from "@/components/site/Evidence";
import { History } from "@/components/site/History";
import { Lab } from "@/components/site/Lab";
import { Footer, Now, Research, Sources } from "@/components/site/Closing";
import { TECHNICAL_NUMBERS, TECHNICAL_TITLES, TechnicalHero } from "@/components/site/Technical";
import { Defer } from "@/components/site/Defer";

const TITLE = "Technical report — A bond rule, tested honestly";
const DESCRIPTION = "The full detail behind the story: the rule as formulas, results net of costs, tests against simpler alternatives, Deflated Sharpe and overfitting checks, and a rebuilt history back to 1962.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/technical" },
  openGraph: { title: TITLE, description: DESCRIPTION, type: "article", url: "/technical", siteName: "Bond rule, tested" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

// Chapters hydrate as the reader nears them (see the story page).
const Part = ({ id, children }: { id: string; children: ReactNode }) => <Defer id={`report-${id}`}>{children}</Defer>;

// The same chapters as the story, at the expert reading level, in the order of a research paper.
// Every figure comes from the same saved research output, so the two pages cannot disagree.
export default async function TechnicalPage() {
  const data = await loadSiteData();
  return (
    <ModeProvider mode="expert" numbers={TECHNICAL_NUMBERS} titles={TECHNICAL_TITLES}>
      <div className="site technical">
        <a className="skip" href="#rule">Skip to the report</a>
        <TopBar technical glossary={data.copy.glossary} />
        <main>
          <TechnicalHero data={data} />
          <Part id="rule"><Rule data={data} /></Part>
          <Part id="bonds"><Bonds data={data} /></Part>
          <Part id="race"><Race data={data} /></Part>
          <Part id="crises"><Crises data={data} /></Part>
          <Part id="worth"><Worth data={data} /></Part>
          <Part id="evidence"><Evidence data={data} /></Part>
          <Part id="history"><History data={data} /></Part>
          <Part id="honesty"><Honesty data={data} /></Part>
          <Part id="now"><Now data={data} /></Part>
          <Part id="lab"><Lab data={data} /></Part>
          <Part id="research"><Research data={data} /></Part>
          <Part id="sources"><Sources data={data} /></Part>
        </main>
        <Footer data={data} />
      </div>
    </ModeProvider>
  );
}
