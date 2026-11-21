# ActivityLog

An activity log lists what the agent and people did, newest first, in plain words, with Undo where it still can.

`<ol class="ce-activity">` of `ce-activity__item` (`--agent` for the agent's actions, `--held` for things it stopped or paused), each with `ce-activity__icon`, `ce-activity__text`, `ce-activity__meta` (time, who, which campaign) and an optional small Button. Write each line as a result: "Stopped 3 sequences at Copperleaf after Priya replied".

Tokens: `line`, `surface-muted`, `accent-tint`, `accent-ink`, `caution-tint`, `caution`, `ink-secondary`.
