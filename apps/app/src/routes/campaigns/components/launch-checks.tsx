/**
 * A campaign's launch checks (AC-F042-1): ready, or each check that fails
 * in plain words (which mailbox, which domain, which parts of the sequence)
 * with a link to the exact place that fixes it (CR-118): the sending
 * domain's page, the company details, the mailboxes, the sequence, or the campaign's sending
 * rules (the wizard's Mailboxes step while it is a draft).
 */
import { Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { tagToken } from "../../../components/merge-tags/tags.ts";
import type { Campaign, LaunchCheck } from "../queries.ts";
import { lw } from "./messages.ts";
import "../../../styles/screens/campaigns.css";

/** `proof_point` reads "proof point"; several read "a, b and c". */
export function slotList(slots: readonly string[]): string {
  const names = slots.map((slot) => slot.replace(/_/g, " "));
  if (names.length < 2) return names.join("");
  return lw("check.and", { first: names.slice(0, -1).join(", "), last: names.at(-1) ?? "" });
}

/** Merge tags as they are written, `{{our_phone}}` (CR-164): "a, b and c". */
function tagList(tags: readonly string[]): string {
  const written = tags.map((tag) => tagToken(tag));
  return written.length < 2 ? written.join("") : addressList(written);
}

/** "a, b and c". */
function addressList(addresses: readonly string[]): string {
  return lw("check.and", {
    first: addresses.slice(0, -1).join(", "),
    last: addresses.at(-1) ?? "",
  });
}

function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  return at === -1 ? address : address.slice(at + 1);
}

function Fix({
  campaign,
  check,
  mailbox,
}: {
  campaign: Campaign;
  check: LaunchCheck;
  mailbox: string;
}) {
  const problem = check.problem;
  switch (problem) {
    case null:
      return null;
    case "domain_not_added":
      return (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.domains}>
            {lw("check.domain_not_added.fix", { domain: domainOf(mailbox) })}
          </Link>
        </TextLink>
      );
    case "domain_failing":
      return (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.domains} hash="records-to-fix">
            {lw("check.domain_failing.fix", { domain: domainOf(mailbox) })}
          </Link>
        </TextLink>
      );
    case "main_domain_unset":
      return (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.domains} hash="main-domain">
            {lw("check.main_domain_unset.fix")}
          </Link>
        </TextLink>
      );
    case "mailbox_unusable":
      return (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.mailboxes}>{lw("check.mailbox_unusable.fix")}</Link>
        </TextLink>
      );
    case "tags_empty":
      return (
        <TextLink asChild standalone>
          {check.mailboxId === null ? (
            <Link to={APP_ROUTES.settings} hash="company-details">
              {lw("check.tags_empty.company.fix")}
            </Link>
          ) : (
            <Link to={APP_ROUTES.mailboxes}>{lw("check.tags_empty.mailbox.fix")}</Link>
          )}
        </TextLink>
      );
    case "sequence_slots":
      return (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.sequence} params={{ id: campaign.sequence.id }}>
            {lw("check.sequence_slots.fix")}
          </Link>
        </TextLink>
      );
    default: {
      const words = lw(`check.${problem}.fix`);
      return campaign.status === "draft" ? (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.newCampaign} search={{ draft: campaign.id, step: "mailboxes" }}>
            {words}
          </Link>
        </TextLink>
      ) : (
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.campaign} params={{ id: campaign.id }} hash="campaign-rules">
            {words}
          </Link>
        </TextLink>
      );
    }
  }
}

function sentence(
  check: LaunchCheck,
  mailbox: string,
  mailboxes: readonly string[] = [mailbox],
): string {
  const values = {
    mailbox: mailboxes.length > 1 ? addressList(mailboxes) : mailbox,
    domain: domainOf(mailbox),
    slots: slotList(check.slots),
  };
  if (check.problem === null) return lw("check.unknown");
  if (mailboxes.length > 1 && check.problem === "domain_not_added")
    return lw("check.domain_not_added.many", values);
  if (mailboxes.length > 1 && check.problem === "domain_failing")
    return lw("check.domain_failing.many", values);
  if (check.problem === "tags_empty")
    return lw(check.mailboxId === null ? "check.tags_empty.company" : "check.tags_empty.mailbox", {
      ...values,
      tags: tagList(check.slots),
    });
  if (check.problem === "sequence_slots")
    return lw(
      check.slots.length === 1 ? "check.sequence_slots.one" : "check.sequence_slots.many",
      values,
    );
  return lw(`check.${check.problem}`, values);
}

export function LaunchChecks({
  campaign,
  addressOf,
}: {
  campaign: Campaign;
  addressOf: (mailboxId: string) => string;
}) {
  // A running campaign is not waiting to launch, so it is not told so (CR-150).
  const running = campaign.status === "active";
  const failing = campaign.checks.filter((check) => !check.ok);
  if (failing.length === 0)
    return (
      <Notice title={lw("campaigns.checks.readyTitle")}>
        {campaign.status === "draft"
          ? lw("campaigns.checks.readyText")
          : lw("campaigns.checks.runningText")}
      </Notice>
    );
  return (
    <Notice
      tone="caution"
      title={lw(running ? "campaigns.checks.runningFailingTitle" : "campaigns.checks.failingTitle")}
    >
      {running ? lw("campaigns.checks.runningFailingText") : null}
      <ul className="ce-launch-checks">
        {grouped(failing, addressOf).map(({ check, mailboxes }, index) => {
          const mailbox = mailboxes[0] ?? "";
          return (
            <li key={`${check.key}-${String(index)}`}>
              <span>{sentence(check, mailbox, mailboxes)}</span>
              <span className="ce-launch-checks__fix">
                <Fix campaign={campaign} check={check} mailbox={mailbox} />
              </span>
            </li>
          );
        })}
      </ul>
    </Notice>
  );
}

const DOMAIN_PROBLEMS: ReadonlySet<string> = new Set(["domain_not_added", "domain_failing"]);

/**
 * The failing checks, a domain's problem once with every mailbox it affects
 * (CR-123, UI-19), the others as they are.
 */
function grouped(failing: readonly LaunchCheck[], addressOf: (mailboxId: string) => string) {
  const rows: { check: LaunchCheck; mailboxes: string[] }[] = [];
  const byDomain = new Map<string, string[]>();
  for (const check of failing) {
    const mailbox = check.mailboxId === null ? "" : addressOf(check.mailboxId);
    const key = `${check.problem ?? ""}:${domainOf(mailbox)}`;
    const same = DOMAIN_PROBLEMS.has(check.problem ?? "") ? byDomain.get(key) : undefined;
    if (same !== undefined) {
      same.push(mailbox);
      continue;
    }
    const mailboxes = [mailbox];
    if (DOMAIN_PROBLEMS.has(check.problem ?? "")) byDomain.set(key, mailboxes);
    rows.push({ check, mailboxes });
  }
  return rows;
}
