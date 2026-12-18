import Link from "next/link";
import { getRoute } from "@/lib/config/page-metadata";
import { selectPriceDisplay } from "@/lib/formatting/price";

type PriceDisplayProps = Readonly<{
  /** CAD integer cents, or `undefined` when no price has been confirmed. */
  priceCents?: number | undefined;
}>;

/**
 * A Service price (Feature Spec 03; Requirements 3.3, 3.4 and 3.8; design
 * Property 7).
 *
 * With a price it renders the `en-CA` CAD value from the shared formatter.
 * Without one it renders the Price_Enquiry_Message as a link to `/contact`.
 * The visible text is the exported `PRICE_ENQUIRY_MESSAGE` (selected by
 * `selectPriceDisplay`), and the destination comes separately from
 * `getRoute()`, so neither is hard-coded here.
 */
export function PriceDisplay({ priceCents }: PriceDisplayProps) {
  const display = selectPriceDisplay(priceCents);
  if (display.kind === "price") {
    return <span>{display.text}</span>;
  }
  return (
    <Link href={getRoute("/contact").path} className="text-link">
      {display.text}
    </Link>
  );
}
