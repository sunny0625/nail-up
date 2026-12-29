import type { HowItWorksContent } from "@/types/homepage";
import { DemoNotice } from "./demo-notice";
import { HomeSection } from "./home-section";

type HowItWorksSectionProps = Readonly<{
  content: HowItWorksContent;
}>;

/**
 * Section 6: How It Works. The draft-process notice, then an ordered list of
 * the approved steps in one, two or four columns. The numeral is decorative
 * (`aria-hidden`) because the `<ol>` already conveys the order. No step promises
 * instant confirmation, availability or timing.
 */
export function HowItWorksSection({ content }: HowItWorksSectionProps) {
  return (
    <HomeSection
      headingId="home-how-it-works-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="ivory"
      width="content"
    >
      <DemoNotice notice={content.notice} />
      <ol className="mt-lg grid gap-y-lg md:grid-cols-2 md:gap-x-lg xl:grid-cols-4">
        {content.steps.map((step, index) => (
          <li key={step.title} className="border-t border-espresso/15 pt-md">
            <span aria-hidden="true" className="block font-serif text-4xl text-plum">
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3 className="mt-sm font-serif text-2xl">{step.title}</h3>
            <p className="mt-xs text-base">{step.description}</p>
          </li>
        ))}
      </ol>
    </HomeSection>
  );
}
