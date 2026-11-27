/**
 * A company's attributes as its account answers them (CR-127, beside
 * CR-124's account memory): the company's values that are set, then each
 * person's, so the company page, the inbox panel and agents (`get_company`)
 * see them in one read.
 */
import type { z } from "@hono/zod-openapi";
import type { ScopedRepository } from "@ce/db";
import type { accountAttributesSchema } from "./http/schemas.ts";
import { accountAttributesView } from "./http/views.ts";
import { valuesOf } from "./values.ts";

export async function accountAttributes(
  repository: ScopedRepository,
  companyId: string,
  contactIds: readonly string[],
): Promise<z.infer<typeof accountAttributesSchema>> {
  const [company, people] = await Promise.all([
    valuesOf(repository, "company", [companyId]),
    valuesOf(repository, "contact", contactIds),
  ]);
  return accountAttributesView(company.get(companyId) ?? [], people);
}
