import type { ArtistProfile } from "@/lib/validation/artist-profile";

/**
 * Artist_Profile Content_Source (Feature Spec 03, nail-up-public-pages;
 * design: Data Models, ArtistProfile; Requirements 7.2 and 7.4).
 *
 * TEMPORARY CONTENT, see docs/ASSUMPTIONS.md. The single Artist_Profile
 * record has every field absent: the artist name, biography, qualifications,
 * awards, years of experience, philosophy, studio experience and photograph
 * are all awaiting business confirmation and are never invented. The About
 * page renders the Awaiting_Confirmation_State for each absent field.
 *
 * Content authors add a field only when the business supplies it, and never
 * as an empty string or empty list.
 *
 * Pages never import this module directly; they use the Data_Access_Layer.
 */
export const ARTIST_PROFILE_RECORD: ArtistProfile = {};
