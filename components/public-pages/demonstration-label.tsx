/** The exact visible text of the demonstration label. */
export const DEMONSTRATION_LABEL_TEXT = "Demonstration";

/**
 * Visible "Demonstration" badge for a single catalogue, gallery or testimonial
 * item that is Demonstration_Content (Requirements 3.10, 4.13 and 6.6).
 *
 * The meaning is carried by the visible text, not by colour alone
 * (Requirement 10.8). It reuses the Foundation `editorial-label` utility.
 */
export function DemonstrationLabel() {
  return <span className="editorial-label text-xs text-plum">{DEMONSTRATION_LABEL_TEXT}</span>;
}
