# StatusChip

A status chip labels the state of a reply, a contact, a mailbox or a check with a short word on its own tint.

**Variants and what they mean**

| Class | Means | Examples |
| --- | --- | --- |
| `ce-chip--positive` | Good news, nothing to do | Interested, Verified, Healthy, Passing |
| `ce-chip--accent` | Needs a look, not a problem | Question, Referral, Warming up |
| `ce-chip--waiting` | Later | Not now, Follow up Jan 6 |
| `ce-chip--caution` | Needs the person | Reconnect needed, Missing |
| `ce-chip--critical` | Stopped for good | Unsubscribed, Bounced |
| `ce-chip` | Neutral facts | Out of office, Resumes Nov 13 |

Add `ce-chip--quiet` for a supporting fact beside a main chip.

**Rules**

- One to three words. The word carries the meaning; colour only sorts.
- At most two chips per row: the state and one supporting fact.
- Never use a chip as a button. Filters use FilterPill.

**Tokens:** each status colour on its `-tint`, `surface-muted`, `ink-secondary`, `radius-pill`.
