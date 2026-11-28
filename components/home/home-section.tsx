import type { ReactNode } from "react";
import { PageContainer, type PageContainerWidth } from "@/components/layout/page-container";

/** Split layouts: a lead column (eyebrow, heading, `lead`) and a second column (`children`). */
export type SplitPreset = "half" | "wide-lead" | "offset" | "narrow-lead";

export type HomeSectionBand = "ivory" | "cream" | "blush" | "champagne";

type HomeSectionProps = Readonly<{
  /** Unique id for the heading; the section is labelled by it. */
  headingId: string;
  eyebrow: string;
  /** Required: every homepage section has an accessible heading. */
  heading: string;
  /** Heading level. Defaults to 2; only the Hero passes 1. */
  level?: 1 | 2;
  /** h2 size. Ignored when `level` is 1. */
  size?: "standard" | "display";
  band: HomeSectionBand;
  width: PageContainerWidth;
  /** Top hairline, used where two bands of the same colour meet. */
  rule?: boolean;
  /** Default "start"; centred sections use "center". */
  align?: "start" | "center";
  /** Default "stacked". */
  layout?: "stacked" | SplitPreset;
  /** Split layouts only: rendered under the heading in the lead column. */
  lead?: ReactNode;
  /** Stacked: rendered below the header. Split: the second column. */
  children: ReactNode;
}>;

// Full literal class names keep Tailwind's source scan able to generate them.
const bandClasses: Record<HomeSectionBand, string> = {
  ivory: "bg-ivory",
  cream: "bg-cream",
  blush: "bg-blush",
  champagne: "bg-champagne",
};

const headingClasses = {
  hero: "font-serif text-5xl lg:text-6xl xl:text-7xl 2xl:text-8xl tracking-tight text-balance",
  display: "font-serif text-4xl md:text-6xl tracking-tight text-balance",
  standard: "font-serif text-4xl md:text-5xl tracking-tight text-balance",
} as const;

/** Column spans and vertical alignment per split preset (design: "HomeSection props and layouts"). */
const splitClasses: Record<SplitPreset, { grid: string; lead: string; second: string }> = {
  half: { grid: "md:items-center", lead: "md:col-span-6", second: "md:col-span-6 md:col-start-7" },
  "wide-lead": { grid: "md:items-end", lead: "md:col-span-7", second: "md:col-span-4 md:col-start-9" },
  offset: { grid: "md:items-end", lead: "md:col-span-6", second: "md:col-span-5 md:col-start-8" },
  "narrow-lead": { grid: "md:items-start", lead: "md:col-span-5", second: "md:col-span-6 md:col-start-7" },
};

/**
 * One homepage band: a full-width `<section>` labelled by its heading, with its
 * content inside the Foundation PageContainer. It always renders the eyebrow and
 * heading itself, so no section can exist without an associated heading.
 * Source order equals visual order at every width (no `order-*` utilities).
 */
export function HomeSection({
  headingId,
  eyebrow,
  heading,
  level = 2,
  size = "standard",
  band,
  width,
  rule = false,
  align = "start",
  layout = "stacked",
  lead,
  children,
}: HomeSectionProps) {
  const HeadingTag = level === 1 ? "h1" : "h2";
  const headingClass = level === 1 ? headingClasses.hero : headingClasses[size];

  const header = (
    <>
      <p className="editorial-label text-xs text-plum">{eyebrow}</p>
      <HeadingTag id={headingId} className={`mt-sm ${headingClass}`}>
        {heading}
      </HeadingTag>
    </>
  );

  const sectionClass = [bandClasses[band], rule ? "border-t border-espresso/15" : "", "py-xl md:py-2xl"]
    .filter(Boolean)
    .join(" ");

  return (
    <section aria-labelledby={headingId} className={sectionClass}>
      <PageContainer width={width}>
        <div className={align === "center" ? "text-center" : undefined}>
          {layout === "stacked" ? (
            <>
              {header}
              <div className="mt-lg">{children}</div>
            </>
          ) : (
            <div
              className={`grid gap-y-lg md:grid-cols-12 md:gap-x-md lg:gap-x-lg ${splitClasses[layout].grid}`}
            >
              <div className={splitClasses[layout].lead}>
                {header}
                {lead}
              </div>
              <div className={splitClasses[layout].second}>{children}</div>
            </div>
          )}
        </div>
      </PageContainer>
    </section>
  );
}
