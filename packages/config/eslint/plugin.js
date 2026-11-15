// @ts-check
/** The repository's own lint rules, registered as the `ce` plugin. */
import disableNeedsDecision from "./rules/disable-needs-decision.js";
import filenameCase from "./rules/filename-case.js";
import importBoundaries from "./rules/import-boundaries.js";
import noCommentedCode from "./rules/no-commented-code.js";
import noLiteralUiStrings from "./rules/no-literal-ui-strings.js";
import noMagicPolicy from "./rules/no-magic-policy.js";
import noRawDesignValues from "./rules/no-raw-design-values.js";
import noSkippedTests from "./rules/no-skipped-tests.js";
import todoTaskId from "./rules/todo-task-id.js";

/** @type {import("eslint").ESLint.Plugin} */
const plugin = {
  meta: { name: "ce" },
  rules: {
    "disable-needs-decision": disableNeedsDecision,
    "filename-case": filenameCase,
    "import-boundaries": importBoundaries,
    "no-commented-code": noCommentedCode,
    "no-literal-ui-strings": noLiteralUiStrings,
    "no-magic-policy": noMagicPolicy,
    "no-raw-design-values": noRawDesignValues,
    "no-skipped-tests": noSkippedTests,
    "todo-task-id": todoTaskId,
  },
};

export default plugin;
