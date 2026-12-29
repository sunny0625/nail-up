import type { ReactNode } from "react";
import { PageContainer } from "@/components/layout/page-container";

type PageHeaderProps = Readonly<{
  /** Uppercase editorial eyebrow label shown above the heading. */
  eyebrow: string;
  /** The page's only `h1` (Requirement 1.6). */
  heading: string;
  /** Optional introduction below the heading. */
  intro?: ReactNode;
}>;

/**
 * Shared header for the five public pages (Requirement 1.3): an eyebrow, the
 * page's `h1` and an optional introduction. It uses the same eyebrow and
 * heading pattern as the homepage sections and the Foundation placeholder
 * page.
 *
 * It renders inside the public layout's `<main>`, so the `<header>` here is a
 * plain grouping element, not the site banner landmark, and the page adds no
 * landmark of its own.
 */
export function PageHeader({ eyebrow, heading, intro }: PageHeaderProps) {
  return (
    <header>
      <PageContainer width="content">
        <div className="py-xl md:py-2xl">
          <p className="editorial-label text-xs text-plum">{eyebrow}</p>
          <h1 className="mt-sm font-serif text-4xl md:text-6xl tracking-tight text-balance">{heading}</h1>
          {intro ? <div className="mt-md text-lg">{intro}</div> : null}
        </div>
      </PageContainer>
    </header>
  );
}
