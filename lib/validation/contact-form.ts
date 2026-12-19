import { z } from "zod";

/**
 * ContactFormSchema (Feature Spec 03, nail-up-public-pages; design: Data
 * Models, "ContactFormSchema"; Requirement 8.11).
 *
 * Validates the browser-only Contact_Form demonstration. It is not a content
 * schema: nothing parsed here is stored, sent or read by the Data_Access_Layer.
 *
 * One rule, stated once: **trim first, then apply the bounds.** Zod 4 runs
 * checks in the order they are added and treats `trim()` as an overwrite step,
 * so each bound measures the trimmed value (JavaScript string length, in UTF-16
 * code units). Internal whitespace is left untouched.
 * - Name: 1 to 100 characters after trimming.
 * - Email: trimmed, then a syntactically valid address per Zod's email check.
 * - Message: 10 to 2,000 characters after trimming.
 *
 * The one intended application import is `components/contact/contact-form.tsx`,
 * the documented exception to the rule that client components do not import
 * `lib/validation/` at runtime (Requirement 8.11 requires Zod in the browser).
 */
export const ContactFormSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100, "Name must be 100 characters or fewer."),
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  message: z
    .string()
    .trim()
    .min(10, "Message must be at least 10 characters.")
    .max(2000, "Message must be 2,000 characters or fewer."),
});

/** The Contact_Form values after a successful parse (each value trimmed). */
export type ContactFormValues = z.infer<typeof ContactFormSchema>;
