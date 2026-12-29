import { PageContainer } from "@/components/layout/page-container";
import { getServices } from "@/lib/content/services";
import { SERVICE_CATEGORY_ORDER } from "@/lib/content/service-categories";
import { EmptyCatalogue } from "./empty-catalogue";
import { ServiceCategorySection } from "./service-category-section";

/**
 * The Services page body (Requirements 3.1, 3.11 and 3.12). A Server
 * Component: it awaits `getServices()`, which returns only published,
 * validated Services, then groups them by the fixed category order and omits
 * categories with no Service. With no published Service it renders the empty
 * state instead of any section.
 *
 * Image loading: only the first rendered card (the first Service of the first
 * non-empty category) loads eagerly; every other card image is lazy.
 */
export async function ServicesPageContent() {
  const services = await getServices();

  const groups = SERVICE_CATEGORY_ORDER.map((category) => ({
    category,
    services: services.filter((service) => service.category === category),
  })).filter((group) => group.services.length > 0);

  return (
    <PageContainer width="content">
      {groups.length === 0 ? (
        <EmptyCatalogue />
      ) : (
        groups.map((group, index) => (
          <ServiceCategorySection
            key={group.category}
            category={group.category}
            services={group.services}
            containsFirstCard={index === 0}
          />
        ))
      )}
    </PageContainer>
  );
}
