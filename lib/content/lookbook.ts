import { LOOKBOOK_ITEM_RECORDS } from "@/lib/content/sources/lookbook-items";
import { LookbookItemSchema, type LookbookItem } from "@/lib/validation/lookbook-item";

/**
 * LookbookItem Data_Access_Layer (Feature Spec 03, nail-up-public-pages;
 * design: "Data_Access_Layer validation rule", "Supabase-replacement
 * contract"; Requirements 2.2 to 2.7 and 2.10).
 *
 * The only module pages use to obtain Lookbook items. It reads the in-code
 * Content_Source today; a later spec can back it with Supabase without
 * changing this signature. It makes no network request, reads no
 * environment variable and uses no database client.
 */

const CONTENT_TYPE = "LookbookItem";

/** The record's id for error messages, or `<unknown>` when it has none. */
function recordIdOf(record: unknown): string {
  if (typeof record === "object" && record !== null && "id" in record && typeof record.id === "string") {
    return record.id;
  }
  return "<unknown>";
}

/**
 * Every published Lookbook item, in Content_Source (display) order.
 *
 * 1. Reads all source records, published and unpublished alike.
 * 2. Parses every record; the first invalid record throws an error naming
 *    the content type, the record id and the failing field path.
 * 3. Only then keeps `published === true`, preserving source order.
 */
export async function getLookbookItems(): Promise<readonly LookbookItem[]> {
  const records: readonly unknown[] = LOOKBOOK_ITEM_RECORDS;
  const parsed: LookbookItem[] = [];
  for (const record of records) {
    const result = LookbookItemSchema.safeParse(record);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      throw new Error(
        `${CONTENT_TYPE} validation failed for record "${recordIdOf(record)}": ${firstIssue.path.join(".")} — ${firstIssue.message}`,
      );
    }
    parsed.push(result.data);
  }
  return parsed.filter((item) => item.published);
}
