# messages.delete

Delete one message by `uid`. By default it moves the message to `Trash`. With
`permanent: true` it is expunged and cannot be recovered.

Consequential. Prefer the default (Trash) unless the user explicitly asks to
delete permanently. If `folders.list` shows no Trash folder, the move fails; use
`permanent: true` only with the user's clear confirmation.
