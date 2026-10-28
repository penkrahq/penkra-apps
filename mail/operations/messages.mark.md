# messages.mark

Set the read (`seen`) and/or flagged state of one message by `uid`. Provide at
least one of `seen` or `flagged`.

Reading a message does not change these flags; this is the explicit way to change
them. Use `seen: false` to mark something unread again.
