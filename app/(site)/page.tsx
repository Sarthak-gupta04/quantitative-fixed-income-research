import { loadSiteData } from "@/lib/site-data";
import { ModeProvider } from "@/components/site/ui";
import { Bonds, GuessFirst, Hero, Rule, TopBar } from "@/components/site/Opening";
import { Crises, Race } from "@/components/site/Results";
import { Worth } from "@/components/site/Worth";
import { Evidence, Honesty } from "@/components/site/Evidence";
import { Game } from "@/components/site/Game";
import { Curve } from "@/components/site/Curve";
import { Lab } from "@/components/site/Lab";
import { Footer, GlossaryButton, Now, Research, Sources } from "@/components/site/Closing";

export default async function Page() {
  const data = await loadSiteData();
  return (
    <ModeProvider>
      <div className="site">
        <a className="skip" href="#bonds">Skip to the story</a>
        <TopBar />
        <main>
          <Hero data={data} />
          <Bonds data={data} />
          <Rule data={data} />
          <GuessFirst data={data} />
          <Race data={data} />
          <Crises data={data} />
          <Worth data={data} />
          <Honesty data={data} />
          <Evidence data={data} />
          <Game data={data} />
          <Curve data={data} />
          <Lab data={data} />
          <Now data={data} />
          <Research data={data} />
          <Sources data={data} />
        </main>
        <Footer data={data} />
        <GlossaryButton data={data} />
      </div>
    </ModeProvider>
  );
}
