/** What the task system works with: the runtime, one workspace, and who is acting. */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type {
  Row,
  ScopedRepository,
  SelectOptions,
  taskAgents,
  tasks,
  taskTypeVersions,
} from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";

export type TaskRow = Row<typeof tasks>;
export type AgentRow = Row<typeof taskAgents>;
export type TypeVersionRow = Row<typeof taskTypeVersions>;

export interface TaskContext {
  readonly runtime: EventRuntime;
  readonly repository: ScopedRepository;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: string;
  readonly logger: Logger;
}

/** Who may see what: a task made from a mailbox's mail is as private as that mailbox. */
export interface TaskViewer {
  readonly userId: string;
  /** The mailboxes whose mail the person may read. */
  readonly mailboxIds: readonly string[];
}

export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

/** A filter of a scoped query. */
export type Condition = NonNullable<SelectOptions["where"]>;
