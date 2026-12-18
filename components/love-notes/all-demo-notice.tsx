import { DemoNotice } from "@/components/home/demo-notice";
import type { DemoNotice as DemoNoticeContent } from "@/types/homepage";

/** The all-demonstration notice (approved copy; Requirement 6.13). */
export const ALL_DEMO_NOTICE: DemoNoticeContent = {
  title: "A note about these Love Notes",
  text: "The quotes shown here are demonstration content. Genuine client reviews are awaiting business confirmation and will appear once shared and approved.",
};

/**
 * Shown above the quotes when every published Testimonial is Demonstration_Content
 * (Requirement 6.13). The page decides whether to render it; this component only
 * presents it, reusing the existing `DemoNotice` as the design specifies.
 */
export function AllDemoNotice() {
  return <DemoNotice notice={ALL_DEMO_NOTICE} className="border-hairline rounded-sm p-md" />;
}
