import type { DemoNotice as DemoNoticeContent } from "@/types/homepage";

type DemoNoticeProps = Readonly<{
  notice: DemoNoticeContent;
  /** "figcaption" when it labels a `<figure>` of images; otherwise a paragraph. */
  as?: "p" | "figcaption";
  /** Optional layout classes, e.g. the Hero caption's alignment with its image. */
  className?: string;
}>;

/**
 * Visible demonstration / draft label, so temporary content is never mistaken
 * for confirmed business information (Requirement 9.5). The title and sentence
 * are separated by a space so assistive technology reads them as two phrases.
 */
export function DemoNotice({ notice, as = "p", className }: DemoNoticeProps) {
  const Tag = as;
  return (
    <Tag className={className}>
      <span className="block editorial-label text-xs text-plum">{notice.title}</span>{" "}
      <span className="block text-xs">{notice.text}</span>
    </Tag>
  );
}
