# PricingTable

The pricing table compares plans in one bordered table: plans as columns, features as rows. It is a table, not a row of identical cards.

`ce-pricing-wrap` around `<table class="ce-pricing">`. Header cells hold `ce-pricing__plan` (`ce-pricing__name`, `ce-pricing__price`, `ce-pricing__unit`, one Button). Highlight at most one column with `ce-pricing__featured` on its cells. Unknown prices stay as [YOUR PRICE]. It scrolls sideways on phones.

Tokens: `line`, `surface-panel`, `accent-tint`, `ink-secondary`, `radius-lg`.
