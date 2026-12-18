import { ARTIST_PROFILE_RECORD } from "@/lib/content/sources/artist-profile";
import { ArtistProfileSchema, type ArtistProfile } from "@/lib/validation/artist-profile";

/**
 * ArtistProfile Data_Access_Layer (Feature Spec 03, nail-up-public-pages;
 * design: "Data_Access_Layer validation rule", "Supabase-replacement
 * contract"; Requirements 2.2 to 2.5, 2.7, 2.10 and 7.2).
 *
 * The only module pages use to obtain the Artist_Profile. It reads the
 * in-code Content_Source today; a later spec can back it with Supabase
 * without changing this signature. It makes no network request, reads no
 * environment variable and uses no database client.
 *
 * ArtistProfile is a single record with no `id` and no `published` field,
 * so it is parsed and returned directly: there is no publication filtering
 * and no list ordering. A validation error therefore always names the
 * record id `<unknown>`.
 */

const CONTENT_TYPE = "ArtistProfile";

/**
 * The parsed singleton Artist_Profile. Throws an error naming the content
 * type, record id `<unknown>` and the failing field path if the record is
 * invalid.
 */
export async function getArtistProfile(): Promise<ArtistProfile> {
  const result = ArtistProfileSchema.safeParse(ARTIST_PROFILE_RECORD);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw new Error(
      `${CONTENT_TYPE} validation failed for record "<unknown>": ${firstIssue.path.join(".")} — ${firstIssue.message}`,
    );
  }
  return result.data;
}
