# Create a Playbook

Creates a new draft from the complete supplied content. New Playbooks are private unless the user
explicitly requests public visibility. Creation does not publish the Playbook; use `set-publication`
only when the user asks to publish it.

When adding model preferences, first call `penkra models list --availability possible` and copy its exact `provider`,
`model`, and supported option values. Do not infer provider keys or model IDs from vendor product
names or store a Connection ID. Omit `models` when the user has not requested a preference; the composer will use its current
model.
