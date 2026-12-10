import { Suspense, type ReactNode } from "react";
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
import { Footer, GlossaryButton, Now, Research, Sources } from "@/components/site/Closing";

// Each chapter is its own Suspense boundary. Nothing here suspends, so the server still sends
// the whole page, but the browser can hydrate it chapter by chapter and stay responsive
// between them instead of in one long task.
const Part = ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense>;

export default async function Page() {
  const data = await loadSiteData();
  return (
    <ModeProvider mode="simple">
    <div className="site">
      <MotionLayer />
      <a className="skip" href="#bonds">Skip to the story</a>
      <TopBar />
      <main>
        <Hero data={data} />
        <Part><Bonds data={data} /></Part>
        <Part><Rule data={data} /></Part>
        <Part><GuessFirst data={data} /></Part>
        <Part><Race data={data} /></Part>
        <Part><Crises data={data} /></Part>
        <Part><Worth data={data} /></Part>
        <Part><Honesty data={data} /></Part>
        <Part><Evidence data={data} /></Part>
        <Part><History data={data} /></Part>
        <Part><Game data={data} /></Part>
        <Part><Curve data={data} /></Part>
        <Part><Lab data={data} /></Part>
        <Part><Now data={data} /></Part>
        <Part><Research data={data} /></Part>
        <Part><Sources data={data} /></Part>
      </main>
      <Footer data={data} />
      <GlossaryButton data={data} />
    </div>
    </ModeProvider>
  );
}
