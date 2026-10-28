# messages.read

Read one message by `uid` from a folder (default `INBOX`). Returns the subject,
addresses, ISO date, the text body, and attachment metadata (name, type, size).

The uid comes from `messages.search`. Reading does not mark the message read; use
`messages.mark` for that so the change is an explicit choice.
