import { AwaitingConfirmation } from "@/components/public-pages/awaiting-confirmation";
import { selectDurationDisplay } from "@/lib/formatting/duration";

type DurationDisplayProps = Readonly<{
  /** Positive integer minutes, or `undefined` when no duration has been confirmed. */
  durationMinutes?: number | undefined;
}>;

/**
 * A Service duration (Feature Spec 03; Requirements 3.5 and 3.6; design
 * Property 8).
 *
 * With a duration it renders the shared formatter's hours-and-minutes text.
 * Without one it renders the shared `AwaitingConfirmation` primitive, so the
 * wording and presentation match every other unconfirmed field.
 */
export function DurationDisplay({ durationMinutes }: DurationDisplayProps) {
  const display = selectDurationDisplay(durationMinutes);
  if (display.kind === "duration") {
    return <span>{display.text}</span>;
  }
  return <AwaitingConfirmation as="span" />;
}
