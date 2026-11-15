# Banner

A banner reports a state that affects the whole screen, such as sending paused or credits running low, and offers the fix.

`<div class="ce-banner" role="status">` at the top of the working area, below the header: icon, one sentence (what happened and what is affected), then `ce-banner__actions`. `ce-banner--info` for neutral states (setup incomplete). One banner at a time; it stays until the state ends.

Tokens: `caution-tint`, `caution-line`, `caution`, `accent-tint`, `accent-ink`, `ink`.
