# Update a Playbook

Reads the current Playbook, merges only the supplied content fields, and retains the complete result
as its current snapshot. Omitted Markdown, models, App references, tags, and files are preserved.

Before replacing `models`, call `penkra models list --availability possible` and use its exact
`provider`, `model`, and supported option values. Do not infer provider keys or model IDs from
vendor product names or store a Connection ID.
