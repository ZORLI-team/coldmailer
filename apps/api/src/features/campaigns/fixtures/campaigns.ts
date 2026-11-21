/**
 * The campaigns' Workers test harness, on the review queue's (the mailboxes
 * API harness with its fake clock, permission guards and provisioned
 * workspaces; personas, researched companies, contacts with checked
 * addresses and their angles; recording stand-ins for the Workflows): a
 * sending domain that passes its checks for the members' mailboxes, and a
 * campaign made through the API. Rows are written as their features write
 * them; no model, Workflow, mail host or DNS is reached. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { sendingDomains } from "@ce/db";
import {
  clock,
  db,
  mailboxFor,
  send,
  sequenceFor,
  waitingAngle,
  type As,
} from "../../review/fixtures/review.ts";

export * from "../../review/fixtures/review.ts";

/** The members' mailboxes' domain (`mailboxFor`). */
export const MAILBOX_DOMAIN = "trybrightside.example";

export const FOOTER = {
  postalAddress: "Brightside Ltd, 1 Example Street, London",
  optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
};

/** A sending domain of the workspace, passing its checks unless `status` says otherwise. */
export async function domainIn(
  workspaceId: Id<"ws">,
  domain = MAILBOX_DOMAIN,
  status: "passing" | "failing" = "passing",
): Promise<void> {
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(sendingDomains, {
      id: newId("dom"),
      domain,
      dkimSelector: null,
      status,
      checks: null,
      checkedAt: clock.now(),
      failingSince: status === "failing" ? clock.now() : null,
      addedBy: "test",
    }),
  ]);
}

export interface CampaignBody {
  readonly name?: string;
  readonly personaId: string;
  readonly offerId?: string | null;
  readonly sequenceId: string;
  readonly mailboxIds?: readonly string[];
  readonly subjects?: readonly string[];
  readonly footer?: typeof FOOTER | null;
}

export interface CampaignAnswer {
  id: Id<"cmp">;
  status: string;
  sequence: { id: string };
  checks: { key: string; ok: boolean; problem: string | null; slots: string[] }[];
  ready: boolean;
}

/** A campaign made through the API; throws when it is refused. */
export async function campaignOf(as: As, body: CampaignBody): Promise<CampaignAnswer> {
  const response = await send("POST", "/v1/campaigns", as, {
    name: "Agency finance leads",
    ...body,
  });
  if (response.status !== 201) throw new Error(`campaign not created: ${String(response.status)}`);
  return await response.json<CampaignAnswer>();
}

/** A waiting angle and a launched campaign for its persona, with one mailbox on a passing domain. */
export async function launchedCampaign() {
  const setUp = await waitingAngle();
  const mailboxId = await mailboxFor(setUp.as);
  await domainIn(setUp.workspaceId);
  const sequenceId = await sequenceFor(setUp.as);
  const campaign = await campaignOf(setUp.as, {
    personaId: setUp.persona.id,
    sequenceId,
    mailboxIds: [mailboxId],
    footer: FOOTER,
  });
  const launched = await send("POST", `/v1/campaigns/${campaign.id}/launch`, setUp.as);
  if (launched.status !== 200) throw new Error(`not launched: ${String(launched.status)}`);
  return { ...setUp, mailboxId, sequenceId, campaign };
}
