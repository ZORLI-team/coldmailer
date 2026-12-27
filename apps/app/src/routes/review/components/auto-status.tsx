/**
 * Automatic approval on the Review screen (CR-241): above the list, whether
 * it is on and where its checklist is; on an open email, why it still waits
 * for a person. Nothing while it loads or when it fails.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useHolds } from "../../../lib/access.ts";
import { useAutoApprovalState, type ReviewItem } from "../queries.ts";
import { rw } from "./messages.ts";

export function AutoLine() {
  const mayChange = useHolds(SETTINGS_UPDATE) === true;
  const { data } = useAutoApprovalState();
  if (data === undefined || (!data.enabled && !mayChange)) return null;
  return (
    <p className="ce-review__why ui-small">
      {data.enabled
        ? `${rw("auto.on", { today: data.approvedToday, perDay: data.perDay })} `
        : null}
      <TextLink asChild size="small" standalone={!data.enabled}>
        <Link to={APP_ROUTES.autoApproval}>
          {rw(data.enabled ? "auto.checklist" : "auto.offer")}
        </Link>
      </TextLink>
    </p>
  );
}

export function AutoMissed({ item: { autoApproval } }: { item: ReviewItem }) {
  if (autoApproval === null) return null;
  const { missed } = autoApproval;
  if (missed.length === 0)
    return <Notice title={rw("auto.soon.title")}>{rw("auto.soon.text")}</Notice>;
  return (
    <Notice title={rw("auto.waits")}>
      {missed.map((item) => rw(`auto.missed.${item}`)).join(" ")}
    </Notice>
  );
}
