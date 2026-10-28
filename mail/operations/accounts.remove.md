# accounts.remove

Remove one configured mailbox and delete its stored password. Get the `id` from
`accounts.list`.

This is local configuration only: it does not touch the mail server or delete any
messages. It is irreversible from the agent side (the password is gone), so
confirm which mailbox the user means when more than one is configured.
