/**
 * A first email whose address may not be enrolled (CR-240): why, in the
 * words a refused approval uses, and the ways to fix it.
 */
import { Button, Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { knownProblem } from "../../../components/problem/api-problem.tsx";
import type { ReviewItem } from "../queries.ts";
import { rw } from "./messages.ts";

/** The refusals a workspace's settings can lift. */
const BY_SETTINGS: readonly ReviewItem["contact"]["refusal"][] = ["risky", "free_mail"];

export function AddressRefused({ item }: { item: ReviewItem }) {
  const reason = item.contact.refusal;
  if (item.review !== null || reason === null) return null;
  return (
    <Notice tone="caution" title={rw("review.refused.title")}>
      {knownProblem("review.not_enrollable", "review", { reason })}{" "}
      {BY_SETTINGS.includes(reason) ? (
        <TextLink asChild>
          <Link to={APP_ROUTES.contactFinding}>{rw("review.refused.settings")}</Link>
        </TextLink>
      ) : null}
    </Notice>
  );
}

/** In place of Approve: where the person's address is changed. */
export function FixAddress({ companyId }: { companyId: string }) {
  return (
    <Button asChild variant="primary">
      <Link to={APP_ROUTES.company} params={{ id: companyId }}>
        {rw("review.refused.fix")}
      </Link>
    </Button>
  );
}
