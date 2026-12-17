import { Banner } from "../../components/banner.tsx";
import { Button } from "../../components/button.tsx";
import { Notice } from "../../components/notice.tsx";
import { NotificationCenter, NotificationItem } from "../../components/notification-center.tsx";
import { Skeleton } from "../../components/skeleton.tsx";
import { Spinner } from "../../components/spinner.tsx";
import { StatusChip } from "../../components/status-chip.tsx";
import { toast } from "../../components/toaster.tsx";
import { GallerySection, type SectionProps } from "./section.tsx";

export function StatusSection({ prefix }: SectionProps) {
  return (
    <>
      <GallerySection title="StatusChip">
        <div className="ce-ui-gallery__row">
          <StatusChip tone="positive">Interested</StatusChip>
          <StatusChip tone="accent">Question</StatusChip>
          <StatusChip tone="waiting">Not now</StatusChip>
          <StatusChip tone="caution">Reconnect needed</StatusChip>
          <StatusChip tone="critical">Unsubscribed</StatusChip>
          <StatusChip>Out of office</StatusChip>
          <StatusChip quiet>Resumes Nov 13</StatusChip>
        </div>
      </GallerySection>
      <GallerySection title="Notice">
        <div className="ce-ui-gallery__stack">
          <Notice tone="agent" title="Interested.">
            Asks whether it works with QuickBooks Online.
          </Notice>
          <Notice
            tone="caution"
            title="alex@trybrightside.co was signed out."
            actions={<Button variant="caution">Reconnect</Button>}
          >
            Its sends are paused; nothing was lost.
          </Notice>
          <Notice>Open and click tracking is off.</Notice>
        </div>
      </GallerySection>
      <GallerySection title="Banner">
        <div className="ce-ui-gallery__stack">
          <Banner actions={<Button size="sm">Resume sending</Button>}>
            Sending is paused for every mailbox. Replies still arrive.
          </Banner>
          <Banner tone="info" actions={<Button size="sm">Finish setup</Button>}>
            Setup is not finished: connect a mailbox to send from.
          </Banner>
        </div>
      </GallerySection>
      <GallerySection title="Toast and skeleton">
        <div className="ce-ui-gallery__row">
          <Button
            variant="primary"
            onClick={() => {
              toast("Reply approved", { action: { label: "Undo", onClick: () => undefined } });
            }}
          >
            Approve reply
          </Button>
          <span
            className="ce-ui-gallery__stack"
            role="status"
            aria-busy="true"
            aria-label="Loading replies"
          >
            <Skeleton className="ce-ui-skeleton-line" />
            <Skeleton className="ce-ui-skeleton-line" />
          </span>
          <span className="ce-ui-gallery__stack" role="status" aria-label="Loading a page">
            <Skeleton shape="title" />
            <Skeleton shape="line" />
            <Skeleton shape="row" />
          </span>
        </div>
      </GallerySection>
      <GallerySection title="Spinner">
        <div className="ce-ui-gallery__row">
          <Button busy>Checking…</Button>
          <Spinner label="Saving" />
        </div>
      </GallerySection>
      <GallerySection title="NotificationCenter">
        <NotificationCenter
          title="Notifications"
          action={
            <Button variant="quiet" size="sm">
              Mark all read
            </Button>
          }
        >
          <NotificationItem
            href={`#${prefix}-letter`}
            unread
            title="Priya Raman is interested"
            text="A reply is drafted and waiting for you."
            time="2m"
          />
          <NotificationItem
            href={`#${prefix}-letter`}
            title="3 drafts are waiting for your approval"
            text="Copperleaf Digital, Northwind and 1 more."
            time="1h"
          />
        </NotificationCenter>
      </GallerySection>
    </>
  );
}
