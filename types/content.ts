/**
 * Content types for the Feature Spec 03 public pages (nail-up-public-pages).
 *
 * Types only: like `types/homepage.ts`, this module holds no runtime code. Each
 * type is inferred from its Zod schema in `lib/validation/` and re-exported
 * here with `export type`, so importing from this module never brings Zod into
 * a client bundle. Tasks 6.2 to 6.5 add the Service, LookbookItem, Testimonial
 * and ArtistProfile types as their schemas are implemented.
 */
export type { PageImage, RecordImage } from "@/lib/validation/shared";
export type { Service } from "@/lib/validation/service";
export type { LookbookItem } from "@/lib/validation/lookbook-item";
export type { Testimonial } from "@/lib/validation/testimonial";
export type { ArtistProfile } from "@/lib/validation/artist-profile";
