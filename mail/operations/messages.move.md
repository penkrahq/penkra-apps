# messages.move

Move one message by `uid` from a folder (default `INBOX`) to another folder named
by `to`.

Use a folder path from `folders.list`. Moving is reversible by moving back, but
the message leaves its current folder, so read it first when the user is deciding.
