# Design

The approved Canvas App design lives in Penkra Canvas and is the authoritative UI/UX source.
Files retained in this directory are historical references only.

The editor uses OpenPencil's current editor UI as its visual and interaction
baseline. Canvas adopts the proven density, side-panel structure, sectional
inspector, rulers, floating toolbar, zoom controls, and direct-manipulation
patterns without copying OpenPencil's product shell. Penkra-specific library,
Account sharing, sync/offline, compatibility, agent, tab, and docked workflows
are defined by the approved Canvas design.

The approved Canvas design contains the product coverage, revised to the OpenPencil editor baseline. Its
named sections cover foundations and reusable components, the document library, editor states,
sharing and collaboration, import/export compatibility, responsive layouts, themes,
accessibility behavior, Penkra host integration, and the approved prototype flows.

The design includes the following explicit review states:

- `03.19 Editor — Invalid Inspector Input`
- `03.20 Editor — Saving`
- `03.21 Editor — Reconnecting`
- `04.10 Presence — Overflow Detail`
- `04.11 Collaboration — Access Removed`
- `06.09 Editor Overlay Detail — Layers`

These states are part of the approved design. Implementation follows the current Canvas design.

The approved Penkra host design in Canvas remains authoritative for trusted panel chrome, which is
shown in App designs only as integration context; Canvas must not recreate it at runtime.
