/**
 * A suggested change to a task type (CR-185): why, the words as they are
 * now beside the ones suggested, and the tasks it was learnt from. Accepting
 * it is the task's own Approve.
 */
import { Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { TaskDetail, TaskField } from "../queries.ts";
import { tkw } from "./messages.ts";

type Shown = NonNullable<TaskDetail["suggestion"]>;

const linesOf = (text: string) => text.split("\n").filter((line) => line.trim() !== "");

/** The guide's lines that go or are new; the others stay as they are. */
function guideChange({ before, after }: NonNullable<Shown["guide"]>) {
  const [old, now] = [linesOf(before), linesOf(after)];
  return {
    before: old.filter((line) => !now.includes(line)),
    after: now.filter((line) => !old.includes(line)),
  };
}

/** What a field asks for, in lines. */
function fieldLines(field: TaskField | null): string[] {
  if (field === null) return [];
  const { help, maxWords, mustInclude = [], mustNotInclude = [] } = field;
  return [
    ...(help === undefined || help === "" ? [] : [help]),
    ...(maxWords === undefined ? [] : [tkw("suggestion.maxWords", { count: maxWords })]),
    ...(mustInclude.length === 0
      ? []
      : [tkw("suggestion.mustInclude", { words: mustInclude.join(", ") })]),
    ...(mustNotInclude.length === 0
      ? []
      : [tkw("suggestion.mustNotInclude", { words: mustNotInclude.join(", ") })]),
  ];
}

interface ChangeProps {
  title: string;
  before: readonly string[];
  after: readonly string[];
}

function Change({ title, before, after }: ChangeProps) {
  const side = (label: string, lines: readonly string[]) => (
    <div className="ce-suggestion__side">
      <dt>{label}</dt>
      <dd>
        {lines.length === 0 ? (
          <p className="ce-task__quiet">{tkw("suggestion.nothing")}</p>
        ) : (
          lines.map((line, at) => <p key={at}>{line}</p>)
        )}
      </dd>
    </div>
  );
  return (
    <section aria-label={title}>
      <h4 className="ui-label">{title}</h4>
      <dl className="ce-suggestion__sides">
        {side(tkw("suggestion.now"), before)}
        {side(tkw("suggestion.suggested"), after)}
      </dl>
    </section>
  );
}

function Cases({ cases }: Pick<Shown, "cases">) {
  if (cases.length === 0) return null;
  return (
    <section aria-label={tkw("suggestion.cases")}>
      <h4 className="ui-label">{tkw("suggestion.cases")}</h4>
      <ul className="ce-task__items">
        {cases.map(({ id, title }) => (
          <li key={id}>
            <TextLink asChild standalone size="small">
              <Link to={APP_ROUTES.tasks} search={{ task: id }}>
                {title}
              </Link>
            </TextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Suggestion({ task, suggestion }: { task: TaskDetail; suggestion: Shown }) {
  const { typeId, typeName, version, versionNow, guide, fields, cases } = suggestion;
  const why = task.answers["why"]?.value;
  return (
    <>
      <p>
        <TextLink asChild>
          <Link to={APP_ROUTES.taskType} params={{ id: typeId }}>
            {tkw("suggestion.type", { type: typeName, version })}
          </Link>
        </TextLink>
      </p>
      {task.status === "review" && version !== versionNow ? (
        <Notice tone="caution" title={tkw("suggestion.old")}>
          {tkw("suggestion.oldText")}
        </Notice>
      ) : null}
      {typeof why === "string" ? <p className="ce-task__value">{why}</p> : null}
      {guide === null ? null : <Change title={tkw("suggestion.guide")} {...guideChange(guide)} />}
      {fields.map(({ before, after }) => (
        <Change
          key={after.name}
          title={tkw(before === null ? "suggestion.newField" : "suggestion.field", {
            field: after.label,
          })}
          before={fieldLines(before)}
          after={fieldLines(after)}
        />
      ))}
      <Cases cases={cases} />
    </>
  );
}
