/** What a task is and what it asks for (CR-185): its facts, the notes left on it and the agent's steps. */
import { TextLink, WhyDisclosure } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useAges } from "../../../lib/ages.ts";
import { formatDay } from "../../../lib/format.ts";
import type { TaskDetail } from "../queries.ts";
import { agentOf, statusLabel } from "./labels.ts";
import { tkw } from "./messages.ts";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Said({ heading, text }: { heading: string; text: string }) {
  return (
    <section aria-label={heading}>
      <h3 className="ui-label">{heading}</h3>
      <p className="ce-task__value">{text}</p>
    </section>
  );
}

/** The tasks before or after this one, each with a link and how it stands. */
function Others({ heading, tasks }: { heading: string; tasks: TaskDetail["waitsFor"] }) {
  if (tasks.length === 0) return null;
  return (
    <section aria-label={heading}>
      <h3 className="ui-label">{heading}</h3>
      <ul className="ce-task__others">
        {tasks.map(({ id, title, status }) => (
          <li key={id}>
            <TextLink asChild standalone>
              <Link
                from="/tasks/"
                to={APP_ROUTES.tasks}
                search={(now) => ({ ...now, task: id })}
                resetScroll={false}
              >
                {title}
              </Link>
            </TextLink>
            <span className="ui-small">{tkw(statusLabel(status))}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TaskAbout({ task }: { task: TaskDetail }) {
  const { moment } = useAges();
  const { companyId, threadId, dueAt, heldUntil, agentNote, personNote } = task;
  return (
    <>
      {agentNote === null || task.blockedReason === "info_missing" ? null : (
        <Said heading={tkw("agentNote", { agent: agentOf(task) })} text={agentNote} />
      )}
      {personNote === null ? null : <Said heading={tkw("personNote")} text={personNote} />}
      <Said heading={tkw("details")} text={task.details === "" ? tkw("noDetails") : task.details} />
      <Others heading={tkw("waitsFor")} tasks={task.waitsFor} />
      <Others heading={tkw("neededBy")} tasks={task.neededBy} />
      <WhyDisclosure summary={tkw("guide")}>
        <p className="ce-task__value">{task.guide}</p>
      </WhyDisclosure>
      <dl className="ce-task__facts" aria-label={tkw("facts")}>
        <Fact label={tkw("fact.type")}>{task.type.name}</Fact>
        <Fact label={tkw("fact.priority")}>{tkw(`priority.${task.priority}`)}</Fact>
        {task.rule === null ? null : (
          <Fact label={tkw("fact.rule")}>
            <TextLink asChild standalone>
              <Link to={APP_ROUTES.taskRule} params={{ id: task.rule.id }}>
                {task.rule.name}
              </Link>
            </TextLink>
          </Fact>
        )}
        {dueAt === null ? null : <Fact label={tkw("fact.due")}>{formatDay(dueAt)}</Fact>}
        {heldUntil === null ? null : (
          <Fact label={tkw("fact.held", { agent: agentOf(task) })}>{moment(heldUntil)}</Fact>
        )}
        {companyId === null && threadId === null ? null : (
          <Fact label={tkw("fact.about")}>
            {companyId === null ? null : (
              <TextLink asChild standalone>
                <Link to={APP_ROUTES.company} params={{ id: companyId }}>
                  {tkw("fact.company")}
                </Link>
              </TextLink>
            )}
            {threadId === null ? null : (
              <TextLink asChild standalone>
                <Link to={APP_ROUTES.inbox} search={{ thread: threadId }}>
                  {tkw("fact.thread")}
                </Link>
              </TextLink>
            )}
          </Fact>
        )}
      </dl>
    </>
  );
}
