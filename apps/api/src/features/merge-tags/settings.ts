/**
 * The company's own details (CR-164), the `company_details` workspace
 * section: what `{{our_company}}`, `{{our_email}}`, `{{our_phone}}` and
 * `{{our_website}}` say, and the tags the workspace adds. The postal address
 * (`{{our_address}}`) stays in `compliance_footer`, where every cold email's
 * footer already reads it, so it is kept once.
 */
import { customTagsSchema, mergeTagValueSchema } from "@ce/core/templates";
import { z } from "zod";
import { defineSettingsSection } from "../../platform/settings/index.ts";

const blankOr = (schema: z.ZodType<string, string>) => z.union([z.literal(""), schema]);

export const companyDetailsSection = defineSettingsSection({
  key: "company_details",
  scope: "workspace",
  description:
    "The company's name, email, phone, website and added tags, which emails, footers and signatures use as {{our_company}}, {{our_email}}, {{our_phone}}, {{our_website}} and {{our_<name>}}.",
  schema: z.strictObject({
    name: mergeTagValueSchema,
    email: blankOr(mergeTagValueSchema.pipe(z.email())),
    phone: mergeTagValueSchema,
    website: blankOr(mergeTagValueSchema.pipe(z.url({ protocol: /^https?$/ }))),
    tags: customTagsSchema("company"),
  }),
  defaults: { name: "", email: "", phone: "", website: "", tags: [] },
});
