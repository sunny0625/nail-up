/**
 * The single shared wording of the Awaiting_Confirmation_State (Feature Spec 03,
 * nail-up-public-pages; Requirements 3.6 and 7.3).
 *
 * Used by the duration fallback in `lib/formatting/duration.ts` and, from
 * task 5.3, by the `AwaitingConfirmation` component. No other module defines
 * this text, so every absent business fact reads the same way.
 */
export const AWAITING_CONFIRMATION_TEXT = "Awaiting business confirmation";
