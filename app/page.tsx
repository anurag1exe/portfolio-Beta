import GlassHero from "@/components/glass-hero";
import About from "@/components/sections/about";
import Skills from "@/components/sections/skills";
import Work from "@/components/sections/work";
import Experiments from "@/components/sections/experiments";
import Contact from "@/components/sections/contact";

/* Set to true to show the Experiments section again (add real entries to the EXPERIMENTS array in components/sections/experiments.tsx first) */
const SHOW_EXPERIMENTS = false;

export default function Home() {
  return (
    <>
      {/* Hero - untouched, encapsulated in its own 100dvh container
          at the top of the document. */}
      <GlassHero />

      {/* Everything below the fold, stacked vertically in normal
          document flow. */}
      <div className="page-flow">
        <About />
        <Skills />
        <Work />
        {SHOW_EXPERIMENTS && <Experiments />}
        <Contact sectionNumber={SHOW_EXPERIMENTS ? "05" : "04"} />
      </div>
    </>
  );
}
