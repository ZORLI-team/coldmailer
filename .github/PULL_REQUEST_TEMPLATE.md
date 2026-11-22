## Summary

<!-- What changes and why, in a few plain sentences. -->

## Task or change request

<!-- The task (T-0xx), change request (CR-xxx) or issue this belongs to. Anything outside the plan needs a change request first; see CONTRIBUTING.md. -->

- Task or CR:
- Features and acceptance criteria covered:

## How it was tested

<!-- The tests you added (named with their acceptance criterion id, such as AC-F022-3) and what you ran. -->

## Screenshots

<!-- For interface changes: 375, 834 and 1280 px wide, light and dark. Delete this section otherwise. -->

| Width   | Light | Dark |
| ------- | ----- | ---- |
| 375 px  |       |      |
| 834 px  |       |      |
| 1280 px |       |      |

## Checklist

- [ ] `pnpm verify` is green.
- [ ] `pnpm test:e2e` is green, if anything a person sees changed.
- [ ] Tests for each acceptance criterion covered, named with its id; no test weakened, skipped or deleted.
- [ ] No secrets, tokens, real email addresses or email bodies in code, logs, tests, snapshots or commits.
- [ ] Only files the task or change request allows were changed; no new runtime dependency or outside service without a decision in `docs/plan/DECISIONS.md`.
- [ ] No literal policy numbers, no `any`, no `TODO` without a task id; migrations only appended.
- [ ] Interface copy follows the design system's voice rules, with its colours, fonts and icons only.
- [ ] Docs updated for anything this changes.
- [ ] `CHANGELOG.md` updated under "Unreleased" for anything users or self-hosters notice, including new resources, permissions or console steps.
