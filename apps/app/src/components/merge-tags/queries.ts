/**
 * The merge tags' data (CR-164): the company's details, from the
 * `company_details` workspace setting, and each mailbox's sender details.
 */
import {
  useGetSetting,
  useListSenderDetails,
  useSaveSenderDetails,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { tagNames, type CustomTag, type TagLevel } from "./tags.ts";

/** The workspace settings section (`apps/api/src/features/merge-tags/settings.ts`). */
export const COMPANY_DETAILS_SECTION = "company_details";

export type SenderDetails = Schemas.SenderDetailsList["items"][number];

export interface CompanyDetails {
  name: string;
  email: string;
  phone: string;
  website: string;
  tags: CustomTag[];
}

export function companyOf(value: Record<string, unknown>): CompanyDetails {
  const line = (key: string) => (typeof value[key] === "string" ? value[key] : "");
  const tags: unknown[] = Array.isArray(value["tags"]) ? value["tags"] : [];
  return {
    name: line("name"),
    email: line("email"),
    phone: line("phone"),
    website: line("website"),
    tags: tags.flatMap((tag) => {
      const { name, value: text } = (tag ?? {}) as Record<string, unknown>;
      return typeof name === "string" && typeof text === "string" ? [{ name, value: text }] : [];
    }),
  };
}

export function useCompanyDetails() {
  return useGetSetting(
    { path: { section: COMPANY_DETAILS_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

/** Saves a settings section; launch checks read the tags too, so campaigns refresh. */
export function useSaveCompany() {
  const queryClient = useQueryClient();
  return useUpdateSetting({
    onSuccess: () =>
      Promise.all(
        ["getSetting", "getCampaign"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

export function useSenderDetails() {
  return useListSenderDetails({}, { enabled: useWorkspaceChosen() });
}

export function useSaveSender() {
  const queryClient = useQueryClient();
  return useSaveSenderDetails({
    onSuccess: () =>
      Promise.all(
        ["listSenderDetails", "getCampaign"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

/** The tags to offer at each level; the built-in ones until the added ones are read. */
export function useTagNames(): Readonly<Record<TagLevel, string[]>> {
  const company = useCompanyDetails();
  const senders = useSenderDetails();
  return {
    company: tagNames("company", companyOf(company.data?.setting.value ?? {}).tags),
    mailbox: tagNames("mailbox", senders.data?.items.flatMap((each) => each.tags) ?? []),
  };
}
