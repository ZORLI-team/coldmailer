/** Where a company stands (CR-204): the stage as a chip, and why under it. */
import { StatusChip, TableStack } from "@ce/ui";
import { whyCompany, type CompanyPlace } from "./reasons.ts";
import { COMPANY_TONE, companyStage } from "./stages.ts";

export function CompanyPlaceChip({ place }: { place: CompanyPlace }) {
  return <StatusChip tone={COMPANY_TONE[place.stage]}>{companyStage(place.stage)}</StatusChip>;
}

export function CompanyPlaceLine({ place }: { place: CompanyPlace }) {
  return (
    <TableStack
      primary={<CompanyPlaceChip place={place} />}
      secondary={whyCompany(place) ?? undefined}
    />
  );
}
