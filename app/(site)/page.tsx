import type { ReactNode } from "react";
import { loadSiteData } from "@/lib/site-data";
import { ModeProvider, MotionLayer } from "@/components/site/ui";
import { Bonds, GuessFirst, Hero, Rule, TopBar } from "@/components/site/Opening";
import { Crises, Race } from "@/components/site/Results";
import { Worth } from "@/components/site/Worth";
import { Evidence, Honesty } from "@/components/site/Evidence";
import { History } from "@/components/site/History";
import { Game } from "@/components/site/Game";
import { Curve } from "@/components/site/Curve";
import { Lab } from "@/components/site/Lab";
import { Footer, Now, Sources } from "@/components/site/Closing";
import { Defer } from "@/components/site/Defer";

// Each chapter is sent as finished HTML and made interactive only as the reader nears it (Defer).
// No Suspense boundary around it: React would send large boundaries out of order and move them
// into place with scripts, which costs the phone an extra full layout while the page loads.
const Part = ({ id, children }: { id: string; children: ReactNode }) => <Defer id={`story-${id}`}>{children}</Defer>;

export default async function Page() {
  const data = await loadSiteData();
  return (
    <ModeProvider mode="simple">
    <div className="site">
      <MotionLayer />
      <a className="skip" href="#bonds">Skip to the story</a>
      <TopBar glossary={data.copy.glossary} />
      <main>
        <Hero data={data} />
        <Part id="bonds"><Bonds data={data} /></Part>
        <Part id="rule"><Rule data={data} /></Part>
        <Part id="guessfirst"><GuessFirst data={data} /></Part>
        <Part id="race"><Race data={data} /></Part>
        <Part id="crises"><Crises data={data} /></Part>
        <Part id="worth"><Worth data={data} /></Part>
        <Part id="honesty"><Honesty data={data} /></Part>
        <Part id="evidence"><Evidence data={data} /></Part>
        <Part id="history"><History data={data} /></Part>
        <Part id="game"><Game data={data} /></Part>
        <Part id="curve"><Curve data={data} /></Part>
        <Part id="lab"><Lab data={data} /></Part>
        <Part id="now"><Now data={data} /></Part>
        <Part id="sources"><Sources data={data} /></Part>
      </main>
      <Footer data={data} />
    </div>
    </ModeProvider>
  );
}
