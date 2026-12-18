// CR-139: an out-of-office pause ends at the start of the return day in
// the contact's time zone; a company stop counts only for enrolments live
// when it happened; regional webmail domains name no company.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { companyDomainOf } from "./company.ts";
import {
  enrolled,
  logger,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  runtime,
  sequenceIn,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { outOfOfficeResumeAt } from "./replies.ts";
import { companyStopped } from "./store.ts";
import { stopEnrollment } from "./transitions.ts";

useSend();

describe("when pauses and stops end", () => {
  it("CR-139 an out-of-office pause ends at local midnight, not UTC midnight", () => {
    const stored = Date.parse("2027-01-04T12:00:00Z");
    expect(outOfOfficeResumeAt(stored, "2027-01-11", "America/New_York")).toBe(
      Date.parse("2027-01-11T05:00:00Z"),
    );
    expect(outOfOfficeResumeAt(stored, "2027-07-12", "Europe/Berlin")).toBe(
      Date.parse("2027-07-11T22:00:00Z"),
    );
    expect(outOfOfficeResumeAt(stored, "2027-01-11", "UTC")).toBe(
      Date.parse("2027-01-11T00:00:00Z"),
    );
  });

  it("CR-139 regional webmail domains name a person, not a company", () => {
    for (const address of ["a@yahoo.co.uk", "b@hotmail.fr", "c@T-Online.de", "d@pm.me"])
      expect(companyDomainOf(address)).toBeNull();
    expect(companyDomainOf("e@Contoso.example")).toBe("contoso.example");
  });

  it("CR-139 a company stop does not hold enrolments that began after it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const domain = `contoso-${crypto.randomUUID().slice(0, 6)}.example`;
    const row = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const context = {
      runtime: runtime(),
      logger,
      cause: { correlationId: newId("cor"), causationId: null, actor: null },
    };
    const stopped = await stopEnrollment(context, row, "company_replied");
    expect(stopped).not.toBeNull();
    const db = runtime().db;
    expect(await companyStopped(db, workspaceId, domain, row.createdAt)).toBe(true);
    const later = (stopped?.updatedAt ?? row.createdAt) + 1;
    expect(await companyStopped(db, workspaceId, domain, later)).toBe(false);
  });
});
