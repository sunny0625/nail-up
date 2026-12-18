/**
 * Service price formatting (Feature Spec 03, nail-up-public-pages;
 * Requirements 3.3, 3.4, 3.8 and 3.9; design Property 7).
 *
 * Prices are stored as integer CAD cents. This module is pure: it holds no
 * route or link. The component that renders the Price_Enquiry_Message takes its
 * `/contact` destination from `getRoute("/contact").path`, so the text and the
 * destination stay separate.
 */

const CAD_FORMATTER = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

/**
 * The Price_Enquiry_Message text shown in place of a price that has not been
 * supplied. The exact wording is not fixed by the requirements or design; it
 * is recorded as an assumption for review (tasks.md, task 5.2). It contains no
 * price, figure or currency symbol.
 */
export const PRICE_ENQUIRY_MESSAGE = "Contact Nail Up for pricing.";

/**
 * Formats a non-negative integer number of CAD cents for the `en-CA` locale,
 * for example 12500 → "$125.00".
 *
 * @throws RangeError if `priceCents` is not a non-negative integer. The
 * Service schema rejects such values, so this signals a programming error.
 */
export function formatPriceCents(priceCents: number): string {
  if (!Number.isInteger(priceCents) || priceCents < 0) {
    throw new RangeError(`Price must be a non-negative integer number of cents, received ${priceCents}.`);
  }
  return CAD_FORMATTER.format(priceCents / 100);
}

/** What to show for a Service price: the formatted price, or the enquiry message. */
export type PriceDisplay =
  | Readonly<{ kind: "price"; text: string }>
  | Readonly<{ kind: "enquiry"; text: typeof PRICE_ENQUIRY_MESSAGE }>;

/**
 * Selects the price display for a Service (Requirements 3.3 and 3.4). An absent
 * price selects the Price_Enquiry_Message; the caller renders it as a link to
 * `/contact` (Requirement 3.8).
 */
export function selectPriceDisplay(priceCents: number | undefined): PriceDisplay {
  if (priceCents === undefined) {
    return { kind: "enquiry", text: PRICE_ENQUIRY_MESSAGE };
  }
  return { kind: "price", text: formatPriceCents(priceCents) };
}
