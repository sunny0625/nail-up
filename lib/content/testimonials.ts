import { TESTIMONIAL_RECORDS } from "@/lib/content/sources/testimonials";
import { TestimonialSchema, type Testimonial } from "@/lib/validation/testimonial";

/**
 * Testimonial Data_Access_Layer (Feature Spec 03, nail-up-public-pages;
 * design: "Data_Access_Layer validation rule", "Supabase-replacement
 * contract"; Requirements 2.2 to 2.7, 2.10, 2.11 and 2.12).
 *
 * The only module pages use to obtain Testimonials. It reads the in-code
 * Content_Source today; a later spec can back it with Supabase without
 * changing this signature. It makes no network request, reads no
 * environment variable and uses no database client.
 *
 * "No genuine testimonial exists today" (Requirements 6.9 and 6.11) is not a
 * runtime check here; it is enforced by the Content_Source test (task 7.4).
 */

const CONTENT_TYPE = "Testimonial";

/** The record's id for error messages, or `<unknown>` when it has none. */
function recordIdOf(record: unknown): string {
  if (typeof record === "object" && record !== null && "id" in record && typeof record.id === "string") {
    return record.id;
  }
  return "<unknown>";
}

/**
 * Every published Testimonial, in Content_Source order. The Love Notes page
 * splits featured from remaining records itself.
 *
 * 1. Reads all source records, published and unpublished alike.
 * 2. Parses every record, including the Permission_Coverage refinement; the
 *    first invalid record throws an error naming the content type, the
 *    record id and the failing field path.
 * 3. Only then keeps `published === true`, preserving source order.
 */
export async function getTestimonials(): Promise<readonly Testimonial[]> {
  const records: readonly unknown[] = TESTIMONIAL_RECORDS;
  const parsed: Testimonial[] = [];
  for (const record of records) {
    const result = TestimonialSchema.safeParse(record);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      throw new Error(
        `${CONTENT_TYPE} validation failed for record "${recordIdOf(record)}": ${firstIssue.path.join(".")} — ${firstIssue.message}`,
      );
    }
    parsed.push(result.data);
  }
  return parsed.filter((testimonial) => testimonial.published);
}
