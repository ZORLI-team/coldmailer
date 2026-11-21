// @ts-check
/** A TODO names the task that will resolve it, for example `TODO(T-031)` (CL-CODE-08). */

const MARKER = /\b(TODO|FIXME|XXX|HACK)\b/;
const TASK_ID = /\bT-\d{3}\b/;

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "suggestion",
    docs: { description: "Require a task id in every TODO comment" },
    schema: [],
    messages: {
      missingTask: "Name the task that resolves this {{marker}}, for example {{marker}}(T-031).",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const marker = MARKER.exec(comment.value)?.[1];
          if (marker && !TASK_ID.test(comment.value) && comment.loc) {
            context.report({ loc: comment.loc, messageId: "missingTask", data: { marker } });
          }
        }
      },
    };
  },
};

export default rule;
