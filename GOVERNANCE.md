# Governance

## Maintainers

The maintainers decide what the project builds and merge pull requests. They are listed in `.github/CODEOWNERS` ([MAINTAINERS LIST]).

## How decisions are made

- **The plan is the contract.** What gets built is in `docs/plan/`: features and acceptance criteria in `FEATURES.md`, tasks in `TASKS.md`. Code that is not in the plan is not merged until the plan says it.
- **Change requests.** Anything outside the plan, from anyone, becomes a row in `docs/plan/CHANGE-REQUESTS.md`. A maintainer answers it by editing the plan and closing the row.
- **Decision log.** Settled choices, such as the licence, the product name and the allowed dependencies, are recorded in `docs/plan/DECISIONS.md`. Entries marked "default, pending review" stand until a maintainer settles them.
- **Gates.** Each phase ends with a gate review in `docs/gates/`. Only a person sets a gate to done, by writing "Approved by <name> on <date>" under it.

## Disagreements

Discuss on the issue or pull request. If people still disagree, the maintainers decide and record the reason in the change request or the decision log.

## Changes to this document

Changes to governance go through a pull request that the maintainers approve.
