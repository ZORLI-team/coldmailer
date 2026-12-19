/**
 * The sending rules beside a sequence's steps (design/screens/Sequence.dc.html,
 * Sending rules): the workspace's send window (AC-F032-1), the stop rules the
 * engine applies on every reply (AC-F032-2, AC-F032-3), each step's own open
 * and click tracking (CR-145; off until the workspace and a campaign turn it
 * on, D-011), and the opt-out every email
 * carries (F-023), with the workspace's compliance footer (CR-123, FLOW-2). Which mailboxes send is chosen per contact on enrolment.
 */
import { Notice } from "@ce/ui";
import { sqw } from "./messages.ts";
import type { SequenceChanges } from "../queries.ts";
import { ComplianceFooter } from "./compliance-footer.tsx";
import {
  StepTracking,
  type StepTrackingProps,
} from "../../../components/tracking/step-tracking.tsx";
import { SendWindow } from "./send-window.tsx";

export function SendingRules({
  saveWindow,
  saveSetting,
  tracking,
}: {
  saveWindow: SequenceChanges["saveWindow"];
  saveSetting: SequenceChanges["saveSetting"];
  /** The saved sequence's steps; a new sequence has none to track yet. */
  tracking?: StepTrackingProps;
}) {
  return (
    <section className="ce-sequence__rules" aria-label={sqw("sequences.rules.heading")}>
      <h2 className="ui-title">{sqw("sequences.rules.heading")}</h2>
      <SendWindow save={saveWindow} />
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{sqw("sequences.rules.stopHeading")}</span>
        <ul className="ce-sequence__list">
          <li>{sqw("sequences.rules.stopCompany")}</li>
          <li>{sqw("sequences.rules.stopHold")}</li>
          <li>{sqw("sequences.rules.stopAway")}</li>
          <li>{sqw("sequences.rules.stopBounce")}</li>
        </ul>
      </div>
      {tracking === undefined ? (
        <Notice title={sqw("sequences.rules.trackingTitle")}>
          {sqw("sequences.rules.trackingText")}
        </Notice>
      ) : (
        <StepTracking {...tracking} />
      )}
      <ComplianceFooter save={saveSetting} />
    </section>
  );
}
