import type { ReactNode } from "react";
import { AwaitingConfirmation } from "@/components/public-pages/awaiting-confirmation";

type ArtistFieldProps = Readonly<{
  /** The visible field label, for example "Biography". */
  label: string;
  /**
   * The field's value, or `undefined` when the Artist_Profile has no value for
   * it. Never a fabricated placeholder.
   */
  value?: ReactNode;
}>;

/**
 * One Artist_Profile field on the About page (Requirements 7.2, 7.3 and 7.11): a
 * term and its value in a description list. An absent value renders the shared
 * Awaiting_Confirmation_State, so every field uses the same wording and
 * presentation. Must be rendered inside a `<dl>`.
 */
export function ArtistField({ label, value }: ArtistFieldProps) {
  return (
    <div className="grid gap-xs">
      <dt className="editorial-label text-xs text-plum">{label}</dt>
      <dd>{value === undefined ? <AwaitingConfirmation as="span" /> : value}</dd>
    </div>
  );
}

/**
 * A list value, or `undefined` when there is nothing to list. The schema rejects
 * an empty array, but an empty one is treated as absent here too, so an empty
 * list is never rendered (Requirements 7.3 and 13.9).
 */
export function listValue(items: readonly string[] | undefined): ReactNode | undefined {
  if (!items || items.length === 0) return undefined;
  return (
    <ul className="grid gap-xs">
      {items.map((item, index) => (
        <li key={`${index}-${item}`}>{item}</li>
      ))}
    </ul>
  );
}

/** "1 year" or "N years" for a positive whole number of years (approved wording). */
export function formatYearsOfExperience(years: number): string {
  return years === 1 ? "1 year" : `${years} years`;
}
