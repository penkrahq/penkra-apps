# messages.read

Read one message by `uid` from a folder (default `INBOX`). Returns the subject,
addresses, ISO date, the text body, and attachment metadata (index, name, type, size).
A message sent only as HTML is read as text, with each link written as `label (url)`.
To get an attachment's content, use `messages.attachment` with its `index`.

The uid comes from `messages.search`. Reading does not mark the message read; use
`messages.mark` for that so the change is an explicit choice.
