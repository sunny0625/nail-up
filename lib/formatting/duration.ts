import { AWAITING_CONFIRMATION_TEXT } from "@/lib/formatting/awaiting-confirmation";

/**
 * Service duration formatting (Feature Spec 03, nail-up-public-pages;
 * Requirements 3.5, 3.6 and 3.9; design Property 8).
 *
 * Durations are stored as positive integer minutes. The approved format uses
 * "h" for hours and "min" for minutes, and omits a component that is zero:
 * 30 → "30 min", 60 → "1 h", 90 → "1 h 30 min", 125 → "2 h 5 min".
 */

/**
 * Formats a positive integer number of minutes as hours and minutes.
 *
 * @throws RangeError if `durationMinutes` is not a positive integer. The
 * Service schema rejects such values, so this signals a programming error.
 */
export function formatDurationMinutes(durationMinutes: number): string {
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
    throw new RangeError(`Duration must be a positive integer number of minutes, received ${durationMinutes}.`);
  }
  const hours = Math.floor(durationMinutes / 60);
  const minutes = durationMinutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} h`);
  if (minutes > 0) parts.push(`${minutes} min`);
  return parts.join(" ");
}

/** What to show for a Service duration: the formatted duration, or the awaiting-confirmation fallback. */
export type DurationDisplay =
  | Readonly<{ kind: "duration"; text: string }>
  | Readonly<{ kind: "awaiting-confirmation"; text: typeof AWAITING_CONFIRMATION_TEXT }>;

/**
 * Selects the duration display for a Service. An absent duration selects the
 * shared Awaiting_Confirmation_State wording (Requirement 3.6).
 */
export function selectDurationDisplay(durationMinutes: number | undefined): DurationDisplay {
  if (durationMinutes === undefined) {
    return { kind: "awaiting-confirmation", text: AWAITING_CONFIRMATION_TEXT };
  }
  return { kind: "duration", text: formatDurationMinutes(durationMinutes) };
}
