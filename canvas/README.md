# Canvas

Canvas is Penkra's collaborative design app. It creates and stores design documents in your Penkra
Account so you and the people you invite can work on them together.

Use Canvas for presentations, flyers, posters, letterheads, social graphics, logos, diagrams,
brand materials, website layouts, mobile layouts, and other visual design work.

## What Canvas can do

- Create blank design documents and organize them in nested folders.
- Build layouts with frames, text, shapes, images, icons, gradients, strokes, shadows, and reusable
  values.
- Edit designs directly or ask an agent to create, inspect, revise, and review them.
- Keep recent work available offline and synchronize changes when the connection returns.
- Invite people to a document or folder and manage their access from one Share dialog.
- Duplicate, move, rename, restore, and trash folders and documents.
- Export finished work in the formats supported for that design.

## Documents and folders

Every document and folder has its own stable ID. A document may sit at the top level or inside a
folder. Folder access applies to the documents and nested folders it contains, while direct document
access remains available for documents outside a shared folder.

Recent designs includes documents from across your Account. All designs lets you browse the folder
structure and open the designs inside each folder.

## Working with agents

Tell the agent what you are creating, the intended audience, the content to use, the required
dimensions or output, and any existing assets or guidelines that matter. The agent can create a new
document or continue from an exact document ID, inspect the current design, make changes, check the
result, and export the finished work.

For work that must follow existing brand assets or examples, provide those inputs with the task and
say which parts should be reused. For important wording or facts, provide the approved content or ask
the agent to confirm it before writing.

## Release

Before publishing any Canvas version, run `node --test canvas/compatibility/pdf-profile-conformance.test.mjs` with Docker image `penkra-verapdf:1.30.2` present or `CANVAS_VERAPDF` pointing to veraPDF 1.30.2, and report the result in the release notes.
