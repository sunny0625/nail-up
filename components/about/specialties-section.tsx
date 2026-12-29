import { AwaitingConfirmation } from "@/components/public-pages/awaiting-confirmation";
import { SERVICE_CATEGORY_LABELS, SERVICE_CATEGORY_ORDER } from "@/lib/content/service-categories";
import type { Service } from "@/types/content";

/**
 * The specialties: the display names of the categories that have at least one
 * published Service, in the fixed category order (Requirement 7.5). Nothing is
 * hardcoded and nothing comes from Business_Config.
 */
export function deriveSpecialties(services: readonly Service[]): readonly string[] {
  return SERVICE_CATEGORY_ORDER.filter((category) => services.some((service) => service.category === category)).map(
    (category) => SERVICE_CATEGORY_LABELS[category],
  );
}

type SpecialtiesSectionProps = Readonly<{
  /** The published Services, from `getServices()`. */
  services: readonly Service[];
}>;

/**
 * The Specialties list for the About page. With no published Service it shows
 * the Awaiting_Confirmation_State instead of an empty list or an invented
 * specialty. The section heading is rendered by the page content.
 */
export function SpecialtiesSection({ services }: SpecialtiesSectionProps) {
  const specialties = deriveSpecialties(services);
  if (specialties.length === 0) return <AwaitingConfirmation />;
  return (
    <ul className="grid gap-xs">
      {specialties.map((specialty) => (
        <li key={specialty}>{specialty}</li>
      ))}
    </ul>
  );
}
