/**
 * The sending rules beside a sequence's steps (design/screens/Sequence.dc.html,
 * Sending rules): the workspace's send window (AC-F032-1), the stop rules the
 * engine applies on every reply (AC-F032-2, AC-F032-3), tracking, which is
 * off until a campaign turns it on (D-011), and the opt-out every email
 * carries (F-023), with the workspace's compliance footer (CR-123, FLOW-2). Which mailboxes send is chosen per contact on enrolment.
 */
import { Notice } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { SequenceChanges } from "../queries.ts";
import { ComplianceFooter } from "./compliance-footer.tsx";
import { SendWindow } from "./send-window.tsx";

export function SendingRules({
  saveWindow,
  saveSetting,
}: {
  saveWindow: SequenceChanges["saveWindow"];
  saveSetting: SequenceChanges["saveSetting"];
}) {
  return (
    <section className="ce-sequence__rules" aria-label={t("sequences.rules.heading")}>
      <h2 className="ui-title">{t("sequences.rules.heading")}</h2>
      <SendWindow save={saveWindow} />
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{t("sequences.rules.stopHeading")}</span>
        <ul className="ce-sequence__list">
          <li>{t("sequences.rules.stopCompany")}</li>
          <li>{t("sequences.rules.stopHold")}</li>
          <li>{t("sequences.rules.stopAway")}</li>
          <li>{t("sequences.rules.stopBounce")}</li>
        </ul>
      </div>
      <Notice title={t("sequences.rules.trackingTitle")}>
        {t("sequences.rules.trackingText")}
      </Notice>
      <ComplianceFooter save={saveSetting} />
    </section>
  );
}
