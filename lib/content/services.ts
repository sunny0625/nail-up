import { SERVICE_RECORDS } from "@/lib/content/sources/services";
import { ServiceCategory, ServiceSchema, type Service } from "@/lib/validation/service";

/**
 * Service Data_Access_Layer (Feature Spec 03, nail-up-public-pages; design:
 * "Data_Access_Layer validation rule", "Supabase-replacement contract";
 * Requirements 2.2 to 2.7, 2.10 and 3.1).
 *
 * The only module pages use to obtain Services. It reads the in-code
 * Content_Source today; a later spec can back it with Supabase without
 * changing this signature. It makes no network request, reads no
 * environment variable and uses no database client.
 */

const CONTENT_TYPE = "Service";

/** Fixed display order of the five Service_Categories (Requirement 3.1), taken from the enum itself. */
const CATEGORY_ORDER: readonly string[] = Object.values(ServiceCategory.enum);

/** The record's id for error messages, or `<unknown>` when it has none. */
function recordIdOf(record: unknown): string {
  if (typeof record === "object" && record !== null && "id" in record && typeof record.id === "string") {
    return record.id;
  }
  return "<unknown>";
}

/**
 * Every published Service, in the fixed category order.
 *
 * 1. Reads all source records, published and unpublished alike.
 * 2. Parses every record; the first invalid record throws an error naming
 *    the content type, the record id and the failing field path.
 * 3. Only then keeps `published === true` and orders by category. Records
 *    within one category keep their source order (the sort is stable).
 */
export async function getServices(): Promise<readonly Service[]> {
  const records: readonly unknown[] = SERVICE_RECORDS;
  const parsed: Service[] = [];
  for (const record of records) {
    const result = ServiceSchema.safeParse(record);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      throw new Error(
        `${CONTENT_TYPE} validation failed for record "${recordIdOf(record)}": ${firstIssue.path.join(".")} — ${firstIssue.message}`,
      );
    }
    parsed.push(result.data);
  }
  return parsed
    .filter((service) => service.published)
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
}
