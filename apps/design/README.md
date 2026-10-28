# Design

The approved Apps design lives in Penkra Canvas and is the authoritative design source.
Files retained in this directory are historical references only.

The approved Penkra host design in Canvas owns the standard App Bar primitive. App-owned Canvas
frames define the Apps-specific configuration and content states; host previews are integration
references, not a second platform primitive.

Current app-owned states:

- Launcher
- Search results
- App detail with full README, Permissions, and Developer information
- Install, Open, and Update actions in search results and App detail
- Offline catalog state

Install and update act directly from the catalog. Permission declarations and optional choices
remain visible in the App detail Permissions tab; a separate install-review screen is not part of
the current flow.
