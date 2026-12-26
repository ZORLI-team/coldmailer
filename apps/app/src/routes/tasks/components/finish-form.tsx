/**
 * A person writes the result, or corrects an agent's (CR-185). Only the
 * answers they change are sent, so the sources of the others stay. A fact
 * may come with its page and the words on it (CR-221).
 */
import { Button, Field, Input, Textarea, type FieldControlProps } from "@ce/ui";
import { Fragment, useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import {
  useSeenVersion,
  type TaskAnswerInput,
  type TaskChanges,
  type TaskDetail,
  type TaskField,
} from "../queries.ts";
import { NO, rulesOf, textOf, valueOf, YES } from "./answers.ts";
import { Choose } from "./choose.tsx";
import { NO_SOURCE, SourceFields, type Source } from "./finish-source.tsx";
import { tkw } from "./messages.ts";

const LONG: readonly TaskField["kind"][] = ["text", "list", "table"];

function Control({
  field,
  text,
  onChange,
  wiring,
}: {
  field: TaskField;
  text: string;
  onChange: (text: string) => void;
  wiring: FieldControlProps;
}) {
  if (field.kind === "choice")
    return (
      <Choose
        wiring={wiring}
        value={text}
        options={(field.options ?? []).map((value) => ({ value, label: value }))}
        onChange={onChange}
      />
    );
  if (field.kind === "yes_no")
    return (
      <Choose
        wiring={wiring}
        value={text}
        options={[
          { value: YES, label: tkw("answer.yes") },
          { value: NO, label: tkw("answer.no") },
        ]}
        onChange={onChange}
      />
    );
  const shared = {
    ...wiring,
    value: text,
    onChange: (event: { target: { value: string } }) => {
      onChange(event.target.value);
    },
  };
  if (LONG.includes(field.kind)) return <Textarea rows={3} {...shared} />;
  return <Input inputMode={field.kind === "number" ? "decimal" : "url"} {...shared} />;
}

/** The names of the fields the API says do not fit: each of its lines starts with one. */
function refusedFields(details: Readonly<Record<string, unknown>> | undefined): Set<string> {
  const issues = details?.["issues"];
  if (!Array.isArray(issues)) return new Set();
  return new Set(issues.map((issue) => String(issue).split(":")[0] ?? ""));
}

export interface FinishFormProps {
  task: TaskDetail;
  finish: TaskChanges["finish"];
  onDone: () => void;
  onBack: () => void;
}

export function FinishForm({ task, finish, onDone, onBack }: FinishFormProps) {
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      task.fields.map((field) => [field.name, textOf(field, task.answers[field.name]?.value)]),
    ),
  );
  const [first] = useState(texts);
  const [sources, setSources] = useState<Readonly<Record<string, Source>>>({});
  const [tried, setTried] = useState(false);
  const version = useSeenVersion(task, finish.error);
  const refused = refusedFields(finish.error?.details);

  const problemOf = (field: TaskField): string | undefined => {
    const text = texts[field.name] ?? "";
    if (text.trim() === "") return field.required ? tkw("finish.needed") : undefined;
    return valueOf(field, text) === null || refused.has(field.name)
      ? tkw("finish.wrong")
      : undefined;
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    const changed: TaskAnswerInput[] = [];
    for (const field of task.fields) {
      const text = texts[field.name] ?? "";
      if (text.trim() === "") {
        if (field.required) return;
        // An answer that was there and is taken away.
        if (first[field.name] !== "") changed.push({ name: field.name, not_found: true });
        continue;
      }
      const value = valueOf(field, text);
      if (value === null) return;
      const { page, quote } = sources[field.name] ?? NO_SOURCE;
      const from =
        page.trim() === ""
          ? {}
          : { source_url: page.trim(), ...(quote.trim() === "" ? {} : { quote: quote.trim() }) };
      if (text !== first[field.name] || page.trim() !== "")
        changed.push({ name: field.name, value, ...from });
    }
    finish.mutate(
      { path: { taskId: task.id }, body: { version, fields: changed } },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} className="ce-task__form" aria-label={tkw("finish.title")} noValidate>
      <p className="ui-small">{tkw("finish.text")}</p>
      <ApiProblem area="tasks" error={finish.error} />
      {task.fields.map((field) => (
        <Fragment key={field.name}>
          <Field
            label={field.label}
            hint={[field.required ? "" : tkw("finish.optional"), rulesOf(field)]
              .filter((part) => part !== "")
              .join(". ")}
            error={tried ? problemOf(field) : undefined}
          >
            {(wiring) => (
              <Control
                field={field}
                wiring={wiring}
                text={texts[field.name] ?? ""}
                onChange={(text) => {
                  setTexts({ ...texts, [field.name]: text });
                }}
              />
            )}
          </Field>
          {field.source ? (
            <SourceFields
              label={field.label}
              source={sources[field.name] ?? NO_SOURCE}
              onChange={(source) => {
                setSources({ ...sources, [field.name]: source });
              }}
            />
          ) : null}
        </Fragment>
      ))}
      <div className="ce-task__buttons">
        <Button onClick={onBack} disabled={finish.isPending}>
          {tkw("back")}
        </Button>
        <Button type="submit" variant="primary" busy={finish.isPending} disabled={finish.isPending}>
          {tkw("finish.save")}
        </Button>
      </div>
    </form>
  );
}
