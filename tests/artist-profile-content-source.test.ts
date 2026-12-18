import { describe, expect, it } from "vitest";
import { ARTIST_PROFILE_RECORD } from "@/lib/content/sources/artist-profile";

/*
 * Content_Source test for the Artist_Profile (task 7.4; Requirement 7.4).
 * Until the business supplies them, the real record holds none of the seven
 * optional fields, so the About page renders the Awaiting_Confirmation_State
 * for each one instead of a fabricated value.
 */

const SEVEN_FIELDS = [
  "name",
  "biography",
  "qualifications",
  "awards",
  "yearsOfExperience",
  "philosophy",
  "studioExperience",
] as const;

describe("Artist_Profile Content_Source", () => {
  it.each(SEVEN_FIELDS)("has no %s in the real record", (field) => {
    expect(ARTIST_PROFILE_RECORD).not.toHaveProperty(field);
  });
});
