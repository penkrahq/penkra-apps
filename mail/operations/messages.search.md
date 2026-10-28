# messages.search

Search one folder and return newest-first summaries (uid, from, to, subject, date,
seen). The folder defaults to `INBOX`.

Filters: `unread`, `read`, `flagged`, `from`, `to`, `subject`, `body`, `since`,
`before` (dates as `YYYY-MM-DD`). With no filters it returns the newest messages.
`limit` defaults to 25 and caps at 100.

Omit `account` for the only configured mailbox. A summary carries a `uid`; pass it
to `messages.read`, `messages.reply`, `messages.forward`, `messages.move`,
`messages.mark`, or `messages.delete`.
