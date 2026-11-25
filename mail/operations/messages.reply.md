# messages.reply

Reply in-thread to one message by `uid` (folder defaults to `INBOX`). The
recipient defaults to the original sender and the subject to `Re: …`, and the
message carries `In-Reply-To`/`References` so it stays in the conversation.

Override `to` and `subject` only when the user asks. Like `messages.send`, this
sends immediately and is consequential. `attachments` works as in `messages.send`:
only files the user asked you to send.
