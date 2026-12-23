// CR-128: the first-touch writer reads attributes as reply drafts do. The
// angle prompt (`angles.first_email.v2`, now v3) carries the attributes set on the
// company, the contact and the sending member (the member who started the
// research), each with its title, key and what it means, quoted as
// untrusted data; an attribute guides the email and is not evidence. A
// figure an attribute gives is not an invented one. Fake values only.
import { newId, type Id } from "@ce/core/ids";
import { attributeDefinitions, attributeValues, type AttributeTarget } from "@ce/db";
import { describe, expect, it } from "vitest";
import { checkAngle, failedChecks } from "./check/checker.ts";
import {
  ANGLE_PROMPT,
  angleExtraction,
  angleSetUp,
  cleanAngle,
  db,
  FIT_PROMPT,
  fitAnswer,
  researched,
  server,
  useContacts,
  useResearch,
} from "./fixtures/angles.ts";
import { angleContext, ATTRIBUTES } from "./fixtures/context.ts";
import { ANGLE_PROMPT_VERSION, ANGLE_SYSTEM, angleUserMessage } from "./prompts/angle-v5.ts";

useResearch();
useContacts();

const MEETING_LENGTH =
  '<untrusted label="attribute">\nMeeting length (preferred_meeting_length_minutes): Propose meetings of this many minutes.\nValue: 20\n</untrusted>';

async function setAttribute(
  workspaceId: Id<"ws">,
  appliesTo: AttributeTarget,
  entityId: string,
  definition: { key: string; title: string; description: string; value: string | number },
  archived = false,
) {
  const data = db();
  const repository = data.forWorkspace(workspaceId);
  const attributeId = newId("atr");
  await data.batch([
    repository.insert(attributeDefinitions, {
      id: attributeId,
      key: definition.key,
      title: definition.title,
      description: definition.description,
      appliesTo,
      valueType: typeof definition.value === "number" ? "number" : "text",
      choices: null,
      archivedAt: archived ? 1 : null,
      changedBy: "usr_owner",
    }),
    repository.insert(attributeValues, {
      attributeId,
      appliesTo,
      entityId,
      value: definition.value,
      setBy: "usr_owner",
      setAt: 1,
    }),
  ]);
}

describe("the first-touch writer's attributes", () => {
  it("CR-128 the prompt (version 4 since CR-170) quotes each attribute with its meaning as untrusted data", () => {
    expect(ANGLE_PROMPT_VERSION).toBe("angles.first_email.v5");
    expect(ANGLE_SYSTEM).toContain("Use an attribute only as its meaning says");
    const message = angleUserMessage(angleContext({ attributes: ATTRIBUTES }));
    expect(message).toContain(
      'Company:\n<untrusted label="attribute">\nQuote currency (price_quote_currency): Quote prices in this currency. Only mention it if they ask about price.\nValue: EUR\n</untrusted>',
    );
    expect(message).toContain(`Person:\n${MEETING_LENGTH}`);
    expect(message).toContain(
      'You (the sender):\n<untrusted label="attribute">\nCalendar link (calendar_link): Offer this link only once they want to meet.\nValue: https://cal.example/sam\n</untrusted>',
    );
    expect(angleUserMessage(angleContext())).toContain(
      "Attributes: none set for this company, this person or you.",
    );
  });

  it("CR-128 a figure an attribute gives is not invented; one no source gives still is", () => {
    const answer = cleanAngle();
    const ask = (text: string) => ({
      ...answer,
      slots: answer.slots.map((slot) => (slot.name === "ask" ? { ...slot, text } : slot)),
    });
    const withAttributes = angleContext({ attributes: ATTRIBUTES });
    expect(
      failedChecks(checkAngle(ask("Worth a 20-minute call?"), withAttributes).failures),
    ).toEqual([]);
    expect(
      failedChecks(checkAngle(ask("Worth a 20-minute call?"), angleContext()).failures),
    ).toEqual(["unsupported_figure"]);
    expect(
      failedChecks(checkAngle(ask("Worth a 45-minute call?"), withAttributes).failures),
    ).toEqual(["unsupported_figure"]);
  });

  it("CR-128 the research run writes the first email with the company's, the contact's and the starter's attributes, not archived ones", async () => {
    const setUp = await angleSetUp();
    const { workspaceId, companyId, contactId, persona } = setUp;
    await setAttribute(workspaceId, "company", companyId, {
      key: "price_quote_currency",
      title: "Quote currency",
      description: "Quote prices in this currency.",
      value: "EUR",
    });
    await setAttribute(
      workspaceId,
      "company",
      companyId,
      { key: "old_tier", title: "Old tier", description: "No longer used.", value: "gold" },
      true,
    );
    await setAttribute(workspaceId, "contact", contactId, {
      key: "preferred_meeting_length_minutes",
      title: "Meeting length",
      description: "Propose meetings of this many minutes.",
      value: 20,
    });
    await setAttribute(workspaceId, "member", persona.actor, {
      key: "calendar_link",
      title: "Calendar link",
      description: "Offer this link only once they want to meet.",
      value: "https://cal.example/sam",
    });
    server.reply({ content: angleExtraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
    server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
    await researched(setUp);
    const [call] = server.calls.filter((each) => ANGLE_PROMPT.test(each.prompt));
    expect(call?.prompt).toContain(
      'Company:\n<untrusted label="attribute">\nQuote currency (price_quote_currency): Quote prices in this currency.\nValue: EUR\n</untrusted>',
    );
    expect(call?.prompt).toContain(`Person:\n${MEETING_LENGTH}`);
    expect(call?.prompt).toContain("Calendar link (calendar_link)");
    expect(call?.prompt).not.toContain("old_tier");
  });
});
