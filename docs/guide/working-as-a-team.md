# Working as a team

A workspace can have several people: an Owner, Admins, Members and Reviewers. This page covers what changes when you work together: sharing what you made, working a shared mailbox's replies, approving each other's drafts, and handing over a teammate's items when they leave. Who may do what is in [Permissions](../permissions.md).

## Share what you made

Some of what you make is yours alone until you share it with the rest of the workspace.

- **Mailboxes**: when you connect one, pick **Everyone in this workspace** under who can see it. A shared mailbox's replies show in the inbox of everyone who may read it; a personal one's only in yours.
- **Personas**: on the persona, choose **Share with the workspace**, or **Make it personal** to take it back. Everyone in the workspace can see and edit a shared persona.
- **Offers** are shared with the workspace when you make them.

Only the item's owner shares or un-shares it, and Reviewers cannot. To change a mailbox's choice after connecting it, ask your agent (below) or use the API (`PUT /v1/resources/{type}/{id}/scope`).

**Ask your agent:** `In Zorli, share my persona Agency finance lead with the workspace.` (or a mailbox you own)

## Work a shared mailbox's replies

When several people answer one shared mailbox, each thread has one person working it, so two people never answer the same reply.

1. Open the thread in the **Inbox**. **Who works on this** says **Nobody is working on this**, **Assigned to you**, or the teammate's name.
2. Choose **Take it** to work it yourself. You may then approve its reply drafts. **Give back** frees it again.
3. Owners and Admins can also **Assign to** a teammate.
4. Turn on **Assigned to me** above the threads to see only yours.

Assigning stays a person's step: an agent never assigns a thread.

## Approve a teammate's drafts

A reply drafted in a shared mailbox waits for approval like any other. Owners, Admins and Reviewers may approve drafts in shared mailboxes they do not own; Members approve the drafts of threads assigned to them.

- Above the threads, **Drafts waiting for approval** lists the shared mailboxes' drafts that wait for you, with **Open** beside each.
- In the thread, the composer shows the draft, what it relies on, and its **Earlier versions**. Edit it if you like, then approve it to send. The undo window applies as it does to your own.
- A private mailbox's drafts are only ever approved by its owner.

**Ask your agent:** `In Zorli, list the drafts waiting for approval in shared mailboxes and summarise each one.` The approval stays your click.

## When someone leaves

When a member leaves the workspace, their mailboxes, personas, offers and provider apps wait for a new owner.

1. An Owner or Admin opens **Settings**. **Members who left** lists each one's items.
2. Choose **Give to…**, pick the **New owner**, and **Give items**. It needs a recent sign-in.
3. Mailboxes stay disconnected until the new owner connects them again.

## Keep an eye on things

Owners and Admins can open **Settings → Event log** to see what happened in the workspace, search it by event type, and send again an event that a part of the app failed to handle. The list shows the last 30 days; older events, up to a year, are under **Events from before**.
