import { ActivityItem, ActivityLog } from "../../components/activity-log.tsx";
import { AnnotatedLetter } from "../../components/annotated-letter.tsx";
import { Avatar } from "../../components/avatar.tsx";
import { Button } from "../../components/button.tsx";
import { EmptyState } from "../../components/empty-state.tsx";
import { ErrorPage } from "../../components/error-page.tsx";
import { Evidence, EvidenceRef, Mark } from "../../components/evidence.tsx";
import { Letter, LetterSlot } from "../../components/letter.tsx";
import { Step, StepList } from "../../components/step-list.tsx";
import { WhyDisclosure } from "../../components/why-disclosure.tsx";
import { GallerySection, type SectionProps } from "./section.tsx";

export function ContentSection({ prefix }: SectionProps) {
  const ev = (n: number) => `${prefix}-evidence-${n}`;
  return (
    <>
      <GallerySection title="Letter and Evidence">
        <div className="ce-ui-gallery__stack">
          <Letter id={`${prefix}-letter`} subject="Billing for 60+ retainer clients">
            <p>
              Hi Priya, I saw you are hiring a billing coordinator
              <EvidenceRef number={1} target={ev(1)} label="Evidence 1" /> while running retainer
              billing for 60+ clients
              <EvidenceRef number={2} target={ev(2)} label="Evidence 2" />.
            </p>
            <p>Would it help if those invoices went out on their own?</p>
          </Letter>
          <Evidence
            id={ev(1)}
            number={1}
            quote="Now hiring: Billing Coordinator"
            source="Careers page, saved Oct 30"
            checkLabel="Quote matches the saved page"
          />
          <Evidence
            id={ev(2)}
            number={2}
            quote="retainer billing for 60+ clients"
            source="copperleafdigital.com/about"
          />
          <Letter subject="Template: first email">
            <p>
              Hi {"{first name}"}, <LetterSlot>opener from evidence</LetterSlot>.{" "}
              <LetterSlot>proof point</LetterSlot>
            </p>
          </Letter>
        </div>
      </GallerySection>
      <GallerySection title="AnnotatedLetter">
        <AnnotatedLetter
          notesLabel={`Evidence (${prefix})`}
          head={
            <>
              <span>From: Sam at Brightside</span>
              <span>To: Priya Raman</span>
            </>
          }
          notes={
            <Evidence
              id={`${prefix}-annotated-1`}
              number={1}
              quote="Now hiring: Billing Coordinator"
              source="Careers page, saved Oct 30"
            />
          }
        >
          <p>
            Hi Priya, congratulations on the new billing role
            <EvidenceRef number={1} target={`${prefix}-annotated-1`} label="Evidence 1" />.
          </p>
        </AnnotatedLetter>
      </GallerySection>
      <GallerySection title="StepList">
        <StepList row>
          <Step number={1} title="First email" note="Day 1" done />
          <Step number={2} title="Follow-up" note="Wait 3 days" />
          <Step number={3} title="Last note" note="Wait 5 days" last />
        </StepList>
      </GallerySection>
      <GallerySection title="ActivityLog and WhyDisclosure">
        <ActivityLog>
          <ActivityItem
            actor="agent"
            icon="agentAction"
            text="Drafted a reply to Priya Raman"
            meta="2 minutes ago, Agency finance leads"
            action={<Button size="sm">Undo</Button>}
          />
          <ActivityItem
            actor="held"
            icon="pauseSending"
            text="Stopped 3 sequences at Copperleaf after Priya replied"
            meta="5 minutes ago"
          />
          <ActivityItem actor="person" icon="done" text="Sam approved 4 drafts" meta="1 hour ago" />
        </ActivityLog>
        <WhyDisclosure summary="Why interested?">
          <p>She asks a buying question about an integration.</p>
          <p>
            <Mark>Does it work with QuickBooks Online?</Mark>
          </p>
        </WhyDisclosure>
      </GallerySection>
      <GallerySection title="EmptyState, ErrorPage and Avatar">
        <EmptyState
          headingLevel={3}
          title="No replies yet"
          text="Replies to your campaigns appear here, sorted and drafted for you to approve."
          action={<Button variant="primary">Start a campaign</Button>}
        />
        <ErrorPage
          headingLevel={2}
          code="Error 404"
          title="This page does not exist"
          text="The link may be old. Go back to the inbox to keep working."
          actions={
            <Button asChild>
              <a href="#inbox">Go to the inbox</a>
            </Button>
          }
        />
        <div className="ce-ui-gallery__row">
          <Avatar initials="PR" label="Priya Raman" />
          <Avatar initials="B" kind="workspace" size="lg" label="Brightside" />
          <Avatar initials="SA" size="sm" label="Sam" />
        </div>
      </GallerySection>
    </>
  );
}
