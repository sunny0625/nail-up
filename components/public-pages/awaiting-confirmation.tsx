import { AWAITING_CONFIRMATION_TEXT } from "@/lib/formatting/awaiting-confirmation";

type AwaitingConfirmationProps = Readonly<{
  /** "span" inside running text or a list item; "p" as its own block. Defaults to "p". */
  as?: "span" | "p";
}>;

/**
 * The Awaiting_Confirmation_State: the fixed text "Awaiting business
 * confirmation", rendered wherever an optional business fact is absent
 * (Requirements 3.6, 7.3 and 7.11). The text comes only from the shared
 * constant in `lib/formatting/awaiting-confirmation.ts`.
 *
 * The meaning is carried by the visible text; the italic style is an extra
 * cue, never the only one (Requirement 10.8). Every field uses this same
 * wording and presentation.
 */
export function AwaitingConfirmation({ as = "p" }: AwaitingConfirmationProps) {
  const Tag = as;
  return <Tag className="italic">{AWAITING_CONFIRMATION_TEXT}</Tag>;
}
