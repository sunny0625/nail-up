import Link from "next/link";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";

const { name } = businessConfig.facts;

/**
 * The exact empty-state message (approved copy). The studio name comes from
 * Business_Config rather than being re-typed (Requirement 2.8).
 */
export const EMPTY_CATALOGUE_MESSAGE = `The ${name} service menu, prices and durations are awaiting business confirmation.`;

/** The exact visible label of the empty-state contact link (approved copy). */
export const EMPTY_CATALOGUE_LINK_LABEL = `Contact ${name}`;

/**
 * Shown in place of the category sections when no Service is published
 * (Requirement 3.12): the awaiting-confirmation message and a link to the
 * Contact page, whose destination comes from `getRoute()`.
 */
export function EmptyCatalogue() {
  return (
    <div className="py-lg">
      <p>{EMPTY_CATALOGUE_MESSAGE}</p>
      <p className="mt-md">
        <Link href={getRoute("/contact").path} className="text-link">
          {EMPTY_CATALOGUE_LINK_LABEL}
        </Link>
      </p>
    </div>
  );
}
