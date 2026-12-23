/**
 * The workspace's footer of cold email (CR-123, CR-164), from the
 * `compliance_footer` settings section: emails outside a campaign end with
 * it, and so do campaigns without a footer of their own.
 */
import { useGetSetting } from "@ce/client";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

export const COMPLIANCE_FOOTER_SECTION = "compliance_footer";

export interface Footer {
  postalAddress: string;
  optOutLine: string;
}

export function footerOf(value: Record<string, unknown>): Footer {
  const line = (key: string) => (typeof value[key] === "string" ? value[key] : "");
  return { postalAddress: line("postalAddress"), optOutLine: line("optOutLine") };
}

export function completeFooter(footer: Footer): boolean {
  return footer.postalAddress.trim() !== "" && footer.optOutLine.trim() !== "";
}

export function useComplianceFooter() {
  return useGetSetting(
    { path: { section: COMPLIANCE_FOOTER_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}
