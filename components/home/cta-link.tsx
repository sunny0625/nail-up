import Link from "next/link";
import type { InternalLink } from "@/types/homepage";

export type CtaLinkVariant = "primary" | "secondary" | "text";

type CtaLinkProps = Readonly<{
  link: InternalLink;
  /** Defaults to "primary". */
  variant?: CtaLinkVariant;
  /**
   * Button variants only: `text-xs` below 768px so a long label stays on one
   * line in a 375px viewport (design: "Overflow and overlap safety").
   */
  compact?: boolean;
}>;

// Full literal class names keep Tailwind's source scan able to generate them.
const variantClasses: Record<CtaLinkVariant, string> = {
  primary: "button-primary text-sm",
  secondary: "button-secondary text-sm",
  text: "text-link",
};

const compactClasses: Record<CtaLinkVariant, string> = {
  primary: "button-primary text-xs md:text-sm",
  secondary: "button-secondary text-xs md:text-sm",
  text: "text-link",
};

/**
 * Homepage call-to-action for internal routes only, rendered with `next/link`.
 * Hover and focus styles come from the Foundation button utilities, the
 * `text-link` utility and the global focus ring. External links (Instagram)
 * use a plain `<a>` in their section instead.
 */
export function CtaLink({ link, variant = "primary", compact = false }: CtaLinkProps) {
  return (
    <Link href={link.href} className={(compact ? compactClasses : variantClasses)[variant]}>
      {link.label}
    </Link>
  );
}
