import { ServiceCategory, type Service } from "@/lib/validation/service";

/**
 * Service_Category display data (Feature Spec 03, nail-up-public-pages;
 * Requirement 3.1). Shared by the Services page and the About page's
 * Specialties section (task 15), so the labels are defined only here.
 *
 * The order comes from the schema's own `ServiceCategory` enum, which is the
 * fixed display order, so it cannot drift from validation. This module is for
 * Server Components only: it imports the Zod schema module at runtime.
 */

/** One of the five Service_Category values. */
export type ServiceCategoryValue = Service["category"];

/** The five categories in the fixed display order (Requirement 3.1). */
export const SERVICE_CATEGORY_ORDER: readonly ServiceCategoryValue[] = ServiceCategory.options;

/** Visible display label for each category, exactly as named in Requirement 3.1. */
export const SERVICE_CATEGORY_LABELS: Readonly<Record<ServiceCategoryValue, string>> = {
  "nail-extensions": "Nail Extensions",
  "signature-sets": "Signature Sets",
  "custom-nail-art": "Custom Nail Art",
  "maintenance-and-refills": "Maintenance and Refills",
  "removal-and-repairs": "Removal and Repairs",
};
