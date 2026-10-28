# Playbooks — product contract (v1)

Reconciled from the product and Canvas discussions on 2026-09-14 and 2026-09-15.

## What it is

Playbooks is a place to discover, write, share, and run Markdown procedures for agents. It also
contains curated collections, lightweight author profiles, and the user's active and past runs.
Playbooks are their own Penkra product format; they are not provider Skills and do not expose a
filesystem package format to readers.

## Core records

### Playbook

- Structured fields: title, description, tags, Apps involved, and an ordered provider/model array.
- A Markdown body, shown in a simple viewer or editor.
- Optional supporting files, including references, assets, or scripts.
- The author and invited editors can inspect and manage supporting files. Ordinary readers see the
  useful Markdown without the internal file list. Agents can read the complete Playbook when needed.
- A stable copyable path opens the Playbook for people and can be passed to agent operations.

### Collection

- An ordered set of Playbooks. A Playbook may belong to multiple collections.
- Public or private/shared.
- Likeable.
- A stable copyable path opens the Collection for people and agent operations.

### Profile

- Penkra account name and avatar.
- Published Playbooks and collections.
- Reputation is the accumulated likes on that person's Playbooks and collections.

### Run

- One execution of one Playbook in one Penkra Thread.
- One Thread may have at most one active Playbook run.
- Stores an internal snapshot of the Playbook content used at start. Existing runs continue to work
  if the source Playbook is edited, made private, unpublished, or deleted.
- The snapshot is an implementation detail, not a version/revision interface in v1.

## State and access

Playbook lifecycle and access are independent:

- Lifecycle: Draft or Published.
- Access: Public or Private/shared.

A Playbook may therefore be published privately. Drafts can also be shared.

- Owners and invited editors may edit and publish.
- Invited editors may do everything the owner can except delete the Playbook.
- Viewer invitations can view and run but cannot edit.
- Editing a published Playbook autosaves and affects future runs immediately. Existing runs retain
  their start snapshot.
- Deleting a Playbook does not invalidate existing run snapshots.

Private collection access is inherited by its contents:

- Collection members can view and run private Playbooks in that collection.
- Removing access revokes that inherited access unless another collection or direct invitation also
  grants it.
- Collection editors can organize the collection. Editing a contained Playbook still requires a
  direct Playbook editor grant.

## Discovery

- Explore defaults to a flat popular-Playbooks grid.
- Search covers Playbooks, collections, and authors.
- Category chips are generated from popular tags; there is no fixed taxonomy.
- There is no following system in v1.
- Author names open a small profile page; there is no People directory in primary navigation.
- One account may like each Playbook or collection once.

## Models

Each Playbook may store an ordered list compatible with Penkra composer staging:

```ts
Array<{ provider: string; model: string; options?: Record<string, unknown> }>
```

The host resolves the first available entry. If none is available, normal composer behavior falls
back to the current composer model. Authoring suggestions come from a host-owned catalog of possible
providers/models, independent of the current user's connected profiles.

## Runs

### Start

Play stages a short visible message containing the Playbook title and immutable
`playbooks://playbook/<id>` path in the containing Thread's composer. The user reviews and sends it.
The agent resolves that path through `playbooks get`, creates the run first, retains the returned run
ID, reads the complete Playbook and supporting files, and follows it. Playbook material is not
duplicated into composer attachments.

### Statuses

- Running
- Needs input
- Paused
- Completed
- Deleted (retained as an audit record and hidden from the active UI)

The agent updates these small backend statuses through Playbooks operations. The App does not show an
event timeline or duplicate the Thread transcript.

### Open, pause, resume, and delete

- Go to thread opens the run's linked Thread.
- Pause opens that Thread and stages an instruction. The agent rereads the retained Playbook/run
  context, stops active schedules, jobs, and continuations, then confirms the run is paused.
- Resume opens that Thread and stages an instruction. The agent rereads the retained context,
  restarts the appropriate continuing work, then confirms the run is running.
- Delete opens that Thread and stages an instruction. The agent stops active schedules, jobs, and
  continuations, then marks the run deleted.
- Delete performs no cleanup. All files, outputs, and other core data are preserved.
- If stopping work fails, the agent explains the remaining issue in the Thread.

The sent staged instruction is the user's confirmation. The agent reports the completed or partial
result through the corresponding idempotent run operation after attempting the work; there is no
additional review/finalize protocol.

## Agent operations

Operations accept a stable copied path or ID, return useful defaults, are idempotent where retried,
and provide concise errors with the next valid action.

```text
playbooks open --url <playbooks-path>
playbooks search --query <text> [--kind playbook|collection|profile]
playbooks get --playbook <path-or-id>
playbooks collections get --collection <path-or-id>

playbooks runs create --playbook <path-or-id> [--label <text>]
playbooks runs status --id <run-id>
playbooks runs needs-input --id <run-id> --reason <text>
playbooks runs continue --id <run-id> [--note <text>]
playbooks runs complete --id <run-id> [--note <text>]
playbooks runs pause --id <run-id> --outcome completed|partial --summary <text>
playbooks runs resume --id <run-id> --outcome completed|partial --summary <text>
playbooks runs delete --id <run-id> --outcome completed|partial --summary <text>
playbooks runs list [--status <status>] [--playbook <path-or-id>]
```

The App's agent instructions define the required start and lifecycle protocol. A single `get` returns
the complete Playbook body and supporting-file inventory/content needed to act; agents should not
have to reconstruct a Playbook through many calls.

## UI

The persistent left rail contains Explore, the user's Published/Drafts/Likes, and recent runs. The
right pane contains:

1. Explore/search.
2. Playbook viewer.
3. Simple Markdown editor with structured metadata and an author-only supporting-files list.
4. Published, Drafts, and Likes library views.
5. Collections index and collection detail/manage/share.
6. Small author profile.
7. Minimal run view: Playbook, status, Go to thread, Pause/Resume, and Delete.

Cards are for discovery and open the detail view. Play, Like, Add to collection, and other actions
live on the detail view.

## Out of scope for v1

- Forks and contribution/PR flows.
- Import/export or Git hosting.
- Playbook dependency graphs or special Markdown reference syntax.
- Comments and following.
- Fixed category taxonomy.
- A visible revision/history/diff system.
- Run event timelines, transcript duplication, and artifact-management UI.
