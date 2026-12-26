/**
 * `/settings/events` (CR-145, audit finding R6): the workspace's event log
 * (AC-F006-2) and its dead letters with sending one again (AC-F005-4).
 * Before this they were reachable only over the API and MCP. Reading needs
 * `events.read` and sending again `dead_letters.replay` (Owners and
 * Admins); others are told who can open it. While access is read the
 * lists show, and the server refuses what the person may not do.
 * Loaded only when opened.
 */
import { Notice } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { DEAD_LETTERS_REPLAY, EVENTS_READ } from "@ce/core/permissions";
import { OwnTimeNote } from "../../../components/time-zone/own-time.tsx";
import { useHolds } from "../../../lib/access.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { DeadLetters } from "./components/dead-letters.tsx";
import { EventList } from "./components/event-list.tsx";
import { OlderEvents } from "./components/older-events.tsx";
import { evw } from "./components/messages.ts";

export const Route = createFileRoute("/settings/events/")({
  component: EventsScreen,
});

function EventsScreen() {
  const reads = useHolds(EVENTS_READ);
  const replays = useHolds(DEAD_LETTERS_REPLAY);
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader
        title={evw("events.title")}
        text={
          <>
            {evw("events.text")} <OwnTimeNote />
          </>
        }
      />
      {reads === false ? (
        <Notice tone="caution" title={evw("events.title")}>
          {evw("events.forbidden")}
        </Notice>
      ) : (
        <>
          <DeadLetters canReplay={replays !== false} />
          <EventList />
          <OlderEvents />
        </>
      )}
    </div>
  );
}
